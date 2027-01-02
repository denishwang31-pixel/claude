/* 일정 / RSVP — 캘린더·시간 선택, 정기 모임 반복 등록, 참석 체크 */
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { View, Text, ScrollView, Pressable, Alert, Modal, Share } from 'react-native';
import { useRouter, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useApp } from '../_layout';
import { useBottomPad } from '../../src/hooks/useBottomPad';
import { useClub } from '../../src/hooks/useClub';
import { useVenueScope } from '../../src/hooks/useVenueScope';
import { useBackHandler } from '../../src/hooks/useBackHandler';
import { ScreenHeader } from '../../src/components/ScreenHeader';
import { weatherFor } from '../../src/lib/weather';
import {
  setRsvp, clearRsvp, addMeeting, addMeetingsBatch, updateMeeting, updateMeetingsFrom,
  deleteMeeting, deleteMeetingsBulk, subGear, requestRsvp,
  applyToTournament, cancelTournamentApply, setRsvpLink,
} from '../../src/lib/firestore';
import {
  KIND, KINDS, T_STATE, buildAgenda, filterAgenda, countByKind, canApply, weekDays,
  shiftMonth as shiftAgendaMonth,
} from '../../src/lib/agenda';
import {
  AgendaControls, CalendarView, TournamentCard, GuestCard, DayList,
} from '../../src/components/AgendaViews';
import {
  normalizeAsk, pendingVoters, askSchedule, deadlineFor, deadlinePassed, shortWhen, deadlineLabel, MEETING_DEADLINE_DAYS,
} from '../../src/lib/rsvpAsk';
import {
  visibleMeetings, groupByMonth, membersForMeeting, canRsvpSelf, meetingTie, unassignedForMeeting,
  AUDIENCE, AUDIENCE_LABEL, meetingAudience, allowsOutside, audienceVenueOf, filterByName,
  splitByTie, duplicateMeetings, clashingDates,
  rsvpBlockReason, rsvpSummary, rsvpGroups, nextRsvp, MONTH_STEP,
} from '../../src/lib/scheduleView';
import { AD_SLOTS } from '../../src/lib/ads';
import { AdBanner } from '../../src/components/AdBanner';
import {
  DEFAULT_SETTINGS, roundsFromSettings, describeSettings,
  REPEAT_TYPES, expandRecurrence, dowName,
} from '../../src/lib/schedule';
import { RSVP, SURFACES, END_SCORES, canSeeFeesMember } from '../../src/lib/constants';
import { SettleSheet } from '../../src/components/SettleSheet';
import {
  makeToken, validToken, linkUrl, shareMessage, offlineTargets, answeredViaLink, offlineUnanswered,
} from '../../src/lib/rsvpLink';
import { firebaseConfig } from '../../firebaseConfig';
import { DateField, TimeField, Label } from '../../src/components/pickers';
import { recentMeetings, meetingDraft, meetingLine } from '../../src/lib/prefill';
import { VenuePicker } from '../../src/components/VenuePicker';
import { Icon } from '../../src/components/Icon';
import { AppButton, Fab, useOptionSheet } from '../../src/components/native';
import {
  Card, SectionTitle, Btn, Field, Avatar, Chip, CheckRow, EmptyState, WeekStrip,
} from '../../src/components/ui';
import { C, S, R, F } from '../../src/lib/theme';
import { todayYmd } from '../../src/lib/today';
import {
  KIND as MKIND, MEETING_KINDS, kindOf, kindInfo, isTennis, capOf, suggestCapacity,
  myStatus, joinValue, settlementDraft,
} from '../../src/lib/meetingKind';

const today = () => todayYmd();
/* 한국 시각 [YYYY-MM-DD, HH:MM] — 투표 마감이 지났는지 볼 때(서버와 같은 기준) */
const kstNow = () => {
  const k = new Date(Date.now() + 9 * 3600000).toISOString();
  return [k.slice(0, 10), k.slice(11, 16)];
};

/* 명단 한 무리 — 제목(점 + 이름 + 인원) 아래에 이름 칩 */
const RSVP_TONE = {
  yes: { dot: C.green, bg: C.greenSoft, fg: C.green },
  no: { dot: '#DC2626', bg: '#FEE2E2', fg: '#B91C1C' },
  none: { dot: '#D97706', bg: '#FEF3C7', fg: '#92400E' },
};
function RsvpGroup({ tone, label, people, empty }) {
  const t = RSVP_TONE[tone];
  return (
    <View style={{ marginTop: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 5 }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.dot }} />
        <Text style={{ fontSize: 12.5, fontWeight: '800', color: C.text }}>{label} {people.length}명</Text>
      </View>
      {people.length === 0 ? (
        <Text style={{ fontSize: 11.5, color: C.faint }}>{empty || '없음'}</Text>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
          {people.map((p) => (
            <View key={p.id} style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8, backgroundColor: t.bg }}>
              {/* 여성 회원은 이름을 분홍(C.female)으로 — 다른 화면(대진·명단)과 같은 약속 */}
              <Text style={{ fontSize: 12, fontWeight: '700', color: p.gender === 'F' ? C.female : t.fg }}>
                {p.name}{p.guest ? ' (게스트)' : ''}
              </Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

export default function Schedule() {
  const { clubId, me, viewMode } = useApp();
  const bottomPad = useBottomPad();
  const router = useRouter();
  const {
    club, members, meetings, venues, isAdmin, scopeVenues, nameOf,
    tournaments, guestPosts, meVal,
  } = useClub(clubId, me, { viewMode });
  const { venueId, setVenueId } = useVenueScope(scopeVenues);
  const settings = { ...DEFAULT_SETTINGS, ...(club?.settings || {}) };
  const canFees = canSeeFeesMember(meVal);   // 정산(duesPools)은 회장·총무만 만든다(규칙)
  const [nd, setNd] = useState(null);
  const [open, setOpen] = useState(false);   // 등록 폼 펼침
  const [editing, setEditing] = useState(null);  // 수정 중인 모임
  const [loadOpen, setLoadOpen] = useState(false);   // [이전 모임 불러오기] 목록 펼침
  const [expanded, setExpanded] = useState(null);   // 명단을 펼친 모임
  /* 대신 처리 명단 검색(2027-01-02) — 펼친 모임이 바뀌면 비운다 */
  const [rsvpQ, setRsvpQ] = useState('');
  const [rsvpPending, setRsvpPending] = useState(false);   // 미응답만 보기
  useEffect(() => { setRsvpQ(''); setRsvpPending(false); }, [expanded]);
  const [toast, setToast] = useState(null);
  const [settle, setSettle] = useState(null);   // [정산 만들기] 초안(meetingKind.settlementDraft)
  const [ads, setAds] = useState([]);
  /* 목록 ↔ 달력. 기본은 목록 — 지금까지 쓰던 화면이 그대로 열려야 한다.
     달력은 "이번 달에 뭐가 몇 개 있나"를 볼 때 넘어가는 곳이다. */
  const [view, setView] = useState('list');
  const [kinds, setKinds] = useState(KINDS.map((k) => k.key));
  const [calMonth, setCalMonth] = useState(() => today().slice(0, 7));
  const [pickedDate, setPickedDate] = useState(null);
  /* 홈에서 누른 일정 하나만 보기(2027-01-02, 앱 주인: 같은 날 다른 일정까지 떠서 헷갈림).
     같은 날 다른 일정은 안내 줄의 [같은 날 다른 일정 N건]으로 연다 */
  const [focusId, setFocusId] = useState(null);
  const sheet = useOptionSheet();
  const flash = (m) => { setToast(m); setTimeout(() => setToast(null), 2200); };

  useEffect(() => subGear(setAds), []);

  /* 보고 있는 코트장은 앱 상태(useApp)에서 온다 — 홈에서 고른 값이 그대로다.
     라우터 파라미터로 넘기던 것을 옮긴 이유는 app/_layout.jsx 주석 참고. */

  const blank = () => ({
    kind: MKIND.TENNIS,     // 모임 종류(2026-12-24) — 테니스·회식·일반 모임
    title: '', costPerHead: '', capacity: '', memo: '',
    date: '', time: settings.startTime, endTime: settings.endTime, place: '',
    courts: String(settings.courts),
    rounds: String(roundsFromSettings(settings)),
    venueId: null,
    audience: AUDIENCE.CLUB,   // 모집 대상(2027-01-02) — 우리 클럽 전체 / 그룹 / 외부 포함
    audienceVenueId: null,     // 모집 대상이 그룹이면 그 그룹(코트장·시간대 그룹) id
    surface: '',
    endScore: 6,
    ranked: true,          // 랭킹 반영 여부
    rsvpDeadlineDays: null, // 참석 투표 마감 — 모임 N일 전(null = 클럽 설정)
    repeat: 'none',
    until: '',
  });
  useEffect(() => { if (club && !nd) setNd(blank()); }, [club]);

  /* 이 모임의 한 타임 길이. 코트장을 골랐으면 그 코트장 값을 쓴다 —
     코트장마다 타임 길이가 다를 수 있고, 타임 수 계산이 그 값에 달려 있다. */
  const roundMin = Number(
    venues.find((v) => v.id === nd?.venueId)?.roundMinutes ?? settings.roundMinutes,
  ) || 40;

  const pickVenue = (v) => {
    if (!v) return setNd({ ...nd, venueId: null });
    setNd({
      ...nd, venueId: v.id, place: v.name,
      time: v.startTime, endTime: v.endTime,
      courts: String(v.courts), rounds: String(roundsFromSettings(v)),
    });
  };

  const scopeIds = useMemo(() => scopeVenues.map((v) => v.id), [scopeVenues]);
  /* 모집 대상에 보일 그룹 — 총괄 운영진은 전부, 나머지는 내가 속한(맡은) 그룹(scopeVenues).
     수정 중인 모임이 범위 밖 그룹 대상이면 그 그룹도 넣어 둔다(고른 값이 안 보이면 안 된다). */
  const audienceGroups = useMemo(() => {
    const cur = nd?.audienceVenueId;
    if (!cur || scopeVenues.some((v) => v.id === cur)) return scopeVenues;
    const extra = venues.find((v) => v.id === cur);
    return extra ? [...scopeVenues, extra] : scopeVenues;
  }, [scopeVenues, venues, nd?.audienceVenueId]);

  /* 이번 달만 먼저 보여주고 [더보기]로 3개월씩 늘린다.
     예전에는 예정된 모임을 전부 그렸다. 일정이 100건 쌓이면 화면이
     열리는 데서 걸린다 — 스크롤이 아니라 첫 렌더가 문제였다. */
  const [months, setMonths] = useState(1);

  /* 탭에 들어올 때마다 맨 위 = 가장 가까운 다가올 일정에서 시작한다.
     탭 화면은 한 번 열리면 살아 있어서, 예전에 내려 둔 스크롤·띠에서 고른 날짜·
     펼친 명단이 그대로 남았다. 그 사이 지난 일정이 목록에서 빠지면 전혀 다른 날짜가
     눈앞에 와 있었다(앱 주인: "임의의 날짜 일정이 보인다"). */
  const [otherOpen, setOtherOpen] = useState(false);   // 다른 코트장 일정 펼침
  const [otherMonths, setOtherMonths] = useState(1);
  const listRef = useRef(null);
  /* 홈의 예정 일정을 눌러 들어오면 그 모임의 날짜만 보여 주고 명단을 펼친다 —
     대진보다 먼저 "누가 오나"를 확인·확정하는 곳이 여기다(앱 주인).
     파라미터는 한 번 쓰고 비운다(남겨 두면 탭으로 다시 들어올 때마다 그 모임이 열린다). */
  const params = useLocalSearchParams();
  const pendingFocus = useRef(null);
  const keepFocusUntil = useRef(0);
  const [focusTick, setFocusTick] = useState(0);
  useEffect(() => {
    if (!params?.meetingId) return;
    pendingFocus.current = String(params.meetingId);
    router.setParams({ meetingId: '' });
    setFocusTick((t) => t + 1);
  }, [params?.meetingId]);
  useEffect(() => {
    const id = pendingFocus.current;
    if (!id) return;
    const target = meetings.find((m) => m.id === id);
    if (!target) return;                      // 아직 모임을 못 읽었다 — 읽히면 다시 온다
    pendingFocus.current = null;
    keepFocusUntil.current = Date.now() + 1500;
    setView('list');
    setPickedDate(target.date);
    setFocusId(target.id);
    setExpanded(target.id);
  }, [focusTick, meetings]);

  useFocusEffect(useCallback(() => {
    /* 방금 콕 집어 연 모임이면 되돌리지 않는다(탭 포커스가 파라미터보다 늦게 올 때가 있다) */
    if (!pendingFocus.current && Date.now() > keepFocusUntil.current) {
      setPickedDate(null);
      setFocusId(null);
      setExpanded(null);
    }
    setCalMonth(today().slice(0, 7));
    setMonths(1);
    setOtherOpen(false);
    setOtherMonths(1);
    requestAnimationFrame(() => listRef.current?.scrollTo?.({ y: 0, animated: false }));
  }, []));

  /* 내 코트 먼저, 다른 코트장은 아래에 접어 둔다.
     운영진은 모든 코트장 일정을 보는데, 시간순으로 섞이면 내가 나가는 모임이
     묻혔다(앱 주인). 코트장을 하나 골랐거나 코트장이 하나뿐이면 나누지 않는다. */
  const splitOn = !venueId && venues.length > 1 && !!meVal;
  const { mine: myMeetings, other: otherMeetings } = useMemo(
    () => (splitOn ? splitByTie(meetings, meVal, venues.length) : { mine: meetings, other: [] }),
    [splitOn, meetings, meVal, venues.length],
  );
  const { items: upcoming, hidden, hasMore, total: myTotal } = useMemo(
    () => visibleMeetings(myMeetings, {
      today: today(), months, venueId, scopeIds,
    }),
    [myMeetings, months, venueId, scopeIds],
  );
  const byMonth = useMemo(() => groupByMonth(upcoming), [upcoming]);
  const otherView = useMemo(
    () => visibleMeetings(otherMeetings, { today: today(), months: otherMonths, scopeIds }),
    [otherMeetings, otherMonths, scopeIds],
  );
  const otherByMonth = useMemo(() => groupByMonth(otherView.items), [otherView.items]);

  /* 코트장을 바꾸면 다시 이번 달부터 — 다른 코트를 골랐는데 6개월치가
     펼쳐진 채로 있으면 그것대로 무겁다 */
  useEffect(() => { setMonths(1); }, [venueId]);

  /* ⚠️ '미정'은 뺐다. 오겠다는 말도 안 오겠다는 말도 아니라서 대진을
     짤 수가 없고, 총무는 결국 단톡방에서 다시 물어야 했다. 예전에
     저장된 미정 값은 지우지 않았고 미응답으로 센다(constants.js 참고). */
  const RSVP_OPTS = [[RSVP.YES, '참석'], [RSVP.NO, '불참']];

  const venueNameOf = (mt) => venues.find((v) => v.id === mt?.venueId)?.name || '';
  /* 모집 대상 그룹 이름 — 코트장과 따로 고른 그룹이면 그 그룹 */
  const audienceNameOf = (mt) => venues.find((v) => v.id === audienceVenueOf(mt))?.name || '';

  /* ---------- 참석 투표 요청 ----------
     아직 답하지 않은 사람에게만, 그리고 그 코트장 사람에게만 보낸다.
     회원이 200명이면 화요일 염곡에 나오는 사람에게 목요일 수도공고
     투표를 보내는 것은 스팸이다. */
  const askCfg = normalizeAsk(club?.settings?.rsvpAsk);
  /* ---------- 카톡 참석 링크 ----------
     앱이 없는 오프라인 회원에게 카톡으로 링크를 보낸다. 공유창에서
     카카오톡을 고르고 받는 사람을 여러 명 체크하면 각자 1:1 로 간다.
     받은 사람이 링크에서 참석/불참을 누르면 이 명단에 바로 들어온다.

     ⚠️ 열쇠는 처음 보낼 때 한 번 만들고 계속 쓴다. 보낼 때마다 새로
        만들면 **먼저 보낸 링크가 전부 막힌다** — 어제 받은 사람이 오늘
        누르면 "링크가 바뀌었다"가 뜬다. 새로 만드는 건 링크가 엉뚱한
        곳에 퍼졌을 때만(아래 renewRsvpLink). */
  const ensureRsvpToken = async () => {
    const saved = club?.rsvpLink?.token;
    if (validToken(saved)) return saved;
    let bytes = null;
    try {
      const Crypto = await import('expo-crypto');   // 앱에 없으면 아래로
      bytes = Crypto.getRandomBytes(32);
    } catch (e) { bytes = null; }
    const token = makeToken(bytes);
    await setRsvpLink(clubId, token, me);
    return token;
  };

  const shareRsvpLink = async (mt) => {
    try {
      const token = await ensureRsvpToken();
      const url = linkUrl(firebaseConfig.projectId, clubId, token, mt.id);
      await Share.share({ message: shareMessage({ clubName: club?.name, meeting: mt, url }) });
    } catch (e) {
      flash('링크를 만들지 못했습니다. 연결을 확인하고 다시 해 주세요');
    }
  };

  const renewRsvpLink = () => {
    Alert.alert('링크를 새로 만들까요?',
      '지금까지 보낸 참석 링크는 전부 막힙니다.\n'
      + '링크가 엉뚱한 곳에 퍼졌을 때만 쓰세요. 새로 만든 뒤 다시 보내야 합니다.',
      [{ text: '취소', style: 'cancel' },
        {
          text: '새로 만들기',
          style: 'destructive',
          onPress: async () => {
            let bytes = null;
            try { bytes = (await import('expo-crypto')).getRandomBytes(32); } catch (e) { bytes = null; }
            setRsvpLink(clubId, makeToken(bytes), me)
              .then(() => flash('새 링크를 만들었습니다. 옛 링크는 막혔습니다'))
              .catch(() => flash('만들지 못했습니다. 다시 해 주세요'));
          },
        }]);
  };

  const askRsvp = (mt) => {
    const target = membersForMeeting(members, mt);
    const pending = pendingVoters(target, mt);
    const where = venueNameOf(mt);
    if (!target.length) return flash(`${where || '이 코트장'}에 배정된 회원이 없습니다 · 회원 목록에서 코트장 배정이 필요합니다`);
    if (!pending.length) return flash('대상자가 모두 답했습니다');
    Alert.alert(
      '참석 투표 요청',
      `${where ? `${where} · ` : ''}대상 ${target.length}명 중 `
      + `아직 답하지 않은 ${pending.length}명에게만 보냅니다.\n\n`
      + `${pending.slice(0, 8).map((m) => m.name).join(', ')}`
      + `${pending.length > 8 ? ` 외 ${pending.length - 8}명` : ''}`,
      [
        { text: '취소', style: 'cancel' },
        {
          text: `${pending.length}명에게 보내기`,
          onPress: async () => {
            await requestRsvp(clubId, mt.id, me, pending.map((m) => m.id));
            flash(`${pending.length}명에게 투표 요청을 보냈습니다`);
          },
        },
      ],
    );
  };

  /* 겹친 일정 정리 — 같은 날 · 같은 시간 · 같은 코트장 모임이 둘 이상이면 하나만 남긴다.
     참석·대진 기록이 많은 쪽을 남긴다. 지난 일정은 건드리지 않는다(랭킹 기록). */
  const cleanDuplicates = () => {
    const scoped = venueId ? meetings.filter((m) => m.venueId === venueId) : meetings;
    const { remove, groups } = duplicateMeetings(scoped, { from: today() });
    if (!remove.length) return Alert.alert('겹친 일정 없음', '같은 날·같은 시간·같은 코트장에 두 번 등록된 예정 일정이 없습니다.');
    return Alert.alert('겹친 일정 정리',
      `같은 모임이 두 번 이상 등록된 곳이 ${groups}군데 있습니다.\n`
      + `하나씩만 남기고 ${remove.length}건을 지웁니다.\n\n`
      + '참석·대진 기록이 있는 쪽을 남깁니다. 지난 일정은 건드리지 않습니다.',
      [
        { text: '취소', style: 'cancel' },
        {
          text: `${remove.length}건 정리`,
          style: 'destructive',
          onPress: async () => {
            try {
              await Promise.all(remove.map((id) => deleteMeeting(clubId, id)));
              flash(`겹친 일정 ${remove.length}건을 정리했습니다`);
            } catch (e) {
              flash('정리에 실패했습니다');
            }
          },
        },
      ]);
  };

  /* 일정 일괄 정리 — 잘못 만든 정기 일정 수십 건을 하나씩 지울 수는 없다.
     회원·회비·대회는 건드리지 않는다. */
  const bulkMenu = () => sheet.open({
    title: '일정 정리',
    options: [
      { key: 'dup', label: '겹친 일정 정리 (같은 날·시간·코트장)', icon: '🧩' },
      { key: 'past', label: '지난 일정 삭제', icon: '🧹' },
      { key: 'future', label: '예정 일정 삭제', icon: '📅' },
      { key: 'all', label: '일정 전체 삭제', icon: '🗑', destructive: true },
    ],
    destructiveIndex: 3,
    onSelect: (o) => {
      if (o.key === 'dup') return cleanDuplicates();
      const label = { past: '지난 일정', future: '예정 일정', all: '모든 일정' }[o.key];
      const where = venueId ? (venues.find((v) => v.id === venueId)?.name || '') : '';
      Alert.alert(
        `${label} 삭제`,
        `${where ? `${where}의 ` : ''}${label}을 지웁니다.\n`
        + '참석 기록과 대진표도 함께 사라지며 되돌릴 수 없습니다.\n\n'
        + '회원·회비·대회 기록은 그대로 남습니다.',
        [
          { text: '취소', style: 'cancel' },
          {
            text: '삭제',
            style: 'destructive',
            onPress: async () => {
              try {
                const n = await deleteMeetingsBulk(clubId, { scope: o.key, venueId });
                flash(`${n}건을 삭제했습니다`);
              } catch (e) {
                flash('삭제에 실패했습니다');
              }
            },
          },
        ],
      );
    },
  });

  const closeForm = () => { setOpen(false); setEditing(null); };

  /* ---------- 우리 모임 · 대회 · 게스트 모집을 한 줄로 ----------

     예전에는 대회가 [더보기] 안에 있었고, 게스트 모집은 또 다른 메뉴에
     있었다. 그런데 회원이 궁금한 것은 "이번 주 토요일에 뭐가 있지?"
     하나다. 흩어져 있으면 대회가 열린 줄도 모르고 지나간다 — 대회는
     신청 기간이 짧아서 한 번 놓치면 끝이다.

     대회를 별도 메뉴로 두지 않은 이유는 src/lib/agenda.js 머리말 참고. */
  const agendaAll = useMemo(() => buildAgenda(
    { meetings, tournaments, guestPosts },
    {
      today: today(), me, clubId, isAdmin,
      venueName: (id) => venues.find((v) => v.id === id)?.name || '',
    },
  ), [meetings, tournaments, guestPosts, me, clubId, isAdmin, venues]);

  const agenda = useMemo(
    () => filterAgenda(agendaAll, { kinds, venueId, scopeIds }),
    [agendaAll, kinds, venueId, scopeIds],
  );
  const counts = useMemo(
    () => countByKind(filterAgenda(agendaAll, { venueId, scopeIds })),
    [agendaAll, venueId, scopeIds],
  );

  /* 목록 보기에서는 지난 것을 빼고 가까운 순서로. 달력 보기는 그 달
     전체를 보여 준다 — 지난 주에 무엇이 있었는지도 달력에서는 정보다. */
  const upcomingAgenda = useMemo(
    /* 대회는 날짜가 지나도 [종료] 전 며칠은 남긴다(agenda.js UNCLOSED_DAYS) */
    () => agenda.filter((it) => it.kind !== KIND.MEETING
      && (!it.date || it.date >= today() || (it.kind === KIND.TOURNAMENT && it.state === T_STATE.UNCLOSED))),
    [agenda],
  );
  const dayAll = useMemo(
    () => (pickedDate ? agenda.filter((it) => it.date === pickedDate) : []),
    [agenda, pickedDate],
  );
  /* 홈에서 고른 일정이면 그 한 건만. 목록에서 못 찾으면(범위·종류 필터) 그날 전체로 */
  const dayItems = useMemo(() => {
    if (!focusId) return dayAll;
    const one = dayAll.filter((it) => it.id === focusId);
    return one.length ? one : dayAll;
  }, [dayAll, focusId]);
  const focusOthers = focusId ? dayAll.length - dayItems.length : 0;

  /* ---------- 대회 참가 신청 ----------
     현황이 보여야 신청을 한다. 그래서 카드에서 바로 누른다 — 대회
     화면까지 들어가야 신청할 수 있으면 그 화면을 여는 사람만 신청한다. */
  const applyTo = (item) => {
    const gate = canApply(item.raw, me, today());
    if (!gate.ok) return flash(gate.reason);
    if (!meVal) return flash('프로필을 먼저 등록하세요');
    const fee = Number(item.raw?.signup?.fee) || 0;
    return Alert.alert(
      '대회 참가 신청',
      `${item.title}\n${item.date ? `${item.date} ` : ''}${item.sub}`
      + (fee ? `\n\n참가비 ${fee.toLocaleString()}원 — 운영진이 안내합니다.` : ''),
      [
        { text: '취소', style: 'cancel' },
        {
          text: '신청',
          onPress: async () => {
            try {
              await applyToTournament(clubId, item.id, me, meVal);
              flash('참가 신청을 보냈습니다');
            } catch (e) { flash('신청하지 못했습니다'); }
          },
        },
      ],
    );
  };

  const cancelApply = (item) => Alert.alert(
    '신청 취소', `${item.title} 참가 신청을 취소할까요?`,
    [
      { text: '아니요', style: 'cancel' },
      {
        text: '취소하기',
        style: 'destructive',
        onPress: async () => {
          await cancelTournamentApply(clubId, item.id, me);
          flash('신청을 취소했습니다');
        },
      },
    ],
  );

  /* 대회 카드를 누르면 그 대회의 대진·순위로 바로 */
  const openTournament = (id) => router.push({
    pathname: '/(tabs)/more', params: { open: 'tournament', from: 'schedule', ...(typeof id === 'string' && id ? { tid: id } : {}) },
  });
  /* [＋ 새 모임] — 정기·번개 모임인지, 클럽 내부 대회인지 먼저 고른다.
     클럽 대회는 [클럽 대회 › 새 대회 개설]과 같은 화면으로 간다.
     (협회·오픈 같은 큰 대회 등록은 앱 관리자만 — [대회 찾기]에 있다) */
  const newMeeting = () => {
    setEditing(null);
    setNd({ ...blank(), venueId: venueId || null });
    setLoadOpen(false);
    setOpen(true);
  };
  /* 고를 것이 두 개뿐이라 목록 시트 대신 큰 카드 두 장을 한 화면에 */
  const [chooser, setChooser] = useState(false);
  const pickNew = () => setChooser(true);
  const choose = (k) => {
    setChooser(false);
    if (k === 'tournament') {
      router.push({ pathname: '/(tabs)/more', params: { open: 'tournament', from: 'schedule', create: '1' } });
      return;
    }
    newMeeting();
  };
  const openGuest = () => router.push({
    pathname: '/(tabs)/more', params: { open: 'guest', from: 'schedule' },
  });


  /* 안드로이드 뒤로 = 등록 폼이 열려 있으면 폼부터 닫는다.

     예전에는 여기서 코트 선택도 풀었는데(전체 코트로 되돌림), 그러면
     "뒤로가기를 눌렀더니 홈이 아니라 전체 일정이 나온다"가 된다.
     코트 선택은 홈에서 바꾸는 것이므로 뒤로가기가 건드리지 않는다. */
  useBackHandler(() => {
    if (open) { closeForm(); return true; }
    return false;
  });

  /* ---------- 모임 수정 ----------
     "어느 날부터 면수·시간이 달라졌다"는 상황이 흔한데, 지금까진 취소하고
     다시 만드는 수밖에 없었다(지난 기록까지 날아간다). 그래서
       · 이 모임만 수정
       · 이 날짜 이후 같은 코트장 일정 전부 수정
     두 갈래를 준다. */
  const startEdit = (mt) => {
    setEditing(mt);
    setNd({
      kind: kindOf(mt),
      title: mt.title || '',
      costPerHead: mt.costPerHead ? String(mt.costPerHead) : '',
      capacity: capOf(mt) ? String(capOf(mt)) : '',
      memo: mt.memo || '',
      date: mt.date,
      time: mt.time || settings.startTime,
      /* 예전에 만든 모임에는 endTime 이 없다. 그때는 코트장/클럽 설정의
         종료 시각으로 채운다 — 빈칸으로 두면 타임 수 계산이 헛돈다. */
      endTime: mt.endTime || settings.endTime,
      place: mt.place || '',
      courts: String(mt.courts ?? settings.courts),
      rounds: String(mt.rounds ?? roundsFromSettings(settings)),
      venueId: mt.venueId || null,
      audience: meetingAudience(mt),
      audienceVenueId: meetingAudience(mt) === AUDIENCE.VENUE ? audienceVenueOf(mt) : null,
      surface: mt.surface || '',
      endScore: mt.endScore || 6,
      ranked: mt.ranked !== false,
      rsvpDeadlineDays: mt.rsvpDeadlineDays ?? null,
      repeat: 'none',
      until: '',
    });
    setOpen(true);
  };

  /* 종류별 칸 — 테니스가 아니면 면수·타임·점수·표면·랭킹을 저장하지 않는다(meetingKind.js) */
  const kindFields = () => {
    const tennis = nd.kind === MKIND.TENNIS;
    return {
      kind: nd.kind || MKIND.TENNIS,
      title: String(nd.title || '').trim(),
      memo: String(nd.memo || '').trim(),
      costPerHead: Math.max(0, Math.round(Number(nd.costPerHead) || 0)),
      capacity: capOf({ capacity: nd.capacity }),
      ...(tennis ? {} : { ranked: false, venueId: null }),
      /* 모집 대상 — 그룹을 골랐으면 그 그룹 id 를 같이 저장한다(그룹 없이 'venue' 면 클럽 전체로) */
      audience: nd.audience === AUDIENCE.VENUE && !nd.audienceVenueId ? AUDIENCE.CLUB : (nd.audience || AUDIENCE.CLUB),
      audienceVenueId: nd.audience === AUDIENCE.VENUE && nd.audienceVenueId ? nd.audienceVenueId : null,
    };
  };
  const editPatch = () => ({
    time: nd.time,
    endTime: nd.endTime || '',
    place: nd.place,
    courts: Math.max(1, +nd.courts || 1),
    rounds: Math.max(1, +nd.rounds || 1),
    venueId: nd.venueId || null,
    surface: nd.surface || '',
    endScore: nd.endScore || 6,
    ranked: nd.ranked !== false,
    rsvpDeadlineDays: nd.rsvpDeadlineDays ?? null,
    ...kindFields(),
  });

  const saveEditOne = async () => {
    await updateMeeting(clubId, editing.id, { ...editPatch(), date: nd.date });
    setOpen(false); setEditing(null); setNd(blank());
    flash('이 모임만 수정했습니다');
  };

  const saveEditForward = () => {
    const patch = editPatch();          // 날짜는 옮기지 않는다 — 이후 일정의 날짜는 그대로
    const label = editing.venueId
      ? `${venues.find((v) => v.id === editing.venueId)?.name || '이 코트장'} 일정`
      : '코트장 미지정 일정';
    Alert.alert(
      '이후 일정 일괄 수정',
      `${editing.date}부터의 ${label}에 이번 변경(면수·시간·타임 등)을 적용합니다.\n`
      + '지난 일정과 이미 기록된 참석·대진은 그대로 남습니다.',
      [
        { text: '취소', style: 'cancel' },
        {
          text: '적용',
          onPress: async () => {
            const n = await updateMeetingsFrom(clubId, editing.date, patch, { venueId: editing.venueId || null });
            setOpen(false); setEditing(null); setNd(blank());
            flash(`${n}건의 일정을 수정했습니다`);
          },
        },
      ],
    );
  };

  /* 모임 카드의 ⋯ 메뉴 */
  const meetingMenu = (mt) => sheet.open({
    title: `${mt.date} ${mt.time || ''}`,
    options: [
      { key: 'edit', label: '이 모임 수정', icon: '✏️' },
      { key: 'cancel', label: mt.canceled ? '취소 해제' : '우천/사정 취소', icon: '🌧' },
      { key: 'delete', label: '모임 삭제', icon: '🗑', destructive: true },
    ],
    destructiveIndex: 2,
    onSelect: (o) => {
      if (o.key === 'edit') return startEdit(mt);
      if (o.key === 'cancel') {
        updateMeeting(clubId, mt.id, { canceled: !mt.canceled });
        return flash(mt.canceled ? '취소를 해제했습니다' : '모임을 취소했습니다');
      }
      return Alert.alert('모임 삭제',
        '이 모임과 기록된 참석·대진이 함께 지워집니다. 되돌릴 수 없습니다.',
        [
          { text: '취소', style: 'cancel' },
          {
            text: '삭제',
            style: 'destructive',
            onPress: () => { deleteMeeting(clubId, mt.id); flash('삭제했습니다'); },
          },
        ]);
    },
  });

  /* 등록 — 반복이면 기한까지 한 번에 생성 */
  const saving = useRef(false);
  const submit = () => {
    if (!nd.date) return flash('날짜를 선택하세요');
    const base = {
      time: nd.time, endTime: nd.endTime || '', place: nd.place,
      courts: Math.max(1, +nd.courts || 1),
      rounds: Math.max(1, +nd.rounds || 1),
      venueId: nd.venueId || null,
      surface: nd.surface || '',
      endScore: nd.endScore || 6,
      ranked: nd.ranked !== false,
      rsvpDeadlineDays: nd.rsvpDeadlineDays ?? null,
      ...kindFields(),
    };
    if (nd.kind !== MKIND.TENNIS && !String(nd.title || '').trim()) return flash('모임 제목을 적어 주세요');
    /* ⚠️ 같은 날 · 같은 시간 · 같은 코트장 모임은 다시 만들지 않는다.
          정기 일정을 두 번 등록해 10/11 06:00 이 두 장 생긴 적이 있다(앱 주인).
          등록 버튼을 두 번 눌러도 한 번만 들어가게 saving 으로 막는다. */
    if (saving.current) return;
    if (nd.repeat === 'none') {
      const add = () => {
        saving.current = true;
        Promise.resolve(addMeeting(clubId, { ...base, date: nd.date }))
          .finally(() => { saving.current = false; });
        setNd(blank()); setOpen(false);
        flash('모임 등록 완료');
      };
      if (clashingDates(meetings, base, [nd.date]).length) {
        return Alert.alert('같은 모임이 이미 있습니다',
          `${nd.date} ${base.time}${venueNameOf(base) ? ` · ${venueNameOf(base)}` : ''} 모임이 이미 등록되어 있습니다.\n그래도 하나 더 만들까요?`,
          [{ text: '취소', style: 'cancel' }, { text: '그래도 만들기', onPress: add }]);
      }
      return add();
    }
    if (!nd.until) return flash('반복 종료일(기한)을 선택하세요');
    const all = expandRecurrence(nd.date, nd.until, nd.repeat);
    if (!all.length) return flash('생성할 날짜가 없습니다. 기한을 확인하세요');
    const clash = new Set(clashingDates(meetings, base, all));
    const dates = all.filter((d) => !clash.has(d));
    if (!dates.length) {
      return Alert.alert('이미 모두 등록되어 있습니다',
        `${all.length}개 날짜 모두 같은 시간·같은 코트장 모임이 이미 있습니다. 새로 만들 것이 없습니다.`);
    }
    Alert.alert(
      '정기 모임 등록',
      `${REPEAT_TYPES.find((r) => r.key === nd.repeat)?.name} · ${dowName(nd.date)}요일 ${nd.time}\n`
      + `${dates[0]} ~ ${dates[dates.length - 1]}\n\n총 ${dates.length}개의 모임을 한 번에 등록합니다.`
      + (clash.size ? `\n이미 같은 모임이 있는 ${clash.size}개 날짜는 건너뜁니다.` : ''),
      [
        { text: '취소', style: 'cancel' },
        {
          text: `${dates.length}개 등록`,
          onPress: async () => {
            if (saving.current) return;
            saving.current = true;
            try {
              await addMeetingsBatch(clubId, dates.map((d) => ({ ...base, date: d, recurring: nd.repeat })));
              setNd(blank()); setOpen(false);
              flash(`정기 모임 ${dates.length}개 등록 완료`);
            } catch (e) {
              flash('등록에 실패했습니다');
            } finally {
              saving.current = false;
            }
          },
        },
      ],
    );
  };

  /* 모임 카드 하나.

     함수로 빼 둔 이유: 목록 보기와 달력 보기가 같은 카드를 그린다.
     달력에서 날짜를 누르면 그날 모임이 아래에 뜨는데, 거기에 다른
     모양의 카드가 나오면 같은 모임인지 알아보기 어렵다. 그리고
     참석 투표 같은 것을 두 벌 관리하게 된다. */
  const meetingCard = (mt) => {
            const tennis = isTennis(mt);
            const kinfo = kindInfo(mt);
            const ms = myStatus(mt, me);
            /* 날씨(우천)는 테니스만 — 회식·일반 모임엔 띄우지 않는다 */
            const w = tennis ? weatherFor(mt.date, mt.forecast) : null;
            const sum = rsvpSummary(members, mt);
            const mine = mt.rsvp?.[me];
            const canMine = canRsvpSelf(meVal, mt);
            const blocked = rsvpBlockReason(meVal, mt, audienceNameOf(mt));
            const isOpen = expanded === mt.id;
            /* 내 코트 / 다른 코트 구분 — 전체 일정에서 둘이 똑같이 보여 헷갈렸다(앱 주인).
               내 코트는 왼쪽 초록 띠, 다른 코트는 띠·그늘 없이 납작하게 + 이름표.
               흐리게 하지는 않는다(같은 클럽 일정이라 읽을 수는 있어야 한다).
               일반 회원에겐 다른 코트 모임의 투표 현황·명단도 접는다 — 할 일이 없다. */
            const tie = meetingTie(meVal, mt, venues.length);
            const other = tie === 'other';
            const quiet = other && !isAdmin;
            return (
              <Card key={mt.id} flat={other} style={{
                marginBottom: 10, opacity: mt.canceled ? 0.5 : 1,
                ...(tie === 'mine' ? { borderLeftWidth: 4, borderLeftColor: C.green } : null),
                ...(quiet ? { paddingVertical: 12 } : null),
              }}>
                <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
                  <View style={{ flex: 1 }}>
                    {tie !== 'plain' && (
                      <Text style={{
                        alignSelf: 'flex-start', fontSize: 10.5, fontWeight: '800', marginBottom: 4,
                        paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, overflow: 'hidden',
                        color: other ? C.sub : C.green,
                        backgroundColor: other ? C.fill : C.greenSoft,
                      }}>
                        {other ? '다른 코트장' : '내 코트'}
                      </Text>
                    )}
                    {/* 모임 종류 — 테니스가 아니면 아이콘·색 이름표와 제목 */}
                    {!tennis && (
                      <Text style={{
                        alignSelf: 'flex-start', fontSize: 10.5, fontWeight: '800', marginBottom: 4,
                        paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, overflow: 'hidden',
                        color: kinfo.color, backgroundColor: kinfo.bg,
                      }}>{`${kinfo.icon} ${kinfo.label}`}</Text>
                    )}
                    {!tennis && !!mt.title && (
                      <Text style={{ fontWeight: '800', fontSize: 15.5, color: C.text, marginBottom: 2 }}>{mt.title}</Text>
                    )}
                    <Text style={{ fontWeight: '700', fontSize: tennis ? 15 : 13.5, color: other ? C.sub : C.text }}>
                      {Number(mt.date.slice(5, 7))}/{Number(mt.date.slice(8, 10))}({dowName(mt.date)}) {mt.time}{mt.endTime ? `~${mt.endTime}` : ''}
                      {mt.canceled ? (tennis ? ' · 우천취소' : ' · 취소') : ''}
                    </Text>
                    <Text style={{ fontSize: 12, color: C.sub, marginTop: 2 }}>
                      {tennis
                        ? `${venueNameOf(mt) || mt.place || '장소 미정'} · 코트 ${mt.courts}면 · ${mt.rounds}타임${mt.recurring ? ' · 정기' : ''}`
                        : [mt.place || '장소 미정', mt.costPerHead ? `1인 약 ${Number(mt.costPerHead).toLocaleString()}원` : ''].filter(Boolean).join(' · ')}
                      {capOf(mt) ? ` · 정원 ${capOf(mt)}명` : ''}
                    </Text>
                    {!tennis && !!mt.memo && (
                      <Text style={{ fontSize: 12, color: C.sub, marginTop: 2 }}>{mt.memo}</Text>
                    )}
                  </View>
                  {w && (
                    <View style={{ alignItems: 'center' }}>
                      <Text style={{ fontSize: 20 }}>{w.icon}</Text>
                      <Text style={{ fontSize: 10, color: C.sub }}>{w.temp}°/{w.rain}%</Text>
                    </View>
                  )}
                  {isAdmin && (
                    <Pressable onPress={() => meetingMenu(mt)} hitSlop={10}
                      style={{ width: 30, height: 30, alignItems: 'center', justifyContent: 'center' }}>
                      <Text style={{ fontSize: 18, color: C.faint }}>⋯</Text>
                    </Pressable>
                  )}
                </View>

                {!mt.canceled && (
                  <>
                    {/* 내 참석 — 내가 속한 코트장의 모임에서만 누른다.
                       운영진은 모든 코트를 보지만, 안 나가는 코트에 자기
                       참석을 넣으면 그 코트 대진에 잡히고 당일에 빈다. */}
                    {canMine ? (
                      <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                        {RSVP_OPTS.map(([v, label]) => (
                          <Pressable key={v}
                            onPress={() => {
                              /* 참석은 정원을 본다 — 꽉 찼으면 대기 순번(meetingKind.joinValue) */
                              const val = v === RSVP.YES ? joinValue(mt, me) : v;
                              setRsvp(clubId, mt.id, me, val, me);
                              flash(val === RSVP.YES || v !== RSVP.YES ? `${label} 처리` : '정원이 차서 대기 명단에 올렸습니다. 자리가 나면 자동으로 참석이 됩니다');
                            }}
                            style={{
                              flex: 1, paddingVertical: 8, borderRadius: 12, alignItems: 'center',
                              backgroundColor: (v === RSVP.YES ? (ms.status === 'yes' || ms.status === 'promoted' || ms.status === 'wait') : mine === v)
                                ? (v === RSVP.YES && ms.status === 'wait' ? '#B45309' : C.green) : '#f5f5f4',
                            }}>
                            <Text style={{ fontWeight: '700', fontSize: 13, color: (v === RSVP.YES ? ms.status !== 'no' && ms.status !== 'none' : mine === v) ? '#fff' : C.sub }}>
                              {v === RSVP.YES && ms.status === 'wait' ? `대기 ${ms.order}번` : label}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    ) : !!blocked && !other && (
                      <Text style={{ fontSize: 11, color: C.faint, marginTop: 10 }}>{blocked}</Text>
                    )}
                    {canMine && ms.status === 'wait' && (
                      <Text style={{ fontSize: 11.5, color: '#B45309', fontWeight: '700', marginTop: 6 }}>
                        {`정원이 차서 대기 ${ms.order}번입니다(대기 ${ms.of}명). 참석자가 취소하면 순서대로 자동 참석이 되고 알림이 갑니다.`}
                      </Text>
                    )}
                    {canMine && ms.status === 'promoted' && (
                      <Text style={{ fontSize: 11.5, color: C.green, fontWeight: '700', marginTop: 6 }}>
                        자리가 나서 대기에서 참석으로 확정됐습니다
                      </Text>
                    )}
                    {quiet && (
                      <Text style={{ fontSize: 11, color: C.faint, marginTop: 6 }}>내 참석 대상이 아닌 모임입니다</Text>
                    )}

                    {!quiet && (<>
                    {/* 투표 마감 안내 — 자동 요청 알림에 적힌 마감과 같은 값.
                       마감은 안내다: 지나도 버튼은 막지 않는다(급한 변경은 운영진이 받는다). */}
                    {(askCfg.enabled || mt.rsvpDeadlineDays != null) && (() => {
                      const [ny, nt] = kstNow();
                      const lb = deadlineLabel(mt, askCfg, ny, nt);
                      if (!lb) return null;
                      return (
                        <Text style={{ fontSize: 11.5, marginTop: 8, fontWeight: '700', color: lb.passed ? C.faint : lb.urgent ? '#B91C1C' : '#B45309' }}>
                          {lb.passed ? `${lb.text} · 바꿀 일이 있으면 운영진에게 알려 주세요` : lb.text}
                        </Text>
                      );
                    })()}

                    {/* 현황 한 줄 — 명단을 안 그려도 상태를 안다 */}
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 }}>
                      <Chip tone="green">{sum.cap ? `참석 ${sum.going}/${sum.cap}` : `참석 ${sum.going}`}</Chip>
                      {sum.wait > 0 && <Chip tone="warn">대기 {sum.wait}</Chip>}
                      <Chip tone="default">불참 {sum.no}</Chip>
                      {sum.none > 0 && <Chip tone="warn">미응답 {sum.none}</Chip>}
                      <View style={{ flex: 1 }} />
                      <Pressable onPress={() => setExpanded(isOpen ? null : mt.id)} hitSlop={8}>
                        <Text style={{ fontSize: 11.5, color: C.green, fontWeight: '700' }}>
                          {isOpen ? '접기' : '명단'}
                        </Text>
                      </Pressable>
                    </View>

                    {/* 대진으로 — 명단을 확인·확정한 다음 이 모임의 대진으로 바로 간다.
                       예전엔 홈에서 모임을 누르면 명단 확인 없이 대진으로 넘어갔다(앱 주인). */}
                    {/* 대진은 테니스만 */}
                    {tennis && (isAdmin || mt.matches?.length > 0) && (
                      <Pressable
                        onPress={() => router.push({ pathname: '/(tabs)/match', params: { meetingId: mt.id } })}
                        style={({ pressed }) => ({
                          flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
                          marginTop: 10, paddingVertical: 10, borderRadius: 12,
                          borderWidth: 1, borderColor: C.green, backgroundColor: pressed ? C.greenSoft : 'transparent',
                        })}>
                        <Text style={{ fontSize: 13, fontWeight: '800', color: C.green }}>
                          {mt.matches?.length ? `대진표 보기 · ${mt.matches.length}경기` : '명단 확정 후 대진 짜기'}
                        </Text>
                        <Text style={{ fontSize: 13, fontWeight: '800', color: C.green }}>→</Text>
                      </Pressable>
                    )}

                    {/* 펼쳤을 때만 사람을 그린다.
                       예전에는 모임마다 회원 전원 칩을 그렸다. 모임 100건 ×
                       회원 200명이면 칩 2만 개고, 화면이 열리는 데서 걸린다. */}
                    {isOpen && (
                      <View style={{ marginTop: 10, borderTopWidth: 1, borderTopColor: '#f5f5f4', paddingTop: 10 }}>
                        <Text style={{ fontSize: 10.5, color: C.faint, marginBottom: 4 }}>
                          대상 {sum.target}명 · {meetingAudience(mt) === AUDIENCE.VENUE
                            ? `${audienceNameOf(mt) || '그룹'} 회원`
                            : AUDIENCE_LABEL[meetingAudience(mt)]}
                        </Text>
                        {/* 코트장 모임의 대상은 그 코트장에 배정된 회원만(2026-12-31). 미배정 회원을
                           클럽 전체로 대신 채우지 않는다 — 대신 배정이 필요하다고 알린다. */}
                        {meetingAudience(mt) === AUDIENCE.VENUE && (sum.target === 0 || unassignedForMeeting(members, mt) > 0) && (
                          <View style={{ marginBottom: 8, padding: 10, borderRadius: 10, backgroundColor: '#fffbeb', borderWidth: 1, borderColor: '#fde68a' }}>
                            <Text style={{ fontSize: 12, color: '#92400e', lineHeight: 17 }}>
                              {sum.target === 0
                                ? `${audienceNameOf(mt) || '이 그룹'}에 배정된 회원이 없어 참석 대상이 비어 있습니다.`
                                : `코트장 미배정 회원 ${unassignedForMeeting(members, mt)}명은 이 모임 대상에서 빠져 있습니다.`}
                              {isAdmin ? ' 회원 목록에서 코트장을 배정하거나, 모임 수정에서 모집 대상을 「우리 클럽 전체」로 바꿔 주세요.' : ' 운영진에게 코트장 배정을 요청해 주세요.'}
                            </Text>
                          </View>
                        )}
                        {/* 명단을 참석 · 불참 · 미응답으로 나눠 제목을 단다.
                           예전엔 참석자 칩과 아래 "대신 처리" 칩이 제목 없이 이어져서
                           어느 줄이 참석이고 어느 줄이 미응답인지 헷갈렸다(앱 주인). */}
                        {(() => {
                          const g = rsvpGroups(members, mt);
                          return (
                            <>
                              <RsvpGroup tone="yes" label="참석" people={[...g.yes, ...g.guests]}
                                empty="아직 참석자가 없습니다" />
                              {g.wait.length > 0 && <RsvpGroup tone="none" label="대기(순번)" people={g.wait.map((p) => ({ ...p, name: `${p.order}. ${p.name}` }))} />}
                              {g.no.length > 0 && <RsvpGroup tone="no" label="불참" people={g.no} />}
                              {g.none.length > 0 && <RsvpGroup tone="none" label="미응답" people={g.none} />}
                            </>
                          );
                        })()}

                        {isAdmin && allowsOutside(mt) && (
                          <OutsideGuests mt={mt} onSave={(guests, msg) => { updateMeeting(clubId, mt.id, { guests }); flash(msg); }} />
                        )}

                        {isAdmin && (
                          /* 운영진 칸 — 위 명단(보기)과 섞이지 않게 회색 상자로 따로 묶는다 */
                          <View style={{
                            marginTop: 14, padding: 12, borderRadius: 14,
                            backgroundColor: C.fill, borderWidth: 1, borderColor: C.border,
                          }}>
                            <Text style={{ fontSize: 13, fontWeight: '800', color: C.text, marginBottom: 8 }}>
                              운영진 · 대신 처리
                            </Text>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                              <View style={{ flex: 1 }}>
                                <Text style={{ fontSize: 10.5, color: C.faint }}>
                                  {askCfg.enabled && askSchedule(mt, askCfg).length
                                    ? `자동 요청 ${askSchedule(mt, askCfg).map((x) => shortWhen(x.ymd, x.time)).join(' · ')}`
                                    : '자동 요청 꺼짐'}
                                  {mt.rsvpAsk?.count ? ` · ${mt.rsvpAsk.count}회 발송` : ''}
                                </Text>
                              </View>
                              <Btn small tone={sum.none ? 'primary' : 'ghost'} onPress={() => askRsvp(mt)}>
                                투표 요청
                              </Btn>
                            </View>

                            {/* 모임 뒤 정산 — 참석자 1/N 일회성 정산(회비 관리 › 일회성 정산에 생긴다). 회장·총무만 */}
                            {canFees && (
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }}>
                                <Text style={{ flex: 1, fontSize: 10.5, color: C.faint }}>
                                  {`참석자 ${sum.going - sum.guests}명에게 1/N 정산을 만듭니다`}
                                </Text>
                                <Btn small tone="ghost" onPress={() => setSettle(settlementDraft(mt, nameOf))}>정산 만들기</Btn>
                              </View>
                            )}

                            {/* 앱 없는 회원에게 — 투표 요청(푸시)은 앱이 있어야 닿는다 */}
                            {offlineTargets(members, mt).length > 0 && (
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }}>
                                <View style={{ flex: 1 }}>
                                  <Text style={{ fontSize: 10.5, color: C.faint }}>
                                    앱 없는 회원 {offlineTargets(members, mt).length}명
                                    {offlineUnanswered(members, mt) ? ` · 미응답 ${offlineUnanswered(members, mt)}명` : ' · 모두 응답'}
                                  </Text>
                                  <Pressable onPress={renewRsvpLink} hitSlop={6}>
                                    <Text style={{ fontSize: 10, color: C.faint, textDecorationLine: 'underline', marginTop: 2 }}>
                                      링크 새로 만들기
                                    </Text>
                                  </Pressable>
                                </View>
                                <Btn small tone={offlineUnanswered(members, mt) ? 'primary' : 'ghost'}
                                  onPress={() => shareRsvpLink(mt)}>
                                  카톡으로 보내기
                                </Btn>
                              </View>
                            )}

                            <Text style={{ fontSize: 11, color: C.sub, marginTop: 12, marginBottom: 6, lineHeight: 16 }}>
                              이름을 누를 때마다 미응답 → 참석 → 불참 → 미응답 순으로 바뀝니다{'\n'}
                              <Text style={{ color: C.green, fontWeight: '800' }}>■ 참석</Text>
                              {'  '}<Text style={{ color: '#b91c1c', fontWeight: '800' }}>■ 불참</Text>
                              {'  '}<Text style={{ color: C.faint, fontWeight: '800' }}>□ 미응답</Text>
                              {'  '}🔗 본인이 카톡 링크로 답함
                            </Text>
                            {/* 이름 검색 · 미응답만(2027-01-02, 앱 주인) — 대상이 많으면 칩 사이에서 찾기 어렵다 */}
                            {(() => {
                              const all = membersForMeeting(members, mt);
                              const shown = filterByName(all, rsvpQ).filter((m) => !rsvpPending || !mt.rsvp?.[m.id]);
                              return (
                                <View style={{ marginBottom: 8 }}>
                                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                    <View style={{ flex: 1 }}>
                                      <Field placeholder="이름으로 찾기" value={rsvpQ} onChangeText={setRsvpQ} />
                                    </View>
                                    <Chip tone={rsvpPending ? 'green' : 'outline'} onPress={() => setRsvpPending(!rsvpPending)}>미응답만</Chip>
                                  </View>
                                  {(rsvpQ.trim() || rsvpPending) && (
                                    <Text style={{ fontSize: 10.5, color: C.faint, marginTop: 4 }}>
                                      {shown.length ? `${all.length}명 중 ${shown.length}명` : (rsvpQ.trim() ? `"${rsvpQ.trim()}" 이름이 이 모임 대상에 없습니다` : '미응답인 사람이 없습니다')}
                                    </Text>
                                  )}
                                </View>
                              );
                            })()}
                            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
                              {filterByName(membersForMeeting(members, mt), rsvpQ).filter((m) => !rsvpPending || !mt.rsvp?.[m.id]).map((m) => {
                                const v = mt.rsvp?.[m.id];
                                const on = v === RSVP.YES;
                                return (
                                  <Pressable key={m.id}
                                    onPress={() => {
                                      const nx = nextRsvp(v);
                                      if (nx) setRsvp(clubId, mt.id, m.id, nx, me);
                                      else clearRsvp(clubId, mt.id, m.id, me);
                                    }}
                                    accessibilityLabel={`${m.name} ${on ? '참석' : v === RSVP.NO ? '불참' : '미응답'} — 누르면 ${nextRsvp(v) === 'yes' ? '참석' : nextRsvp(v) === 'no' ? '불참' : '미응답'}으로`}
                                    style={{
                                      paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8,
                                      backgroundColor: on ? C.green : v === RSVP.NO ? '#fee2e2' : C.surface,
                                      borderWidth: 1, borderColor: on ? C.green : v === RSVP.NO ? '#fecaca' : C.border,
                                    }}>
                                    <Text style={{
                                      fontSize: 11, fontWeight: '700',
                                      /* 여성은 분홍 — 초록 바탕(참석)에서는 읽히게 연한 분홍 */
                                      color: m.gender === 'F'
                                        ? (on ? '#FFD3E0' : C.female)
                                        : on ? '#fff' : v === RSVP.NO ? '#b91c1c' : C.sub,
                                    }}>
                                      {m.name}{on ? ' ✓' : ''}
                                      {/* 🔗 = 본인이 카톡 링크로 답함. 총무가 대신 누른 것과 구별된다 */}
                                      {answeredViaLink(mt, m.id) ? ' 🔗' : ''}
                                    </Text>
                                  </Pressable>
                                );
                              })}
                            </View>

                            <View style={{ flexDirection: 'row', gap: 6, marginTop: 10 }}>
                              {/* 일괄 처리는 이 모임 대상자에게만. rsvpBy 도 같이 덮는다 —
                                 안 그러면 운영진이 누른 변경이 "회원이 마음을 바꿨다"로
                                 읽혀 운영진에게 알림이 되돌아온다. */}
                              <Btn small tone="ghost" onPress={() => {
                                const map = { ...(mt.rsvp || {}) };
                                const by = { ...(mt.rsvpBy || {}) };
                                membersForMeeting(members, mt).forEach((m) => {
                                  map[m.id] = RSVP.YES; by[m.id] = me;
                                });
                                updateMeeting(clubId, mt.id, { rsvp: map, rsvpBy: by });
                                flash('대상자 전원 참석 처리');
                              }}>전원 참석</Btn>
                              <Btn small tone="ghost" onPress={() => {
                                updateMeeting(clubId, mt.id, { rsvp: {}, rsvpBy: {} });
                                flash('참석 초기화');
                              }}>초기화</Btn>
                            </View>
                          </View>
                        )}
                      </View>
                    )}
                    </>)}
                  </>
                )}
              </Card>
            );
  };

  /* 종류가 섞인 목록을 그린다. 모임은 원래 카드를 그대로 쓴다 —
     달력에서 눌렀을 때 다른 모양이 나오면 같은 모임인지 알기 어렵다. */
  const agendaItem = (it) => {
    if (it.kind === KIND.MEETING) return meetingCard(it.raw);
    if (it.kind === KIND.TOURNAMENT) {
      return (
        <TournamentCard key={it.key} item={it} today={today()} onOpen={() => openTournament(it.raw?.id)}
          apply={() => applyTo(it)} cancel={() => cancelApply(it)} />
      );
    }
    return <GuestCard key={it.key} item={it} today={today()} onOpen={openGuest} />;
  };

  const preview = nd && nd.repeat !== 'none' && nd.date && nd.until
    ? expandRecurrence(nd.date, nd.until, nd.repeat) : [];

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScreenHeader
        title="일정"
        subtitle={`${venueId ? (venues.find((v) => v.id === venueId)?.name || '') : club?.name || '테니스클럽'} · 예정 ${myTotal + otherView.total}건`}
        right={isAdmin ? (
          <Pressable onPress={bulkMenu} hitSlop={10}>
            <Text style={{ fontSize: 12.5, color: C.sub, fontWeight: '700' }}>정리</Text>
          </Pressable>
        ) : undefined}
      />
      <ScrollView ref={listRef} contentContainerStyle={{ padding: 16, paddingBottom: bottomPad }}>
        {/* 코트장 필터 — 여러 곳을 운영하는 클럽 */}
        {scopeVenues.length > 1 && (
          <View style={{ marginBottom: S.md, zIndex: 20 }}>
            <VenuePicker mineIds={meVal?.venueIds} venues={scopeVenues} value={venueId} onChange={setVenueId} />
          </View>
        )}

        <AdBanner ads={ads} slot={AD_SLOTS.SCHEDULE} variant="strip" style={{ marginBottom: S.md }} />

        {/* 협회·오픈 대회로 가는 문 한 짝.

           ⚠️ 여기가 외부 대회가 이 화면에 개입하는 전부다. 목록에도
              달력에도 들어가지 않는다. 이유는 두 가지.
                1. 성격이 다르다. 우리 일정은 "내가 가야 하는 것",
                   오픈 대회는 "관심 있으면 나가는 것"이다. 한 줄에
                   섞으면 화요일 정기 모임과 전국대회가 같은 무게로 보인다.
                2. 양이 다르다. 전국 대회는 한 달에 수십 건, 우리 일정은
                   여덟 번이다. 섞으면 우리 일정이 묻히고 달력은 거의
                   모든 날에 점이 찍혀 쓸모가 없어진다.

           목록을 여기서 구독하지 않는 것도 일부러다. 일정 화면은 모든
           회원이 매일 여는 곳이라, 여기에 루트 컬렉션 구독을 하나 더
           붙이면 읽기 비용이 사람 수만큼 곱해진다. 건수는 넘어간
           화면에서 센다. */}
        {/* 디자인: 옅은 초록 바탕 + 왼쪽 초록 띠 + 동그란 아이콘. 글씨는 크게,
           색은 앱의 초록 하나만 — 광고처럼 번쩍이지 않으면서 일정 카드들 사이에서
           「이건 다른 곳으로 가는 문」으로 읽히게. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="협회·오픈 대회 찾아보기"
          onPress={() => router.push({
            pathname: '/(tabs)/more', params: { open: 'opens', from: 'schedule' },
          })}
          style={({ pressed }) => ({
            marginBottom: S.md, opacity: pressed ? 0.85 : 1,
            flexDirection: 'row', alignItems: 'center', gap: 12,
            paddingVertical: 14, paddingHorizontal: 14,
            borderRadius: R.lg, backgroundColor: C.greenSoft,
            borderWidth: 1, borderColor: C.lime2, borderLeftWidth: 4, borderLeftColor: C.green,
          })}>
          <View style={{
            width: 40, height: 40, borderRadius: 20, backgroundColor: C.green,
            alignItems: 'center', justifyContent: 'center',
          }}>
            <Icon name="tournament" size={20} color="#fff" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 16, fontWeight: '800', color: C.green, letterSpacing: -0.2 }}>
              협회·오픈 대회 찾아보기
            </Text>
            <Text style={{ fontSize: 12.5, color: C.sub, marginTop: 3, lineHeight: 17 }}>
              전국 대회 일정·접수 마감을 한눈에 — 우리 클럽 일정과는 따로 봅니다
            </Text>
          </View>
          <Icon name="forward" size={18} color={C.green} />
        </Pressable>

        {/* 보기 전환(목록/달력)과 종류 거르기 */}
        <AgendaControls
          view={view} setView={(v) => { setView(v); setPickedDate(null); setFocusId(null); }}
          kinds={kinds} setKinds={setKinds} counts={counts}
          monthKey={calMonth}
          onShiftMonth={(d) => { setCalMonth(shiftAgendaMonth(calMonth, d)); setPickedDate(null); }}
        />

        {/* 주간 날짜 띠 — 목록 보기에서만.
            달력 보기에는 달력이 이미 있으므로 두 번 그리지 않는다.
            누르면 그 날짜로 걸러 보고, 같은 날을 다시 누르면 해제된다 —
            한 번 누르면 풀 방법이 없으면 갇힌 느낌이 든다. */}
        {view !== 'calendar' && (
          <View style={{ marginBottom: S.md }}>
            <WeekStrip
              days={weekDays(today(), agenda)}
              value={pickedDate}
              onPick={(d) => { setFocusId(null); setPickedDate(pickedDate === d ? null : d); }}
            />
            {!!pickedDate && (focusId && dayItems !== dayAll ? (
              /* 홈에서 누른 일정 하나만 보는 중 — 같은 날 다른 일정은 눌러야 보인다 */
              <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 12, marginTop: 8, flexWrap: 'wrap' }}>
                <Text style={{ fontSize: 12, color: C.sub, fontWeight: '600' }}>홈에서 고른 일정</Text>
                {focusOthers > 0 && (
                  <Pressable onPress={() => setFocusId(null)} hitSlop={8}>
                    <Text style={{ fontSize: 12, color: C.green2, fontWeight: '700' }}>{`같은 날 다른 일정 ${focusOthers}건`}</Text>
                  </Pressable>
                )}
                <Pressable onPress={() => { setFocusId(null); setPickedDate(null); setExpanded(null); }} hitSlop={8}>
                  <Text style={{ fontSize: 12, color: C.green2, fontWeight: '700' }}>전체 일정</Text>
                </Pressable>
              </View>
            ) : (
              <Pressable onPress={() => { setFocusId(null); setPickedDate(null); }} hitSlop={8}
                style={{ alignSelf: 'center', marginTop: 8 }}>
                <Text style={{ fontSize: 12, color: C.green2, fontWeight: '600' }}>
                  {pickedDate.slice(5).replace('-', '월 ')}일만 보는 중 · 해제
                </Text>
              </Pressable>
            ))}
          </View>
        )}

        {view === 'calendar' ? (
          <>
            <CalendarView
              monthKey={calMonth} items={agenda} today={today()}
              selected={pickedDate} onSelect={(d) => { setFocusId(null); setPickedDate(d); }}
            />
            {!pickedDate && (
              <Text style={{
                fontSize: 11.5, color: C.faint, textAlign: 'center', marginTop: 10,
              }}>
                날짜를 누르면 그날 일정이 아래에 나옵니다
              </Text>
            )}
            <DayList date={pickedDate} items={dayItems} today={today()} renderItem={agendaItem} />
          </>
        ) : pickedDate ? (
          /* 띠에서 날짜를 고르면 그 날만 본다. 달력 보기가 쓰는 것과
             같은 조각을 재활용한다 — 같은 일을 두 벌로 만들면 갈라진다. */
          <DayList date={pickedDate} items={dayItems} today={today()} renderItem={agendaItem} />
        ) : (
          <>
            {/* 대회·게스트 모집 — 날짜가 정해진 단발 일정이라 위에 모아 둔다.
               정기 모임 사이에 섞이면 묻히고, 대회는 놓치면 끝이다. */}
            {upcomingAgenda.length > 0 && (
              <>
                <SectionTitle hint="신청 현황이 함께 보입니다">대회 · 게스트 모집</SectionTitle>
                {upcomingAgenda.map(agendaItem)}
                {kinds.includes(KIND.MEETING) && <SectionTitle>정기 모임</SectionTitle>}
              </>
            )}

            {kinds.includes(KIND.MEETING) && (
              <>
                {byMonth.map((grp) => (
                  <View key={grp.key}>
                    <SectionTitle right={
                      <Text style={{ fontSize: 11, color: C.faint }}>{grp.items.length}건</Text>
                    }>{grp.label}</SectionTitle>

                    {grp.items.map(meetingCard)}
                  </View>
                ))}

                {/* 더보기 — 이번 달만 먼저 보여준 이유를 같이 적는다 */}
                {hasMore && (
                  <Btn full tone="ghost" onPress={() => setMonths(months + MONTH_STEP)}>
                    {`3개월 더 보기 (${hidden}건 더 있음)`}
                  </Btn>
                )}
                {!hasMore && months > 1 && upcoming.length > 0 && (
                  <Text style={{ fontSize: 11, color: C.faint, textAlign: 'center', marginTop: 4 }}>
                    {splitOn ? '내 코트 일정을 모두 표시했습니다' : '예정된 일정을 모두 표시했습니다'}
                  </Text>
                )}

                {/* 다른 코트장 일정 — 눌러야 펼친다 */}
                {splitOn && otherView.total > 0 && (
                  <View style={{ marginTop: upcoming.length ? S.xl : S.md }}>
                    {upcoming.length === 0 && (
                      <Text style={{ fontSize: 13, color: C.sub, textAlign: 'center', marginBottom: S.md }}>
                        내 코트에 예정된 일정이 없습니다
                      </Text>
                    )}
                    <Pressable onPress={() => setOtherOpen(!otherOpen)}
                      style={({ pressed }) => ({
                        flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
                        paddingVertical: 14, paddingHorizontal: 16, borderRadius: 14,
                        backgroundColor: C.fill, borderWidth: 1, borderColor: C.border,
                        opacity: pressed ? 0.7 : 1,
                      })}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 14, fontWeight: '800', color: C.text }}>
                          다른 코트장 일정 {otherView.total}건
                        </Text>
                        <Text style={{ fontSize: 11.5, color: C.sub, marginTop: 2 }}>
                          내가 나가지 않는 코트장 모임입니다
                        </Text>
                      </View>
                      <Text style={{ fontSize: 13, fontWeight: '700', color: C.green }}>
                        {otherOpen ? '접기 ▲' : '펼치기 ▼'}
                      </Text>
                    </Pressable>
                    {otherOpen && (
                      <>
                        {otherByMonth.map((grp) => (
                          <View key={`o-${grp.key}`}>
                            <SectionTitle right={
                              <Text style={{ fontSize: 11, color: C.faint }}>{grp.items.length}건</Text>
                            }>{grp.label}</SectionTitle>
                            {grp.items.map(meetingCard)}
                          </View>
                        ))}
                        {otherView.hasMore && (
                          <Btn full tone="ghost" onPress={() => setOtherMonths(otherMonths + MONTH_STEP)}>
                            {`다른 코트장 3개월 더 보기 (${otherView.hidden}건 더 있음)`}
                          </Btn>
                        )}
                      </>
                    )}
                  </View>
                )}
              </>
            )}

            {upcoming.length === 0 && upcomingAgenda.length === 0 && !(splitOn && otherView.total) && (
              <EmptyState
                icon="📅"
                title={venueId ? '이 코트장에 예정된 일정이 없습니다' : '예정된 일정이 없습니다'}
                body={isAdmin
                  ? '오른쪽 아래 [＋ 새 모임] 버튼으로 모임이나 클럽 대회를 등록하세요. 정기 모임이면 기한까지 한 번에 만들 수 있습니다.'
                  : '운영진이 일정을 등록하면 여기에 표시됩니다.'}
              />
            )}
          </>
        )}

      </ScrollView>


      {/* 새 모임 / 모임 수정 — 팝업.

         예전에는 이 폼을 목록 아래에 펼쳤다. [＋ 새 모임]을 눌러도
         화면에는 여전히 목록이 보이고 폼은 한참 아래에 있어서
         "버튼을 눌렀는데 등록할 데가 없다"가 됐다. 팝업으로 바꿔
         누르는 즉시 입력 화면이 뜨게 한다. */}
      <Modal
        visible={!!open && !!nd}
        animationType="slide"
        transparent
        onRequestClose={closeForm}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-end' }}>
          <View style={{
            backgroundColor: C.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20,
            maxHeight: '92%', paddingTop: 6,
          }}>
            {/* 손잡이 */}
            <View style={{
              width: 38, height: 4, borderRadius: 2, backgroundColor: C.border,
              alignSelf: 'center', marginBottom: 8,
            }} />
            <View style={{
              flexDirection: 'row', alignItems: 'center', paddingHorizontal: S.lg,
              paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: C.border,
            }}>
              <Text style={[F.h3, { flex: 1 }]}>{editing ? '모임 수정' : '새 모임 등록'}</Text>
              <Pressable onPress={closeForm} hitSlop={10}>
                <Text style={{ fontSize: 13, color: C.sub, fontWeight: '700' }}>닫기</Text>
              </Pressable>
            </View>
            <ScrollView
              contentContainerStyle={{ padding: S.lg, paddingBottom: 40 }}
              keyboardShouldPersistTaps="handled"
            >
              {!!nd && (<>
                {/* 이전 모임 불러오기(2027-01-02, 앱 주인) — 예전 모임의 양식 칸을 채운다.
                   날짜·참석·대진은 가져오지 않는다(src/lib/prefill.js). 새로 만들 때만 보인다. */}
                {!editing && (() => {
                  const past = recentMeetings(meetings);
                  if (!past.length) return null;
                  return (
                    <View style={{ marginBottom: 14 }}>
                      <Btn small tone="ghost" onPress={() => setLoadOpen(!loadOpen)}>
                        {loadOpen ? '이전 모임 닫기' : '📋 이전 모임 불러오기'}
                      </Btn>
                      {loadOpen && (
                        <View style={{ marginTop: 8, borderWidth: 1, borderColor: C.border, borderRadius: 12, overflow: 'hidden' }}>
                          {past.map((mt, i) => (
                            <Pressable key={mt.id} onPress={() => {
                              setNd(meetingDraft(mt, blank(), venues));
                              setLoadOpen(false);
                              flash('이전 모임 내용을 채웠습니다 — 날짜를 고르고 바꿀 것만 고치세요');
                            }} style={{ paddingVertical: 11, paddingHorizontal: 12, borderTopWidth: i ? 1 : 0, borderTopColor: C.border, backgroundColor: C.surface }}>
                              <Text style={{ fontSize: 13, color: C.text }} numberOfLines={1}>
                                {`${kindInfo(mt).icon || ''} ${meetingLine(mt, venues, Object.fromEntries(MEETING_KINDS.map((k) => [k.key, k.label])))}`.trim()}
                              </Text>
                            </Pressable>
                          ))}
                        </View>
                      )}
                    </View>
                  );
                })()}

                {/* 모임 종류 — 테니스가 아니면 면수·타임·점수는 숨긴다 */}
                <Label>모임 종류</Label>
                <View style={{ flexDirection: 'row', gap: 6, marginBottom: 12 }}>
                  {MEETING_KINDS.map((k) => (
                    <Chip key={k.key} tone={nd.kind === k.key ? 'green' : 'outline'}
                      onPress={() => setNd({ ...nd, kind: k.key })}>{`${k.icon} ${k.label}`}</Chip>
                  ))}
                </View>

                {nd.kind !== MKIND.TENNIS && (
                  <>
                    <Label>모임 제목</Label>
                    <Field placeholder={nd.kind === MKIND.DINNER ? '예: 송년 회식' : '예: 정기 총회'} value={nd.title}
                      onChangeText={(t) => setNd({ ...nd, title: t })} />
                  </>
                )}

                {nd.kind === MKIND.TENNIS && (
                <Text style={{ fontSize: 11, color: C.faint, marginBottom: 10 }}>
                  클럽 기본: {describeSettings(settings)}
                </Text>
                )}

                {nd.kind === MKIND.TENNIS && venues.length > 0 && (
                  <View style={{ marginBottom: 12 }}>
                    <Label hint="선택하면 면수·시간이 자동 입력됩니다">코트장</Label>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      <Chip tone={!nd.venueId ? 'green' : 'outline'} onPress={() => pickVenue(null)}>직접 입력</Chip>
                      {venues.map((v) => (
                        <Chip key={v.id} tone={nd.venueId === v.id ? 'green' : 'outline'} onPress={() => pickVenue(v)}>
                          {v.name} ({v.courts}면)
                        </Chip>
                      ))}
                    </View>
                  </View>
                )}

                {/* 모집 대상(2027-01-02, 앱 주인) — 참석 체크·투표 요청·카톡 링크·알림이 이 기준을 따른다 */}
                <View style={{ marginBottom: 12 }}>
                  <Label hint="참석 체크·투표 요청이 이 대상에게 갑니다">모집 대상</Label>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    <Chip tone={nd.audience === AUDIENCE.CLUB || !nd.audience ? 'green' : 'outline'}
                      onPress={() => setNd({ ...nd, audience: AUDIENCE.CLUB, audienceVenueId: null })}>우리 클럽 전체</Chip>
                    {/* 그룹(코트장·시간대 그룹) — 총괄 운영진은 모든 그룹, 나머지는 내가 속한(맡은) 그룹만.
                       범위는 useClub.scopeVenues 와 같다. 수정 중인 모임의 그룹이 범위 밖이면 그것도 보인다. */}
                    {audienceGroups.map((v) => (
                      <Chip key={v.id} tone={nd.audience === AUDIENCE.VENUE && nd.audienceVenueId === v.id ? 'green' : 'outline'}
                        onPress={() => setNd({ ...nd, audience: AUDIENCE.VENUE, audienceVenueId: v.id })}>
                        {v.name}
                      </Chip>
                    ))}
                    <Chip tone={nd.audience === AUDIENCE.OPEN ? 'green' : 'outline'}
                      onPress={() => setNd({ ...nd, audience: AUDIENCE.OPEN, audienceVenueId: null })}>외부 포함</Chip>
                  </View>
                  <Text style={{ fontSize: 10.5, color: C.faint, marginTop: 5 }}>
                    {nd.audience === AUDIENCE.VENUE
                      ? `${venues.find((v) => v.id === nd.audienceVenueId)?.name || '그 그룹'}에 배정된 회원만 참석 체크 대상입니다. 배정이 안 된 회원은 빠집니다.`
                      : nd.audience === AUDIENCE.OPEN
                        ? '클럽 회원 전원 + 외부 참가자. 외부 참가자는 모임 명단에서 운영진이 이름으로 추가합니다.'
                        : '코트장 배정과 상관없이 클럽 활동 회원 전원이 참석 체크 대상입니다.'}
                  </Text>
                </View>

                <Label>날짜</Label>
                <DateField value={nd.date} onChange={(v) => setNd({ ...nd, date: v })} minDate={today()} />

                {/* 시작·종료 시간.

                    ⚠️ 종료 시간을 바꾸면 타임 수를 다시 계산한다. 둘을
                       따로 두면 "10시~13시인데 5타임(3시간 20분)" 같은
                       값이 만들어지고, 그 상태로 대진을 짜면 마지막
                       타임이 코트를 비워 줘야 할 시간 뒤에 잡힌다.
                       계산은 코트장 설정이 쓰는 것과 같은 함수다. */}
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                  <View style={{ flex: 1 }}>
                    <Label>시작 시간</Label>
                    <TimeField value={nd.time} onChange={(v) => setNd({
                      ...nd,
                      time: v,
                      rounds: String(roundsFromSettings({
                        startTime: v, endTime: nd.endTime, roundMinutes: roundMin,
                      })),
                    })} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Label>종료 시간</Label>
                    <TimeField value={nd.endTime} onChange={(v) => setNd({
                      ...nd,
                      endTime: v,
                      rounds: String(roundsFromSettings({
                        startTime: nd.time, endTime: v, roundMinutes: roundMin,
                      })),
                    })} />
                  </View>
                </View>
                {nd.kind === MKIND.TENNIS && (<>
                <Text style={{ fontSize: 11.5, color: C.faint, marginTop: 5, lineHeight: 17 }}>
                  한 타임 {roundMin}분 기준으로 타임 수가 자동 계산됩니다.
                  아래에서 직접 고칠 수도 있습니다.
                </Text>

                <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                  <View style={{ flex: 1 }}>
                    <Label hint="선택">코트 표면</Label>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>
                      {SURFACES.map((s) => (
                        <Chip key={s} tone={nd.surface === s ? 'green' : 'outline'}
                          onPress={() => setNd({ ...nd, surface: nd.surface === s ? '' : s })}>{s}</Chip>
                      ))}
                    </View>
                  </View>
                </View>

                <View style={{ marginTop: 12 }}>
                  <Label hint="한 경기를 몇 게임까지 하는지">경기 종료 점수</Label>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>
                    {END_SCORES.map((sc) => (
                      <Chip key={sc} tone={nd.endScore === sc ? 'green' : 'outline'}
                        onPress={() => setNd({ ...nd, endScore: sc })}>{sc}게임</Chip>
                    ))}
                  </View>
                </View>

                <View style={{ marginTop: 14 }}>
                  <CheckRow
                    checked={nd.ranked !== false}
                    onToggle={() => setNd({ ...nd, ranked: nd.ranked === false })}
                    label="랭킹에 반영"
                    hint="끄면 이 모임의 경기 결과가 클럽 랭킹·전적에 들어가지 않습니다. 친선 경기나 연습 모임에 쓰세요."
                  />
                </View>

                <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                  <View style={{ flex: 1 }}>
                    <Label>코트 면수</Label>
                    <Field keyboardType="number-pad" value={nd.courts} onChangeText={(t) => setNd({ ...nd, courts: t })} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Label>타임(라운드) 수</Label>
                    <Field keyboardType="number-pad" value={nd.rounds} onChangeText={(t) => setNd({ ...nd, rounds: t })} />
                  </View>
                </View>
                </>)}

                <View style={{ marginTop: 12 }}>
                  <Label>장소</Label>
                  <Field placeholder={nd.kind === MKIND.TENNIS ? '예: 올림픽공원 테니스장' : '예: 역 앞 고깃집'} value={nd.place} onChangeText={(t) => setNd({ ...nd, place: t })} />
                </View>

                {nd.kind !== MKIND.TENNIS && (
                  <View style={{ marginTop: 12 }}>
                    <Label hint="선택 · 모임 뒤 [정산 만들기]에 제안 금액으로 들어갑니다">1인 예상 금액</Label>
                    <Field keyboardType="number-pad" placeholder="예: 30000" suffix="원" value={nd.costPerHead}
                      onChangeText={(t) => setNd({ ...nd, costPerHead: t.replace(/[^0-9]/g, '') })} />
                  </View>
                )}

                {/* 정원 — 비우면 무제한. 차면 그다음부터 대기 순번(meetingKind.js) */}
                <View style={{ marginTop: 12 }}>
                  <Label hint="비우면 무제한 · 차면 대기 순번 → 취소가 나면 자동으로 올라갑니다">정원</Label>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <Field keyboardType="number-pad" placeholder="무제한" suffix="명" value={nd.capacity}
                        onChangeText={(t) => setNd({ ...nd, capacity: t.replace(/[^0-9]/g, '') })} />
                    </View>
                    {nd.kind === MKIND.TENNIS && suggestCapacity(nd.courts) && String(suggestCapacity(nd.courts)) !== nd.capacity && (
                      <Chip tone="outline" onPress={() => setNd({ ...nd, capacity: String(suggestCapacity(nd.courts)) })}>
                        {`면수×4 = ${suggestCapacity(nd.courts)}명`}
                      </Chip>
                    )}
                  </View>
                </View>

                {nd.kind !== MKIND.TENNIS && (
                  <View style={{ marginTop: 12 }}>
                    <Label hint="선택">메모</Label>
                    <Field placeholder="예: 2차 있음 · 주차 가능" value={nd.memo} onChangeText={(t) => setNd({ ...nd, memo: t })} />
                  </View>
                )}

                {/* 참석 투표 마감 — 모임 며칠 전까지 답을 받을지. 비우면 클럽 설정(더보기 › 클럽 설정)을 따른다.
                   홈·일정 카드에 'D-2 · 10/3(금) 12:00까지'로 보이고, 자동 요청 알림에도 적힌다. */}
                <View style={{ marginTop: 12 }}>
                  <Label hint="모임 며칠 전까지 참석·불참을 받을지">참석 투표 마감</Label>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>
                    <Chip tone={nd.rsvpDeadlineDays == null ? 'green' : 'outline'} onPress={() => setNd({ ...nd, rsvpDeadlineDays: null })}>
                      {askCfg.deadline ? `클럽 기본 (${askCfg.deadline.daysBefore}일 전)` : '클럽 기본 (마감 없음)'}
                    </Chip>
                    {MEETING_DEADLINE_DAYS.map((d) => (
                      <Chip key={d} tone={nd.rsvpDeadlineDays === d ? 'green' : 'outline'}
                        onPress={() => setNd({ ...nd, rsvpDeadlineDays: d })}>{d}일 전</Chip>
                    ))}
                  </View>
                  {(() => {
                    const dl = nd.date ? deadlineFor({ date: nd.date, rsvpDeadlineDays: nd.rsvpDeadlineDays }, askCfg) : null;
                    return (
                      <Text style={{ fontSize: 11.5, color: C.faint, marginTop: 5, lineHeight: 17 }}>
                        {dl
                          ? `${shortWhen(dl.ymd, dl.time)}까지 받습니다.${nd.repeat !== 'none' && !editing ? ' 반복 일정은 모임마다 같은 일수로 계산합니다.' : ''} 나중에 「모임 수정」에서 바꿀 수 있습니다.`
                          : nd.date ? '마감 없이 받습니다.' : '날짜를 고르면 마감 날짜가 보입니다.'}
                      </Text>
                    );
                  })()}
                </View>

                {!editing && (
                <View style={{ marginTop: 14, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 12 }}>
                  <Label hint="정기 모임이면 기한까지 한 번에 등록">반복</Label>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {REPEAT_TYPES.map((r) => (
                      <Chip key={r.key} tone={nd.repeat === r.key ? 'green' : 'outline'}
                        onPress={() => setNd({ ...nd, repeat: r.key })}>{r.name}</Chip>
                    ))}
                  </View>

                  {nd.repeat !== 'none' && (
                    <View style={{ marginTop: 10 }}>
                      <Label hint="이 날짜까지 반복 생성">반복 종료일(기한)</Label>
                      <DateField value={nd.until} onChange={(v) => setNd({ ...nd, until: v })} minDate={nd.date || today()} />
                      {preview.length > 0 && (
                        <View style={{ backgroundColor: '#ecfccb', borderRadius: 10, padding: 10, marginTop: 8 }}>
                          <Text style={{ fontSize: 12, fontWeight: '800', color: C.ink }}>
                            {dowName(nd.date)}요일 {nd.time} · 총 {preview.length}회 생성
                          </Text>
                          <Text style={{ fontSize: 11, color: C.green2, marginTop: 4 }}>
                            {preview.slice(0, 4).join(' · ')}{preview.length > 4 ? ` … ${preview[preview.length - 1]}` : ''}
                          </Text>
                        </View>
                      )}
                    </View>
                  )}
                </View>
                )}

                {editing ? (
                  <View style={{ marginTop: S.lg, gap: 8 }}>
                    <AppButton full onPress={saveEditOne}>이 모임만 수정</AppButton>
                    <AppButton full variant="tonal" onPress={saveEditForward}>
                      {editing.date} 이후 일정 전부 수정
                    </AppButton>
                    <Text style={{ fontSize: 11, color: C.faint, marginTop: 4, lineHeight: 16 }}>
                      "이후 일정 전부"는 같은 코트장의 {editing.date} 이후 모임에만 적용됩니다.
                      지난 일정과 이미 기록된 참석·대진은 건드리지 않습니다.
                    </Text>
                    <AppButton full variant="text"
                      onPress={() => { setOpen(false); setEditing(null); setNd(blank()); }}>취소</AppButton>
                  </View>
                ) : (
                  <View style={{ marginTop: S.lg }}>
                    <AppButton full disabled={!nd.date} onPress={submit}>
                      {nd.repeat === 'none' ? '모임 등록' : `정기 모임 등록${preview.length ? ` (${preview.length}회)` : ''}`}
                    </AppButton>
                  </View>
                )}
              </>)}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* 새 모임 — 목록 맨 아래가 아니라 항상 손 닿는 자리에 */}
      {isAdmin && (
        <Fab icon="＋" label="새 모임" onPress={pickNew} />
      )}

      {sheet.node}
      <SettleSheet clubId={clubId} draft={settle} onClose={() => setSettle(null)} flash={flash} />

      {/* [＋ 새 모임] — 모임 / 클럽 대회 고르기 */}
      <Modal visible={chooser} transparent animationType="fade" onRequestClose={() => setChooser(false)}>
        <Pressable onPress={() => setChooser(false)}
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'center', padding: 20 }}>
          <Pressable onPress={(e) => e.stopPropagation?.()}
            style={{ backgroundColor: C.surface, borderRadius: R.lg, padding: 18 }}>
            <Text style={[F.h3, { marginBottom: 4 }]}>무엇을 등록할까요?</Text>
            <Text style={{ fontSize: 12, color: C.faint, marginBottom: 14 }}>
              협회·오픈 같은 큰 대회는 [대회 찾기]에서 앱 관리자가 등록합니다
            </Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {[
                ['meeting', '📅', '모임', '정기 · 번개 모임\n참석 투표 → 대진'],
                ['tournament', '🏆', '클럽 대회', '조별리그 · KDK\n청백전 · 팀 리그'],
              ].map(([k, icon, title, desc]) => (
                <Pressable key={k} onPress={() => choose(k)} accessibilityRole="button" accessibilityLabel={title}
                  style={({ pressed }) => ({
                    flex: 1, alignItems: 'center', paddingVertical: 20, paddingHorizontal: 8,
                    borderRadius: R.md, borderWidth: 1.5,
                    borderColor: pressed ? C.green : C.border,
                    backgroundColor: pressed ? C.greenSoft : C.fill,
                  })}>
                  <Text style={{ fontSize: 30 }}>{icon}</Text>
                  <Text style={{ fontSize: 16, fontWeight: '800', color: C.text, marginTop: 8 }}>{title}</Text>
                  <Text style={{ fontSize: 11.5, color: C.sub, marginTop: 4, textAlign: 'center', lineHeight: 16 }}>{desc}</Text>
                </Pressable>
              ))}
            </View>
            <Pressable onPress={() => setChooser(false)} style={{ alignSelf: 'center', marginTop: 14, padding: 6 }}>
              <Text style={{ fontSize: 13, color: C.sub }}>취소</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {toast && (
        <View style={{
          position: 'absolute', bottom: 96, alignSelf: 'center', backgroundColor: C.ink,
          paddingHorizontal: 16, paddingVertical: 11, borderRadius: R.md, maxWidth: 340,
        }}>
          <Text style={{ color: '#fff', fontSize: 12.5, fontWeight: '600', textAlign: 'center' }}>{toast}</Text>
        </View>
      )}
    </View>
  );
}

/* 외부 참가자(게스트) — 모집 대상이 「외부 포함」인 모임에서 운영진이 이름으로 추가·삭제한다(2027-01-02).
   게스트 모집 글로 확정된 사람(uid 있음)과 같은 guests 칸을 쓴다 — 대진·정원·인원 수에 그대로 들어간다. */
function OutsideGuests({ mt, onSave }) {
  const [name, setName] = useState('');
  const [gender, setGender] = useState('M');
  const list = mt.guests || [];
  const add = () => {
    const n = name.trim().slice(0, 20);
    if (!n) return;
    if (list.some((g) => String(g.name || '').trim() === n)) { onSave(list, `이미 「${n}」 외부 참가자가 있습니다`); return; }
    onSave([...list, { name: n, gender, ext: true, id: `x_${Date.now().toString(36)}` }], `${n} 외부 참가자를 추가했습니다`);
    setName('');
  };
  const remove = (g) => onSave(list.filter((x) => x !== g), `${g.name || '게스트'} 을(를) 명단에서 뺐습니다`);
  return (
    <View style={{ marginTop: 10, padding: 12, borderRadius: 14, backgroundColor: '#f0fdf4', borderWidth: 1, borderColor: '#bbf7d0' }}>
      <Text style={{ fontSize: 13, fontWeight: '800', color: C.text, marginBottom: 6 }}>외부 참가자</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
        {list.length === 0 && <Text style={{ fontSize: 11.5, color: C.faint }}>아직 없습니다</Text>}
        {list.map((g, i) => (
          <Chip key={g.id || g.uid || `${g.name}-${i}`} tone="outline" onPress={g.uid ? undefined : () => remove(g)}>
            {`${g.name || '게스트'}${g.gender === 'F' ? '(여)' : ''}${g.uid ? ' · 모집글' : ' ✕'}`}
          </Chip>
        ))}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <View style={{ flex: 1 }}>
          <Field placeholder="이름" value={name} onChangeText={setName} />
        </View>
        <Chip tone={gender === 'M' ? 'green' : 'outline'} onPress={() => setGender('M')}>남</Chip>
        <Chip tone={gender === 'F' ? 'green' : 'outline'} onPress={() => setGender('F')}>여</Chip>
        <Btn small disabled={!name.trim()} onPress={add}>추가</Btn>
      </View>
    </View>
  );
}
