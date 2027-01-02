/* 대진 — 코트장·모임 선택 → 편성 → 그리드로 한눈에 보기
   ⚠️ 이전 버전은 "가장 가까운 모임 1건"만 다뤄서 여러 일정 중 첫 경기만 보였음.
      이제 코트장(드롭다운) + 날짜(가로 스크롤)로 원하는 모임을 골라 편성/조회한다. */
import React, { useMemo, useState, useEffect, useRef } from 'react';
import { View, Text, ScrollView, Pressable, Alert, Modal, Share } from 'react-native';
import { meetingLiveUrl } from '../../src/lib/meetingLive';
import { firebaseConfig } from '../../firebaseConfig';
import { useLocalSearchParams, useRouter } from 'expo-router';
import DraggableFlatList from 'react-native-draggable-flatlist';
import { useApp } from '../_layout';
import { useBottomPad } from '../../src/hooks/useBottomPad';
import { useClub } from '../../src/hooks/useClub';
import { useVenueScope } from '../../src/hooks/useVenueScope';
import { useBackHandler } from '../../src/hooks/useBackHandler';
import { tennisOnly } from '../../src/lib/meetingKind';
import { ScreenHeader } from '../../src/components/ScreenHeader';
import {
  generateMatchesV5, collectPastPairs, diagnoseRoster, describeShortage, roundTypeChoices, REST_SCORE_LABEL, REST_SCORE_HELP, guestNeed,
} from '../../src/lib/matchmaking';
import {
  generateKdk, splitKdkGroups, kdkStandingsByGroup, kdkQuality,
} from '../../src/lib/kdk';
import { DEFAULT_MATCH_CONFIG, roundTimes, dowName } from '../../src/lib/schedule';
import { effectiveNtrp } from '../../src/lib/ntrp';
import { attendanceStats } from '../../src/components/AttendanceScreen';
import {
  RSVP, DRAW_MODE, DRAW_MODES, PLAY_MODE, PLAY_MODES,
} from '../../src/lib/constants';
import {
  setRules, setRestScore, saveMatches, updateMeeting, subGear,
  reportScore, confirmScore, rejectScore, adminSetScore, clearScore, saveLineup,
} from '../../src/lib/firestore';
import {
  SCORE_STATE, scoreStateOf, reportOf, finalOf, sideOf, otherSide,
  canReport, canConfirm, hasConfirmer, validScore, makeReport, makeFinal,
  awaitingMyConfirm, progressOf, staleScoreIds, isAdminOverride, lineupOf, sameLineup,
  myRoundSlots, pickMyRound,
} from '../../src/lib/scoreReport';
import { AD_SLOTS } from '../../src/lib/ads';
import { AdBanner } from '../../src/components/AdBanner';
import { Icon } from '../../src/components/Icon';
import { courtLabel } from '../../src/lib/courtNames';
import { VenuePicker } from '../../src/components/VenuePicker';
import { splitByTie, groupByDate, groupByVenue } from '../../src/lib/scheduleView';
import { MatchGrid, AttendanceGrid } from '../../src/components/MatchGrid';
import { Segmented, useOptionSheet } from '../../src/components/native';
import {
  blankDraw, labelOf, toggleInSlot, busyInRound, playCounts, reviewDraw, slotSize,
  sameDraw, draftChanges,
} from '../../src/lib/manualDraw';
import {
  attendingIds, diffDraw, removeGhosts, dropAffected, describeDiff, optionsFor,
} from '../../src/lib/drawSync';
import {
  Card, SectionTitle, Chip, Btn, Field, Avatar, CheckRow, HeroCard, HeroPill,
} from '../../src/components/ui';
import { C, S, R, F } from '../../src/lib/theme';
import { todayYmd } from '../../src/lib/today';

const today = () => todayYmd();

/* 표 아래 색 설명.
   색을 입혀 놓고 무슨 뜻인지 안 적으면 "왜 이 사람만 빨갛지"가 된다. */
function MatchLegend() {
  const dot = (color, label) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: color }} />
      <Text style={{ fontSize: 9, color: C.faint }}>{label}</Text>
    </View>
  );
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 8, alignItems: 'center' }}>
      {dot(C.male, '남')}
      {dot(C.female, '여')}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
        <View style={{ width: 12, height: 8, borderRadius: 3, backgroundColor: C.green }} />
        <Text style={{ fontSize: 9, color: C.faint }}>내 이름</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
        <View style={{
          width: 12, height: 8, borderRadius: 3,
          backgroundColor: C.greenSoft, borderWidth: 1, borderColor: C.green,
        }} />
        <Text style={{ fontSize: 9, color: C.faint }}>내 경기</Text>
      </View>
    </View>
  );
}

export default function Match() {
  const { clubId, me, viewMode } = useApp();
  const bottomPad = useBottomPad();
  const params = useLocalSearchParams();
  const router = useRouter();
  const {
    club, members, meetings, venues, rules, pairs, matchConfig,
    isAdmin, scopeVenues, nameOf, genderOf, meVal,
  } = useClub(clubId, me, { viewMode });
  const { venueId, setVenueId } = useVenueScope(scopeVenues);
  const cfg = { ...DEFAULT_MATCH_CONFIG, ...(matchConfig || {}) };

  const [meetingId, setMeetingId] = useState(null);
  const [view, setView] = useState('grid');       // grid | list
  const [showTools, setShowTools] = useState(false);
  const [manualOn, setManualOn] = useState(false);   // 수기 편집 패널
  /* 수기 편집 중인 표. null 이면 편집 중이 아니다.
     ⚠️ 편집은 여기서만 일어난다. 저장하기를 눌러야 saveMatches 로 간다. */
  const [draft, setDraft] = useState(null);
  const sheet = useOptionSheet();
  const [editing, setEditing] = useState(null);
  const [sc, setSc] = useState({ a: '', b: '' });
  const [toast, setToast] = useState(null);
  const [ads, setAds] = useState([]);
  const flash = (m) => { setToast(m); setTimeout(() => setToast(null), 2400); };

  useEffect(() => subGear(setAds), []);

  /* 내가 볼 수 있는 코트장 범위 안의 모임만 */
  const scopeIds = useMemo(() => scopeVenues.map((v) => v.id), [scopeVenues]);
  const candidates = useMemo(() => {
    /* 대진은 테니스 모임만 — 회식·일반 모임은 빼고(meetingKind.js) */
    const list = tennisOnly(meetings).filter((m) => !m.canceled && m.date >= today());
    const inScope = list.filter((m) => (!m.venueId ? true : scopeIds.includes(m.venueId)));
    return (venueId ? inScope.filter((m) => m.venueId === venueId) : inScope)
      .sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  }, [meetings, scopeIds, venueId]);

  /* 홈에서 특정 모임을 눌러 들어온 경우 그 모임을 연다.
     한 번 쓰고 파라미터를 비운다 — 남겨 두면 나중에 탭으로 다시 들어왔을 때
     예전에 보던 모임이 계속 열린다. */
  useEffect(() => {
    if (!params?.meetingId) return;
    setMeetingId(String(params.meetingId));
    router.setParams({ meetingId: '' });
  }, [params?.meetingId]);

  /* 코트장을 바꾸면 골라 둔 모임은 버린다 — 다른 코트의 모임이 남아 있으면
     "수도공고로 바꿨는데 염곡 대진이 보인다"가 된다.
     첫 렌더에서는 건너뛴다. 홈에서 모임을 콕 집어 들어온 경우
     그 모임을 방금 세팅했는데 여기서 지워 버리면 안 되기 때문. */
  const prevVenue = useRef(venueId);
  useEffect(() => {
    if (prevVenue.current === venueId) return;
    prevVenue.current = venueId;
    setMeetingId(null);
  }, [venueId]);

  /* 선택된 모임 (없으면 가장 가까운 것) */
  /* 내 코트 먼저, 다른 코트장은 아래에 접어 둔다(일정 탭과 같은 규칙).
     코트장을 하나 골랐거나 코트장이 하나뿐이면 나누지 않는다. */
  const splitOn = !venueId && venues.length > 1 && !!meVal;
  const { mine: myCands, other: otherCands } = useMemo(
    () => (splitOn ? splitByTie(candidates, meVal, venues.length) : { mine: candidates, other: [] }),
    [splitOn, candidates, meVal, venues.length],
  );
  const [otherOpen, setOtherOpen] = useState(false);
  const otherVenues = useMemo(() => groupByVenue(otherCands, venues), [otherCands, venues]);

  /* 일정 카드의 [대진] 으로 콕 집어 들어온 모임은 위 코트장 선택과 달라도 연다 —
     "대진 짜기를 눌렀는데 다른 모임이 열렸다"가 되면 안 된다(내 범위 안의 모임만). */
  const meeting = useMemo(
    () => candidates.find((m) => m.id === meetingId)
      || meetings.find((m) => m.id === meetingId && !m.canceled && m.date >= today()
        && (!m.venueId || scopeIds.includes(m.venueId)))
      || myCands[0] || candidates[0] || null,
    [candidates, myCands, meetings, scopeIds, meetingId],
  );

  /* 다른 코트장 모임을 보고 있으면 날짜 줄도 그 코트장 것으로 바꾸고 목록을 펼쳐 둔다 */
  const viewingOther = splitOn && !!meeting && otherCands.some((m) => m.id === meeting.id);
  const otherShowing = otherOpen || viewingOther;
  const stripList = viewingOther ? otherCands.filter((m) => m.venueId === meeting.venueId) : myCands;
  const stripLabel = viewingOther
    ? `${venues.find((v) => v.id === meeting.venueId)?.name || '다른 코트장'} · 다른 코트장`
    : splitOn ? '내 코트' : '';

  const attendees = useMemo(() => {
    if (!meeting) return [];
    return [
      ...members.filter((m) => meeting.rsvp?.[m.id] === RSVP.YES)
        .map((m) => ({ ...m, ntrp: effectiveNtrp(m).value ?? undefined })),
      ...(meeting.guests || []).map((g) => ({
        id: 'g:' + (g.uid || g.name), name: g.name, gender: g.gender, grade: g.grade, ntrp: g.ntrp,
      })),
    ];
  }, [meeting, members]);

  /**
   * 대진을 저장한다 — 이 화면의 모든 대진 저장은 여기를 거친다.
   *
   * ⚠️ 사람이 바뀌었거나 없어진 경기의 점수를 같이 지운다. 수기 표의
   *    id 는 `mn-1-1` 처럼 고정이라, 빈 표를 다시 만들거나 한 칸의
   *    사람을 바꾸면 **예전 경기의 확정 점수가 새 경기에 그대로 붙는다**.
   *    김·이 조가 넣은 6:3 이 박·최 조의 기록이 되는 식이다.
   * ⚠️ 여기에 두는 이유 — 저장하는 곳이 일곱 군데다. 곳곳에서 따로
   *    챙기게 하면 반드시 한 곳은 빠진다.
   *
   * 선언 위치도 일부러 위쪽이다. 이 파일은 "선언 전에 읽어서 대진 탭이
   * 열리자마자 꺼지는" 사고를 한 번 겪었다.
   */
  const commitMatches = (next) => {
    if (!meeting) return Promise.resolve();
    return saveMatches(clubId, meeting.id, next, {
      staleIds: staleScoreIds(meeting.matches, next, meeting),
    });
  };

  const venueOf = (m) => venues.find((v) => v.id === m?.venueId);
  const times = useMemo(() => {
    if (!meeting) return [];
    const v = venueOf(meeting);
    return roundTimes(
      v || { startTime: meeting.time, roundMinutes: club?.settings?.roundMinutes || 40 },
      meeting.rounds,
    );
  }, [meeting, venues, club]);

  /* ---------------- 편성 ---------------- */
  /* 모임에 저장된 값이 있으면 그걸 쓰고, 없으면 일반 편성 */
  const drawMode = meeting?.drawMode || DRAW_MODE.AUTO;
  const isKdk = drawMode === DRAW_MODE.KDK;
  const setDrawMode = (key) => meeting && updateMeeting(clubId, meeting.id, { drawMode: key });

  /* 경기 방식은 대진을 짤 때 정한다 (모임 등록 때가 아니라).
     복식 / 단식 / 혼합 — 혼합이면 타임마다 따로 지정한다. */
  const playMode = meeting?.playMode || PLAY_MODE.DOUBLES;
  const isSingles = playMode === PLAY_MODE.SINGLES;
  const isMixedPlay = playMode === PLAY_MODE.MIXED;
  const setPlayMode = (key) => meeting && updateMeeting(clubId, meeting.id, { playMode: key });

  /** 타임별 단식 여부 — 혼합일 때만 쓴다 */
  const singlesAt = (r) => !!(meeting?.singlesRounds || {})[r];
  const toggleSinglesAt = (r) => {
    const next = { ...(meeting.singlesRounds || {}) };
    if (next[r]) delete next[r]; else next[r] = true;
    updateMeeting(clubId, meeting.id, { singlesRounds: next });
  };

  /** 이 타임이 단식으로 돌아가는가 */
  const roundIsSingles = (r) => (isSingles ? true : isMixedPlay ? singlesAt(r) : false);

  /* KDK 로 돌리면 몇 개 조가 되는지 미리 계산해 보여준다 */
  const kdkGroups = useMemo(
    () => (attendees.length >= 4 ? splitKdkGroups(attendees.length) : []),
    [attendees.length],
  );

  /* 타임 유형 — 단식으로 지정된 타임은 SINGLES, 나머지는 클럽 기본/개별 설정 */
  const roundTypeOf = (r) =>
    (roundIsSingles(r) ? 'SINGLES' : (meeting?.roundPlan?.[r]) || cfg.defaultRoundType);
  const setRoundType = (r, key) => {
    const plan = { ...(meeting.roundPlan || {}) };
    if (key === cfg.defaultRoundType) delete plan[r]; else plan[r] = key;
    updateMeeting(clubId, meeting.id, { roundPlan: plan });
  };

  const runGenerate = (allowMixed) => {
    const past = collectPastPairs(meetings, meeting.id);
    const present = new Set(attendees.map((p) => p.id));
    const bothHere = (list) => (list || []).filter(([a, b]) => present.has(a) && present.has(b));
    const report = {};
    const matches = generateMatchesV5(
      attendees, meeting.courts, meeting.rounds, rules, past, meeting.restScores || {},
      {
        couples: bothHere(pairs?.couples),
        fixedPairs: bothHere(pairs?.fixedPairs),
        allowMixed,
        skillBalance: meeting.skillBalance ?? cfg.skillBalance,
        defaultRoundType: isSingles ? 'SINGLES' : cfg.defaultRoundType,
        // 타임마다 실제로 쓸 유형을 계산해 넘긴다 (혼합이면 단식 타임만 SINGLES)
        roundPlan: Object.fromEntries(
          Array.from({ length: meeting.rounds || 0 }, (_, i) => i + 1)
            .map((r) => [r, roundTypeOf(r)]),
        ),
        excluded: meeting.excluded || {},
        attendance: attRates,
        report,
      },
    );
    if (!matches.length) return flash('편성 가능한 구성이 없습니다');
    commitMatches(matches);

    const mixedN = matches.filter((m) => m.type === '잡복').length;
    const xSingles = matches.filter((m) => m.type === '혼성단식').length;
    const parts = [`${matches.length}경기 생성`];
    if (mixedN) parts.push(`잡복 ${mixedN}경기`);
    if (xSingles) parts.push(`혼성단식 ${xSingles}경기`);
    if (report.relaxed?.length) parts.push(`${report.relaxed.map((x) => x.round).join('·')}타임 제약 완화`);
    if (report.skippedRounds?.length) parts.push(`${report.skippedRounds.join('·')}타임 편성 불가`);
    flash(parts.join(' · '));
  };

  /* KDK — 개인전. 잡복/커플 같은 클럽 규칙 대신 파트너 로테이션이 규칙이다 */
  const runKdk = () => {
    const matches = generateKdk(attendees, meeting.courts);
    if (!matches.length) return flash('KDK 는 최소 4명이 필요합니다');
    commitMatches(matches);
    const q = kdkQuality(attendees, matches);
    const groups = [...new Set(matches.map((m) => m.group))].length;
    flash(`KDK ${groups}개 조 · ${matches.length}경기 · 1인 ${q.minGames}경기`
      + (q.repeatedPartners ? ` · 파트너 중복 ${q.repeatedPartners}` : ' · 파트너 중복 없음'));
  };

  /* ---------- 수기 대진 ----------
     자동 편성이 아무리 좋아도 현장에는 규칙으로 못 적는 사정이 있다
     ("저 형 무릎이 안 좋아 1타임만", "3코트는 어두우니 고수끼리").
     지금까지는 다시 돌리는 수밖에 없었고, 그러면 마음에 들던 칸까지
     같이 바뀌었다. 빈 표를 만들고 칸을 눌러 채우는 길을 연다. */
  const makeBlank = () => {
    if (!meeting) return flash('모임을 먼저 선택하세요');
    const make = () => {
      const blank = blankDraw({
        courts: meeting.courts || 1,
        rounds: meeting.rounds || 4,
        singles: isSingles,
      });
      /* ⚠️ 저장하지 않는다. 빈 표도 편집의 시작일 뿐이라 초안에만 넣는다.
            바로 저장해 버리면 "빈 표를 눌러 봤다가 그만두면 기존 대진이
            날아가 있는" 일이 생긴다. 저장하기를 눌러야 반영된다. */
      setDraft(blank);
      setManualOn(true);
      flash(`빈 표 ${blank.length}칸을 만들었습니다. 칸을 눌러 채운 뒤 저장하세요`);
    };
    if (matches.length) {
      return Alert.alert('빈 대진표 만들기',
        '지금 대진과 기록된 스코어가 모두 지워집니다.\n'
        + '(저장하기를 눌러야 실제로 반영됩니다)\n\n계속할까요?',
        [{ text: '취소', style: 'cancel' }, { text: '만들기', style: 'destructive', onPress: make }]);
    }
    return make();
  };

  /** 칸을 눌러 그 자리에 설 사람을 고른다.
      ⚠️ 고른 결과는 초안(draft)에만 들어간다. 저장하기를 눌러야 반영된다. */
  const fillSlot = (m, side) => {
    const rows = draft || [];
    const busy = busyInRound(rows, m.round, m.id);
    const counts = playCounts(attendees, rows);
    const cur = (side === 'B' ? m.teamB : m.teamA) || [];
    sheet.open({
      title: `${m.round}타임 ${courtLabel(venueOf(meeting), m.court)}코트 · ${side === 'B' ? '뒷팀' : '앞팀'}`,
      options: [
        ...attendees
          .filter((p) => !busy.has(p.id) || cur.includes(p.id))
          .map((p) => ({
            key: p.id,
            label: `${cur.includes(p.id) ? '✓ ' : ''}${p.name}`
              + ` (${p.gender === 'F' ? '여' : '남'} · ${counts[p.id] || 0}경기)`,
          })),
        { key: '__clear', label: '이 칸 비우기', destructive: true },
      ],
      onSelect: (o) => {
        setDraft((prev) => (prev || []).map((x) => {
          if (x.id !== m.id) return x;
          const patched = o.key === '__clear'
            ? { ...x, [side === 'B' ? 'teamB' : 'teamA']: [] }
            : toggleInSlot(x, side, o.key);
          return { ...patched, type: labelOf(patched, genderOf) || patched.type || '' };
        }));
      },
    });
  };

  /* 출석률 — 낮은 사람을 먼저 넣는다.
     자주 빠지던 사람이 모처럼 나왔을 때 더 뛰게 해야 다시 나온다.
     기록이 없으면 넘기지 않는다(엔진이 중간값으로 본다). */
  const attRates = useMemo(() => {
    const { stat } = attendanceStats(members, tennisOnly(meetings));
    const out = {};
    Object.entries(stat).forEach(([id, s]) => {
      if (s.rate !== null && s.rate !== undefined) out[id] = s.rate;
    });
    return out;
  }, [members, meetings]);

  /* ---------- 타임별 미배정 ----------
     늦게 오는 사람, 먼저 가는 사람, "오늘은 두 타임만". 이걸 못 넣으면
     총무가 대진을 짜 놓고 그 사람 자리만 손으로 고치게 되고, 그러면
     게임 수 균등 계산이 어긋난다. */
  const excluded = meeting?.excluded || {};
  const offRounds = (id) => excluded[id] || [];
  const isOff = (id, r) => offRounds(id).includes(r);

  const toggleOff = (id, r) => {
    if (!meeting) return;
    const cur = offRounds(id);
    const next = cur.includes(r) ? cur.filter((x) => x !== r) : [...cur, r].sort((a, b) => a - b);
    const map = { ...excluded };
    if (next.length) map[id] = next; else delete map[id];
    updateMeeting(clubId, meeting.id, { excluded: map });
  };

  /** 자주 쓰는 두 가지 — 지각·조퇴 */
  const setOffPreset = (id, kind) => {
    if (!meeting) return;
    const n = meeting.rounds || 0;
    const map = { ...excluded };
    if (kind === 'late') map[id] = [1];
    else if (kind === 'early') map[id] = [n];
    else delete map[id];
    if (map[id] && !map[id].length) delete map[id];
    updateMeeting(clubId, meeting.id, { excluded: map });
  };

  /* 저장된 대진.
     여기서 선언한다 — 아래 drawDiff 가 이 값을 읽는데, 예전에는 화면
     그리는 자리(훨씬 아래)에서 선언돼 있었다. const 는 선언 전에 읽으면
     예외를 던지므로 대진 탭이 열리자마자 앱이 죽었다. */
  const matches = meeting?.matches || [];

  /* ---------- 수기 편집: 저장해야 반영된다 ----------

     예전에는 칸을 고치는 즉시 저장됐다. 잘못 누르면 그대로 반영되고,
     되돌리려면 원래 누구였는지 기억해 내서 다시 넣는 수밖에 없었다.
     현장에서 대진을 짤 때는 여러 칸을 이리저리 옮겨 보다가 마음에 드는
     모양이 나오는데, 그 중간 과정이 전부 회원들 화면에 생중계됐다.

     이제 편집은 초안에서 하고 [저장하기]를 눌러야 반영된다.

     ⚠️ "저장 안 한 게 있다"를 플래그로 들고 다니지 않는다. 초안과 저장된
        표를 그때그때 비교한다 — 고쳤다가 도로 되돌린 경우까지 맞는다. */
  const dirty = !!draft && !sameDraw(draft, matches);
  const changedCount = draft ? draftChanges(draft, matches) : 0;

  const openManual = () => {
    setDraft(matches.map((m) => ({ ...m })));
    setManualOn(true);
  };

  const saveDraft = () => {
    if (!meeting || !draft) return;
    commitMatches(draft);
    /* 초안을 그대로 둔다 — 비우면 패널이 잠깐 빈 표로 깜빡인다.
       저장 직후에는 draft === matches 라 dirty 가 스스로 꺼진다. */
    flash(changedCount ? `${changedCount}칸을 저장했습니다` : '저장했습니다');
  };

  /** 초안을 버리고 저장된 대진으로 되돌린다 */
  const revertDraft = () => setDraft(matches.map((m) => ({ ...m })));

  /**
   * 저장 안 한 편집이 있으면 먼저 물어본다.
   * 나가기·모임 바꾸기·코트장 바꾸기처럼 초안이 사라지는 길목마다 두른다.
   *
   * ⚠️ 경고 없이 보내면 사용자는 자기가 고친 것이 저장된 줄 안다.
   *    대진은 코트에서 그대로 쓰이므로, 그 착각은 현장에서 드러난다.
   */
  const guardDraft = (go) => {
    if (!dirty) return go();
    return Alert.alert(
      '저장하지 않은 대진이 있습니다',
      `${changedCount}칸을 고쳤습니다.\n`
      + '지금 나가면 고친 내용은 사라지고 기존 대진이 그대로 유지됩니다.',
      [
        { text: '계속 편집', style: 'cancel' },
        {
          text: '저장하고 나가기',
          onPress: () => { commitMatches(draft); setDraft(null); setManualOn(false); go(); },
        },
        {
          text: '저장 안 함',
          style: 'destructive',
          onPress: () => { setDraft(null); setManualOn(false); go(); },
        },
      ],
    );
  };

  /* 모임이나 코트장이 바뀌면 초안은 의미가 없다(다른 모임의 표가 된다).
     바뀐 뒤에 지우는 게 아니라, 바뀌기 전에 guardDraft 로 물어본다.
     여기 있는 것은 그래도 새어 나간 경우를 위한 마지막 빗장이다. */
  useEffect(() => {
    setDraft(null);
    setManualOn(false);
  }, [meeting?.id]);

  /* ---------- 대진 ↔ 참석 어긋남 ----------
     대진을 짜고 나서 사람이 빠지는 일은 늘 있다. 그런데 대진표는 짤 때의
     명단 그대로라, 코트에 가서야 한 자리가 빈 것을 안다. 반대로 나중에
     참석으로 바꾼 사람은 어느 코트에도 없다. */
  const drawDiff = useMemo(
    () => (meeting && matches.length
      ? diffDraw(matches, attendingIds(meeting, members))
      : null),
    [meeting, matches, members],
  );

  const fixDraw = () => {
    if (!drawDiff || drawDiff.inSync) return;
    const opts = optionsFor(drawDiff);
    sheet.open({
      title: '대진과 참석이 다릅니다',
      options: opts.map((o) => ({
        key: o.key, label: o.label, destructive: o.tone === 'danger',
      })),
      onSelect: (o) => {
        if (o.key === 'regen') return gen();
        if (o.key === 'vacate') {
          commitMatches(removeGhosts(matches, drawDiff.ghosts));
          return flash(`${drawDiff.ghosts.length}명의 자리를 비웠습니다`);
        }
        if (o.key === 'drop') {
          commitMatches(dropAffected(matches, drawDiff.affected));
          return flash(`${drawDiff.affected.length}경기를 삭제했습니다`);
        }
        commitMatches([]);
        return flash('대진표를 삭제했습니다');
      },
    });
  };

  const genNow = () => {
    if (isKdk && playMode !== PLAY_MODE.DOUBLES) {
      return Alert.alert('KDK 는 복식 개인전입니다',
        '지금 경기 방식이 복식이 아닙니다.\n'
        + '위 [경기 방식]을 복식으로 바꾸거나, 편성 방식을 일반 편성으로 선택하세요.');
    }
    if (isKdk) {
      if (attendees.length < 4) {
        return Alert.alert('인원이 부족합니다',
          `참석 ${attendees.length}명\nKDK 는 최소 4명부터 진행할 수 있습니다.`);
      }
      return Alert.alert('KDK 대진 생성',
        `참석 ${attendees.length}명 → ${kdkGroups.join('명 + ')}명 (${kdkGroups.length}개 조)\n\n`
        + '조마다 파트너를 바꿔가며 전원 같은 경기 수를 뜁니다.\n'
        + '순위는 개인 승수 → 득실차로 매겨집니다.',
        [{ text: '취소', style: 'cancel' }, { text: '생성', onPress: runKdk }]);
    }

    const d = diagnoseRoster(attendees, meeting.courts, roundTypeOf(1));
    if (!d.canPlayMixed) {
      return Alert.alert('대진표를 만들 수 없습니다',
        `참석 ${d.M + d.F}명 (남 ${d.M} · 여 ${d.F})\n복식 한 경기에는 4명이 필요합니다.\n\n`
        + `▸ 1면이라도 진행하려면 ${describeShortage(d.needForFirstCourt)}이 더 필요합니다.`);
    }
    if (!d.canPlayStrict) {
      return Alert.alert('잡복 없이는 편성할 수 없습니다',
        `참석 ${d.M + d.F}명 (남 ${d.M} · 여 ${d.F})\n\n`
        + `▸ 잡복 없이 하려면: ${describeShortage(d.needForFirstCourt)} 추가\n`
        + `▸ 잡복 허용 시: ${d.mixedCourts}면 진행 가능\n\n잡복을 허용하시겠습니까?`,
        [{ text: '아니오', style: 'cancel' }, { text: '예, 잡복 편성', onPress: () => runGenerate(true) }]);
    }
    if (d.strictCourts < meeting.courts && d.mixedCourts > d.strictCourts) {
      return Alert.alert('일부 코트만 사용됩니다',
        `참석 ${d.M + d.F}명 · 확보 ${meeting.courts}면\n\n`
        + `▸ 잡복 없이: ${d.strictCourts}면\n`
        + `▸ ${meeting.courts}면 모두 쓰려면: ${describeShortage(d.needForFullStrict)} 추가\n`
        + `▸ 잡복 허용 시: ${d.mixedCourts}면\n\n잡복을 허용하시겠습니까?`,
        [{ text: '아니오', onPress: () => runGenerate(false) }, { text: '예, 잡복 허용', onPress: () => runGenerate(true) }]);
    }
    runGenerate(!!(cfg.allowMixed || club?.settings?.allowMixedDefault));
  };

  /* 자동으로 다시 짜면 손으로 고치던 초안은 통째로 버려진다.
     묻지 않고 덮으면 "방금 20분 걸려 고친 게 사라졌다"가 된다.

     ⚠️ gen 안에서 gen 을 다시 부르지 않는다. 물어본 뒤 setDraft(null) 을
        해도 이 렌더의 dirty 는 여전히 true 라, 스스로를 다시 부르면
        같은 경고가 끝없이 뜬다. 그래서 실제 편성은 genNow 로 떼어 두고
        빗장만 여기에 둔다. */
  const gen = () => {
    if (!dirty) return genNow();
    /* 여기서는 guardDraft 의 「저장하고 나가기」를 쓰지 않는다 — 저장하자마자
       자동 편성이 그 위에 덮어쓰므로 저장한 보람이 없고, 사용자는 저장된
       줄 안다. 고를 수 있는 것은 사실상 둘뿐이라 그 둘만 보여 준다. */
    return Alert.alert(
      '저장하지 않은 대진이 있습니다',
      `손으로 고친 ${changedCount}칸이 아직 저장되지 않았습니다.\n`
      + '자동으로 다시 짜면 고친 내용은 모두 사라집니다.',
      [
        { text: '계속 편집', style: 'cancel' },
        {
          text: '버리고 새로 짜기',
          style: 'destructive',
          onPress: () => { setDraft(null); setManualOn(false); genNow(); },
        },
      ],
    );
  };

  /* 뒤로가기 우선순위: 스코어 입력 → 경기 방식 설정 → 홈으로.

     예전에는 홈에서 코트를 파라미터로 넘겼더니, 뒤로가기가 홈이 아니라
     "파라미터 없는 같은 화면"(=전체 코트 대진)으로 돌아갔다.
     이제 코트는 앱 상태에 있으므로 뒤로가기는 항상 홈으로 보낸다. */
  const goBack = () => {
    if (editing) { setEditing(null); return; }
    if (showTools) { setShowTools(false); return; }
    guardDraft(() => router.replace('/(tabs)'));
  };
  useBackHandler(() => {
    if (editing) { setEditing(null); return true; }
    if (showTools) { setShowTools(false); return true; }
    /* ⚠️ 저장 안 한 편집이 있으면 여기서 붙잡는다. true 를 돌려주어
          기본 뒤로가기를 막고, 물어본 뒤에 우리가 내보낸다. 이걸 빼면
          안드로이드 물리 버튼으로는 경고 없이 빠져나간다 — 화면 안
          뒤로가기만 막아 두면 반쪽짜리 빗장이다. */
    if (dirty) { guardDraft(() => router.replace('/(tabs)')); return true; }
    return false;   // 최상위에서는 탭 기본 동작
  });

  /* ---------------- 점수 ----------------

     예전에는 운영진만 넣을 수 있었다. 3면 6타임이면 18경기라, 총무
     혼자 코트를 돌며 받아 적는 일은 현실에서 안 된다. 결국 아무도
     안 넣고 기록이 비었다.

     이제 **뛴 사람이 직접 넣고, 상대 팀이 확인하면 확정**된다.
     누가 무엇을 할 수 있는지는 전부 scoreReport.js 가 판단한다 —
     화면이 스스로 권한을 따지기 시작하면 규칙이 두 군데로 갈린다. */

  /** 스코어 입력창을 연다.
      ⚠️ 이미 들어간 값이 있으면 채워 준다(확정본이든 대기 중이든).
         빈 칸으로 열면 "고치기"가 아니라 "처음부터 다시 넣기"가 되고,
         한 쪽만 고치려다 빈 칸을 남기면 저장이 막힌다. */
  const openScore = (m) => {
    if (!m || !canReport(m, meeting, me, isAdmin)) return;
    const cur = finalOf(meeting, m.id) || reportOf(meeting, m.id);
    setEditing(m.id);
    setSc(cur
      ? { a: String(cur.a ?? ''), b: String(cur.b ?? '') }
      : { a: '', b: '' });
  };

  /** 쓰기 실패를 사람 말로 바꾼다.
      ⚠️ 규칙이 막으면 "permission-denied" 만 온다. 그대로 띄우면 사용자는
         앱이 고장 난 줄 안다. 왜 막혔는지 짐작할 수 있게 적는다. */
  const scoreFail = (e) => {
    const code = String(e?.code || '');
    if (code.includes('permission-denied')) {
      return flash('저장되지 않았습니다 — 이 경기에 뛴 사람만 넣을 수 있고, 확정된 점수는 운영진만 고칩니다');
    }
    return flash('저장하지 못했습니다. 연결을 확인하고 다시 해 주세요');
  };

  /**
   * 점수를 넣는다.
   *
   * 입력은 **뛴 사람이** 한다 — 운영진이라도 자기가 뛴 경기는 똑같이
   * 넣고 상대의 확인을 받는다. "운영진은 혼자 정해도 된다"는 구멍을
   * 만들지 않기 위해서다. 운영진의 몫은 수정이다(확정된 경기 고치기,
   * 자기가 안 뛴 경기 정하기) — 그때만 바로 확정한다.
   */
  const saveSc = (mid) => {
    if (!validScore(sc.a, sc.b)) return flash('점수를 확인해 주세요 (빈 칸·동점 불가)');
    const m = matches.find((x) => x.id === mid);
    if (!m) return flash('경기를 찾지 못했습니다');

    if (isAdminOverride(m, meeting, me, isAdmin)) {
      const rep = makeReport({ a: sc.a, b: sc.b, uid: me, side: 'A' });
      adminSetScore(clubId, meeting.id, mid, makeFinal(rep, me, { admin: true }))
        .then(() => flash('운영진 수정으로 확정했습니다'))
        .catch(scoreFail);
    } else {
      const mySide = sideOf(m, me);
      if (!mySide) return flash('이 경기에 뛴 사람만 점수를 넣을 수 있습니다');
      const rep = makeReport({ a: sc.a, b: sc.b, uid: me, side: mySide });
      /* ⚠️ 상대 팀에 앱 쓰는 사람이 없으면 아무도 확인을 못 누른다.
            그 사실을 여기서 말해 주지 않으면 영영 대기로 남는다. */
      const need = otherSide(mySide);
      reportScore(clubId, meeting.id, mid, rep)
        .then(() => flash(hasConfirmer(m, need)
          ? '상대 팀에 확인 요청을 보냈습니다'
          : '상대 팀에 앱 사용자가 없어 운영진이 확정해야 합니다'))
        .catch(scoreFail);
    }
    setEditing(null); setSc({ a: '', b: '' });
  };

  /** 상대 팀이 "맞다" — 확정 */
  const doConfirm = (m) => {
    const rep = reportOf(meeting, m.id);
    if (!rep || !canConfirm(m, meeting, me, isAdmin)) return;
    confirmScore(clubId, meeting.id, m.id, makeFinal(rep, me))
      .then(() => flash(`${m.round}타임 ${courtLabel(venueOf(meeting), m.court)}코트 확정`))
      .catch(scoreFail);
  };

  /** 상대 팀이 "그 점수 아닌데" — 보고를 물린다 */
  const doReject = (m) => {
    Alert.alert('점수가 다른가요?',
      '넣은 점수를 지웁니다. 두 팀 중 누구든 다시 넣을 수 있습니다.',
      [{ text: '취소', style: 'cancel' },
        {
          text: '다시 넣기',
          style: 'destructive',
          onPress: () => {
            rejectScore(clubId, meeting.id, m.id, me)
              .then(() => flash('점수를 지웠습니다. 넣은 사람에게 알렸습니다'))
              .catch(scoreFail);
          },
        }]);
  };

  /** 운영진이 확정을 되돌린다 */
  const doClear = (m) => {
    Alert.alert('확정을 취소할까요?',
      '점수를 지우고 다시 넣을 수 있게 됩니다.',
      [{ text: '취소', style: 'cancel' },
        {
          text: '확정 취소',
          style: 'destructive',
          onPress: () => {
            clearScore(clubId, meeting.id, m.id)
              .then(() => flash('확정을 취소했습니다'))
              .catch(scoreFail);
            setEditing(null);
          },
        }]);
  };

  /** 확인을 묻는다 — 누가 얼마로 넣었는지 보여 주고 맞는지 고르게 한다.
      ⚠️ 숫자만 띄우고 "확인"을 누르게 하면 안 된다. 상대가 넣은 값을
         제대로 읽지도 않고 누르게 되고, 그러면 두 팀이 합의했다는
         말이 거짓이 된다. 이름과 점수를 같이 보여 준다. */
  const askConfirm = (m) => {
    const rep = reportOf(meeting, m.id);
    if (!rep) return;
    const teamA = (m.teamA || []).map(nameOf).join('·');
    const teamB = (m.teamB || []).map(nameOf).join('·');
    Alert.alert(
      `${m.round}타임 ${courtLabel(venueOf(meeting), m.court)}코트`,
      `${teamA}  ${rep.a} : ${rep.b}  ${teamB}\n\n`
      + `${nameOf(rep.by)}님이 넣은 점수입니다.\n이 점수가 맞습니까?`,
      [
        { text: '닫기', style: 'cancel' },
        { text: '아니요', style: 'destructive', onPress: () => doReject(m) },
        { text: '맞습니다', onPress: () => doConfirm(m) },
      ],
    );
  };

  /** 목록 보기의 점수 칸 — 상태마다 다르게 보여 준다.
      ⚠️ 상태가 셋(미입력·확인대기·확정)이라 한 곳에서 그려야 한다.
         자리마다 따로 쓰면 한 군데는 반드시 옛 상태로 남는다. */
  const ScoreCell = ({ m }) => {
    const st = scoreStateOf(meeting, m.id);
    if (st === SCORE_STATE.FINAL) {
      const f = finalOf(meeting, m.id);
      return canReport(m, meeting, me, isAdmin)
        ? (
          <Btn small tone="ghost" onPress={() => openScore(m)}>
            {`${f.a} : ${f.b}`}
          </Btn>
        )
        : <Text style={{ fontWeight: '700', color: C.green }}>{f.a} : {f.b}</Text>;
    }
    if (st === SCORE_STATE.PENDING) {
      const r = reportOf(meeting, m.id);
      return canConfirm(m, meeting, me, isAdmin)
        ? <Btn small tone="primary" onPress={() => askConfirm(m)}>{`${r.a}:${r.b} 확인`}</Btn>
        : (
          <Chip tone="warn">{`${r.a}:${r.b} 확인 대기`}</Chip>
        );
    }
    return canReport(m, meeting, me, isAdmin)
      ? <Btn small tone="primary" onPress={() => openScore(m)}>점수 넣기</Btn>
      : null;
  };

  /* 내가 지금 확인해 줘야 할 경기 — 화면 맨 위에 띄운다.
     대진표를 훑어 "확인 대기"를 찾아내라고 하면 아무도 안 한다. */
  const toConfirm = useMemo(
    () => awaitingMyConfirm(matches, meeting, me, isAdmin),
    [matches, meeting, me, isAdmin],
  );
  const scoreProgress = useMemo(() => progressOf(matches, meeting), [matches, meeting]);

  /* ---------- 예전 대진의 명단 채우기 ----------
     보안 규칙은 명단(lineup)을 보고 "이 사람이 뛰었나"를 판단한다. 그런데
     이 기능 전에 짠 대진에는 명단이 없다. 그대로 두면 **그 모임에서는
     아무도 점수를 못 넣는다** — 규칙이 전부 거부한다.

     운영진이 이 화면을 열면 명단을 한 번 채워 둔다. 대진은 건드리지
     않고 명단만 적는다. 명단이 이미 대진과 같으면 아무것도 안 한다.
     회원은 명단을 쓸 권한이 없으므로 운영진일 때만. */
  const lineupFixed = useRef(null);
  useEffect(() => {
    if (!isAdmin || !meeting || !(meeting.matches || []).length) return;
    if (sameLineup(meeting.lineup, lineupOf(meeting.matches))) return;
    if (lineupFixed.current === meeting.id) return;     // 한 번만 시도
    lineupFixed.current = meeting.id;
    saveLineup(clubId, meeting.id, meeting.matches).catch(() => {});
  }, [isAdmin, meeting?.id, meeting?.matches, meeting?.lineup]);

  /* ---------------- 화면 ---------------- */
  const nM = attendees.filter((p) => p.gender === 'M').length;

  /* 지금 인원으로 코트를 다 채울 수 있는지, 못 채우면 남/여 몇 명이 더
     필요한지. 단식 타임이면 코트당 2명 기준으로 계산한다. */
  const guest = useMemo(
    () => guestNeed(attendees, meeting?.courts || 0, roundIsSingles(1) ? 'SINGLES' : 'MX'),
    [attendees, meeting?.courts, playMode, meeting?.singlesRounds],
  );

  /* 필요한 성비를 그대로 담아 게스트 모집 화면으로 넘긴다 */
  const recruitGuests = () => router.push({
    pathname: '/(tabs)/more',
    params: {
      open: 'guest',
      from: 'match',
      draftMeetingId: meeting?.id || '',
      draftNeedM: String(guest.m || 0),
      draftNeedF: String(guest.f || 0),
      draftText: guest.postText || '',
    },
  });

  /* 내 경기 — 그날 경기 수만큼 [1경기]~[N경기] 버튼을 두고, 내가 뛰는 경기만
     누를 수 있다(안 뛰는 경기는 흐리게). 누르면 아래에 타임·코트·시간·멤버·
     결과 입력이 나온다. 처음엔 아직 점수가 없는 가장 이른 내 경기가 골라져 있다.
     ⚠️ 코트에서 서서 보는 화면이다. 회원이 알고 싶은 것은 대진표 전체가
        아니라 "내가 몇 타임 몇 번 코트에서 누구랑 하는가"다.
     예전엔 다음 경기 하나만 보여서 하루 3~4경기 중 뒤 경기를 미리 볼 수 없었다. */
  const mySlots = useMemo(
    () => myRoundSlots(matches, me, meeting?.rounds),
    [matches, me, meeting?.rounds],
  );
  const [myRoundPick, setMyRoundPick] = useState(null);
  useEffect(() => { setMyRoundPick(null); }, [meeting?.id]);
  const myRound = mySlots.some((x) => x.round === myRoundPick && x.match)
    ? myRoundPick
    : pickMyRound(mySlots, (m) => scoreStateOf(meeting, m.id) === SCORE_STATE.FINAL || !!m.score);
  const myNext = (mySlots.find((x) => x.round === myRound) || {}).match || null;
  const myNextTime = myNext ? times.find((t) => t.round === myNext.round) : null;
  const myNextState = myNext ? scoreStateOf(meeting, myNext.id) : null;
  const myNextFinal = myNextState === SCORE_STATE.FINAL ? finalOf(meeting, myNext.id) : null;

  const Header = (
    <View>
      {/* 코트장 드롭다운 */}
      {venues.length > 0 && (
        <View style={{ marginBottom: 10 }}>
          {/* 코트장을 바꾸면 고르던 모임이 바뀌므로 초안이 사라진다 — 먼저 물어본다 */}
          <VenuePicker mineIds={meVal?.venueIds} venues={scopeVenues} value={venueId}
            onChange={(v) => guardDraft(() => setVenueId(v))} />
        </View>
      )}

      {/* 날짜 고르기 — 코트장 드롭다운 바로 아래. 날짜를 고르면 아래 내 경기·대진이 바뀐다.
         고르는 줄은 전부 맨 위에 모은다: 코트장 → 날짜 → 다른 코트장 → 내 경기 → 대진(앱 주인).
         그날 모임이 둘 이상이면 시간·코트장을 그다음 줄에서 고른다. */}
      {stripList.length > 0 && (
        <MeetingStrip list={stripList} selected={meeting} venueOf={venueOf} label={stripLabel}
          onPick={(id) => guardDraft(() => setMeetingId(id))} />
      )}

      {/* 다른 코트장 — 코트장마다 한 줄씩 세로로. 누르면 그 코트장의 가장 가까운 모임이 열리고,
         날짜는 아래 대진 카드 바로 위 줄에서 고른다.
         예전엔 날짜 칩을 옆으로 넘기는 줄이라 코트장이 서너 곳이면 찾기 어렵고
         어느 코트인지도 안 보였다(앱 주인). */}
      {splitOn && otherVenues.length > 0 && (
        <View style={{ marginBottom: 10 }}>
          <Pressable onPress={() => setOtherOpen(!otherShowing)} hitSlop={6}
            style={({ pressed }) => ({
              flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
              paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12,
              backgroundColor: C.fill, borderWidth: 1, borderColor: C.border, opacity: pressed ? 0.7 : 1,
            })}>
            <Text style={{ fontSize: 12.5, fontWeight: '800', color: C.sub }}>
              다른 코트장 대진 보기 · {otherVenues.length}곳
            </Text>
            <Text style={{ fontSize: 12, fontWeight: '700', color: C.green }}>{otherShowing ? '접기 ▲' : '펼치기 ▼'}</Text>
          </Pressable>
          {otherShowing && (
            <View style={{
              marginTop: 6, borderRadius: 12, borderWidth: 1, borderColor: C.border,
              backgroundColor: '#fff', overflow: 'hidden',
            }}>
              {viewingOther && (
                <Pressable onPress={() => myCands[0] && guardDraft(() => setMeetingId(myCands[0].id))}
                  style={({ pressed }) => ({
                    paddingVertical: 11, paddingHorizontal: 12, backgroundColor: pressed ? C.greenSoft : '#fff',
                  })}>
                  <Text style={{ fontSize: 13, fontWeight: '800', color: C.green }}>← 내 코트로 돌아가기</Text>
                </Pressable>
              )}
              {otherVenues.map((g, i) => {
                const on = viewingOther && meeting?.venueId === g.id;
                const next = g.items[0];
                return (
                  <Pressable key={g.id} onPress={() => guardDraft(() => setMeetingId(next.id))}
                    style={({ pressed }) => ({
                      flexDirection: 'row', alignItems: 'center', gap: 8,
                      paddingVertical: 11, paddingHorizontal: 12,
                      borderTopWidth: i || viewingOther ? 1 : 0, borderTopColor: '#f1f5f9',
                      backgroundColor: on ? C.greenSoft : pressed ? C.fill : '#fff',
                      borderLeftWidth: on ? 4 : 0, borderLeftColor: C.green,
                    })}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 14, fontWeight: '800', color: on ? C.green : C.text }}>{g.name}</Text>
                      <Text style={{ fontSize: 11.5, color: C.sub, marginTop: 2 }}>
                        다음 {Number(next.date.slice(5, 7))}/{Number(next.date.slice(8, 10))}({dowName(next.date)}) {next.time}
                        {' · '}예정 {g.items.length}건
                      </Text>
                    </View>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: on ? C.green : C.faint }}>{on ? '보는 중' : '보기 ›'}</Text>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>
      )}

      {/* ---------- 내 경기 ---------- */}
      {!!myNext && (
        <HeroCard style={{ marginBottom: S.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <HeroPill>내 경기</HeroPill>
            <Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 12, fontWeight: '600' }}>
              {mySlots.length}경기 중 {mySlots.filter((x) => x.match).length}경기 출전 · {myNext.type || '복식'}
            </Text>
          </View>

          {/* 1경기 ~ N경기 — 안 뛰는 경기는 흐리게, 누를 수 없다 */}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: S.md }}>
            {mySlots.map(({ round, match }) => {
              const on = round === myRound;
              const done = !!match && (scoreStateOf(meeting, match.id) === SCORE_STATE.FINAL || !!match.score);
              return (
                <Pressable key={round} disabled={!match} onPress={() => setMyRoundPick(round)}
                  accessibilityRole="button" accessibilityState={{ selected: on, disabled: !match }}
                  accessibilityLabel={`${round}경기${match ? (done ? ', 결과 입력됨' : '') : ', 내 경기 아님'}`}
                  style={({ pressed }) => ({
                    minWidth: 58, minHeight: 40, paddingHorizontal: 10, borderRadius: R.md,
                    alignItems: 'center', justifyContent: 'center',
                    backgroundColor: on ? C.lime : match ? 'rgba(255,255,255,0.12)' : 'transparent',
                    borderWidth: 1, borderColor: on ? C.lime : match ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.12)',
                    opacity: !match ? 0.35 : pressed ? 0.8 : 1,
                  })}>
                  <Text style={{ fontSize: 13, fontWeight: '800', color: on ? C.ink : '#fff' }}>
                    {round}경기{done ? ' ✓' : ''}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={{
            color: '#fff', fontSize: 21, fontWeight: '800',
            marginTop: S.md, letterSpacing: -0.5,
          }}>
            {myNext.round}타임 · {courtLabel(venueOf(meeting), myNext.court)} 코트
          </Text>
          {!!myNextTime && (
            <Text style={{ color: 'rgba(255,255,255,0.65)', fontSize: 13, marginTop: 3 }}>
              {myNextTime.start} ~ {myNextTime.end}
            </Text>
          )}

          <View style={{
            flexDirection: 'row', alignItems: 'center', gap: S.sm,
            backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: R.md,
            padding: S.md, marginTop: S.lg,
          }}>
            <View style={{ flex: 1, gap: 4 }}>
              {(myNext.teamA || []).map((id) => (
                <Text key={id} numberOfLines={1} style={{
                  color: '#fff', fontSize: 14,
                  fontWeight: id === me ? '800' : '600',
                }}>{nameOf(id)}{id === me ? ' (나)' : ''}</Text>
              ))}
            </View>
            <Text style={{ color: C.lime, fontSize: 15, fontWeight: '800' }}>VS</Text>
            <View style={{ flex: 1, gap: 4, alignItems: 'flex-end' }}>
              {(myNext.teamB || []).map((id) => (
                <Text key={id} numberOfLines={1} style={{
                  color: '#fff', fontSize: 14,
                  fontWeight: id === me ? '800' : '600',
                }}>{nameOf(id)}{id === me ? ' (나)' : ''}</Text>
              ))}
            </View>
          </View>

          {/* 결과 — 확정됐으면 점수, 상대 확인을 기다리면 그 표시 */}
          {!!myNextFinal && (
            <Text style={{ color: C.lime, fontSize: 15, fontWeight: '800', marginTop: S.md, textAlign: 'center' }}>
              결과 {myNextFinal.a} : {myNextFinal.b} · 확정
            </Text>
          )}
          {myNextState === SCORE_STATE.PENDING && (
            <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 13, fontWeight: '700', marginTop: S.md, textAlign: 'center' }}>
              점수를 넣었습니다 · 상대 팀 확인 대기 중
            </Text>
          )}
          {canReport(myNext, meeting, me, isAdmin) && (
            <View style={{ marginTop: S.md }}>
              <Btn full tone="lime"
                icon={<Icon name="edit" size={17} color={C.green} />}
                onPress={() => openScore(myNext)}>
                {myNextFinal ? '결과 고치기' : myNextState === SCORE_STATE.PENDING ? '넣은 점수 고치기' : '결과 입력'}
              </Btn>
            </View>
          )}
        </HeroCard>
      )}
      {/* ---------- 내가 확인해 줘야 할 점수 ----------
          ⚠️ 맨 위에 둔다. 대진표를 훑어 "확인 대기"를 직접 찾아내라고
             하면 아무도 안 한다 — 그러면 점수가 영영 확정되지 않고,
             두 팀이 확인하는 방식 자체가 무너진다. */}
      {toConfirm.length > 0 && (
        <Card style={{
          marginBottom: S.md, borderColor: C.warn, borderWidth: 2,
          backgroundColor: C.warnBg,
        }}>
          <Text style={{ fontSize: 13, fontWeight: '800', color: C.warn }}>
            확인해 주세요 · {toConfirm.length}건
          </Text>
          <Text style={{ fontSize: 11.5, color: C.sub, marginTop: 3, lineHeight: 17 }}>
            상대 팀이 넣은 점수입니다. 맞는지 확인해야 기록으로 남습니다.
          </Text>
          <View style={{ gap: 6, marginTop: 10 }}>
            {toConfirm.map((m) => {
              const r = reportOf(meeting, m.id);
              return (
                <View key={m.id} style={{
                  flexDirection: 'row', alignItems: 'center', gap: 8,
                  backgroundColor: C.surface, borderRadius: R.md, padding: 8,
                }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 11.5, fontWeight: '700', color: C.text }}>
                      {m.round}타임 {courtLabel(venueOf(meeting), m.court)}코트
                    </Text>
                    <Text numberOfLines={1} style={{ fontSize: 10.5, color: C.faint, marginTop: 1 }}>
                      {(m.teamA || []).map(nameOf).join('·')} {r.a} : {r.b} {(m.teamB || []).map(nameOf).join('·')}
                    </Text>
                  </View>
                  <Btn small tone="primary" onPress={() => askConfirm(m)}>확인</Btn>
                </View>
              );
            })}
          </View>
        </Card>
      )}

      {!meeting ? (
        <Card>
          <Text style={{ color: C.sub, fontSize: 13 }}>
            {venues.length && venueId ? '이 코트장에 예정된 모임이 없습니다.' : '예정된 모임이 없습니다.'}
            {isAdmin ? ' 일정 탭에서 등록하세요.' : ''}
          </Text>
        </Card>
      ) : (
        <>
          {!isAdmin && (
            <Card style={{ marginBottom: 8, backgroundColor: '#fafaf9' }}>
              <Text style={{ fontSize: 12, color: C.sub }}>
                대진표는 <Text style={{ fontWeight: '700' }}>운영진이 편성</Text>합니다. 확정된 대진을 확인만 할 수 있어요.
              </Text>
            </Card>
          )}

          <Card>
            <Text style={{ fontSize: 14, fontWeight: '800' }}>
              {meeting.date}({dowName(meeting.date)}) {meeting.time}
              {venueOf(meeting) ? ` · ${venueOf(meeting).name}` : (meeting.place ? ` · ${meeting.place}` : '')}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 7 }}>
              <Chip tone={playMode === PLAY_MODE.DOUBLES ? 'soft' : 'warn'}>
                {PLAY_MODES.find((p) => p.key === playMode)?.label || '복식'}
              </Chip>
              {isKdk && <Chip tone="lime">KDK</Chip>}
              {!!meeting.surface && <Chip tone="outline">{meeting.surface}</Chip>}
              {!!meeting.endScore && <Chip tone="outline">{meeting.endScore}게임</Chip>}
              <Chip tone="outline">코트 {meeting.courts}면</Chip>
              <Chip tone="outline">{meeting.rounds}타임</Chip>
            </View>
            <Text style={{ fontSize: 12, color: C.sub, marginTop: 7 }}>
              참석 {attendees.length}명 (남 {nM} · 여 {attendees.length - nM})
            </Text>

            {/* 게스트가 몇 명 필요한지 — 성비까지 계산해서 알려 준다.
               총무가 머릿속으로 하던 계산이고, 여기서 바로 모집글로 넘어간다. */}
            {!isKdk && (
              <View style={{
                marginTop: 10, padding: 11, borderRadius: R.md,
                backgroundColor: guest.needed ? '#FFF7ED' : C.fill,
              }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{
                      fontSize: 12, fontWeight: '700',
                      color: guest.needed ? '#9A3412' : C.sub,
                    }}>
                      {guest.needed ? `게스트 ${guest.total}명 필요` : '게스트 없이 진행 가능'}
                    </Text>
                    <Text style={{
                      fontSize: 11, marginTop: 3, lineHeight: 16,
                      color: guest.needed ? '#9A3412' : C.faint,
                    }}>
                      {guest.reason}
                    </Text>
                  </View>
                  {guest.needed && isAdmin && (
                    <Btn small onPress={recruitGuests}>게스트 모집</Btn>
                  )}
                </View>
              </View>
            )}

            {/* 경기 방식 — 대진을 짤 때 정한다 */}
            {isAdmin && (
              <View style={{ marginTop: S.md }}>
                <Text style={{ fontSize: 12, fontWeight: '600', color: C.sub, marginBottom: 6 }}>경기 방식</Text>
                <Segmented
                  options={PLAY_MODES.map((p) => ({ key: p.key, label: p.label }))}
                  value={playMode}
                  onChange={setPlayMode}
                />
                <Text style={{ fontSize: 11.5, color: C.faint, marginTop: 6 }}>
                  {PLAY_MODES.find((p) => p.key === playMode)?.hint}
                </Text>

                {/* 혼합 — 타임마다 단식 여부를 체크 */}
                {isMixedPlay && (
                  <View style={{ marginTop: S.md, backgroundColor: C.fill, borderRadius: R.md, padding: 12 }}>
                    <Text style={{ fontSize: 12, fontWeight: '600', color: C.sub, marginBottom: 8 }}>
                      단식으로 진행할 타임
                    </Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      {Array.from({ length: meeting.rounds || 0 }, (_, i) => i + 1).map((r) => (
                        <Chip key={r} tone={singlesAt(r) ? 'green' : 'outline'}
                          onPress={() => toggleSinglesAt(r)}>
                          {r}타임 {singlesAt(r) ? '단식' : '복식'}
                        </Chip>
                      ))}
                    </View>
                    <Text style={{ fontSize: 11, color: C.faint, marginTop: 8, lineHeight: 16 }}>
                      누르면 그 타임만 단식으로 바뀝니다.
                      단식 타임은 코트당 2명, 복식 타임은 4명이 들어갑니다.
                    </Text>
                  </View>
                )}
              </View>
            )}

            {/* 편성 방식 — KDK 체크박스 */}
            {isAdmin && (
              <View style={{
                marginTop: S.md, backgroundColor: C.fill, borderRadius: R.md, padding: 12, gap: 12,
              }}>
                {DRAW_MODES.map((d) => {
                  const lockedBySingles = d.key === DRAW_MODE.KDK && playMode !== PLAY_MODE.DOUBLES;
                  return (
                    <CheckRow
                      key={d.key}
                      checked={drawMode === d.key}
                      onToggle={() => {
                        if (lockedBySingles) return flash('KDK 는 복식에서만 쓸 수 있습니다');
                        return setDrawMode(d.key);
                      }}
                      label={lockedBySingles ? `${d.label} — 복식일 때만 사용 가능` : d.label}
                      hint={d.key === DRAW_MODE.KDK && kdkGroups.length && !lockedBySingles
                        ? `${d.hint}\n지금 인원이면 ${kdkGroups.join('명 + ')}명, ${kdkGroups.length}개 조로 나뉩니다.`
                        : d.hint}
                    />
                  );
                })}
              </View>
            )}

            {/* 편성 가능 여부 진단 — 일반 편성일 때만 의미가 있다 */}
            {!isKdk && attendees.length > 0 && (() => {
              const d = diagnoseRoster(attendees, meeting.courts, roundTypeOf(1));
              const full = d.strictCourts >= meeting.courts;
              return (
                <View style={{ marginTop: 8, backgroundColor: '#fafaf9', borderRadius: 10, padding: 8 }}>
                  <Text style={{ fontSize: 11, fontWeight: '700', color: !d.canPlayMixed ? C.danger : full ? C.green2 : '#a16207' }}>
                    {!d.canPlayMixed
                      ? `⚠ 인원 부족 — ${describeShortage(d.needForFirstCourt)} 더 필요`
                      : full ? `✓ ${meeting.courts}면 모두 편성 가능`
                        : `△ 잡복 없이 ${d.strictCourts}면 (${describeShortage(d.needForFullStrict)} 추가 시 ${meeting.courts}면)`}
                  </Text>
                </View>
              );
            })()}

            {isAdmin && (
              <>
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                  <Btn onPress={gen}>{matches.length ? '대진 재생성' : '자동 대진 생성'}</Btn>
                  <Btn tone="ghost" onPress={() => setShowTools(!showTools)}>{showTools ? '설정 닫기' : '경기 방식 설정'}</Btn>
                  <Btn tone="ghost" onPress={makeBlank}>수기 작성</Btn>
                </View>
                <Text style={{ fontSize: 10.5, color: C.faint, marginTop: 8, lineHeight: 15 }}>
                  수기 작성은 코트 × 타임 빈 표를 만들어 직접 채웁니다.
                  자동으로 짠 뒤 몇 칸만 고치는 것도 아래 [수기 편집]에서 됩니다.
                </Text>
              </>
            )}
          </Card>

          {/* 경기 방식 설정(타임 유형·실력매칭·휴식점수·우선순위) — KDK 는 자체 규칙이라 감춘다 */}
          {isAdmin && showTools && isKdk && (
            <Card style={{ marginTop: S.sm }}>
              <Text style={{ fontSize: 12.5, color: C.sub, lineHeight: 19 }}>
                KDK 는 파트너 로테이션이 곧 규칙이라 타임별 유형·실력 매칭·휴식 점수를
                따로 쓰지 않습니다. 일반 편성으로 바꾸면 그 설정들이 다시 나타납니다.
              </Text>
            </Card>
          )}
          {isAdmin && showTools && !isKdk && isSingles && (
            <Card style={{ marginTop: S.sm }}>
              <Text style={{ fontSize: 12.5, color: C.sub, lineHeight: 19 }}>
                모든 타임을 1:1 단식으로 편성합니다.
                타임별 유형(혼복·남복 등)과 커플 제약은 복식 타임에만 적용됩니다.
              </Text>
            </Card>
          )}
          {isAdmin && showTools && !isKdk && !isSingles && (
            <>
              <SectionTitle right={
                <Chip tone={(meeting.skillBalance ?? cfg.skillBalance) ? 'green' : 'outline'}
                  onPress={() => updateMeeting(clubId, meeting.id, { skillBalance: !(meeting.skillBalance ?? cfg.skillBalance) })}>
                  {(meeting.skillBalance ?? cfg.skillBalance) ? '✓ 실력매칭' : '실력매칭 OFF'}
                </Chip>
              }>타임별 경기 유형</SectionTitle>
              <Card>
                {Array.from({ length: meeting.rounds || 0 }, (_, i) => i + 1).map((r) => (
                  <View key={r} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 5, borderTopWidth: r > 1 ? 1 : 0, borderTopColor: '#f5f5f4' }}>
                    <Text style={{ width: 44, fontSize: 12, fontWeight: '800', color: C.ink }}>{r}타임</Text>
                    <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
                      {/* 단식은 고를 수 없다 — 이미 단식으로 저장된 타임만 그 칩이 남아 고른 상태로 보인다 */}
                      {roundTypeChoices(roundTypeOf(r)).map((t) => (
                        <Chip key={t.key} tone={roundTypeOf(r) === t.key ? 'green' : 'outline'}
                          onPress={() => setRoundType(r, t.key)}>{t.name}</Chip>
                      ))}
                    </View>
                  </View>
                ))}
              </Card>

              {/* 타임별 미배정 — 회원 × 타임 표.
                 사람마다 줄을 잡으면 20명만 넘어도 화면을 한참 내려야 한다.
                 엑셀 체크박스처럼 한 표에 모아 두면 "이번 타임에 누가
                 빠지는지"가 세로로 읽힌다. */}
              <SectionTitle hint="빠질 타임을 눌러 끕니다. 편성 전에 빼야 나머지가 고르게 나뉩니다.">
                타임별 미배정
              </SectionTitle>
              <Card style={{ padding: 10 }}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View>
                    {/* 머리글 */}
                    <View style={{ flexDirection: 'row', alignItems: 'flex-end', marginBottom: 4 }}>
                      <View style={{ width: 74 }} />
                      {Array.from({ length: meeting.rounds || 0 }, (_, i) => i + 1).map((r) => (
                        <View key={r} style={{ width: 38, alignItems: 'center' }}>
                          <Text style={{ fontSize: 10.5, fontWeight: '800', color: C.ink }}>{r}T</Text>
                          {times.find((t) => t.round === r) && (
                            <Text style={{ fontSize: 7.5, color: C.faint }}>
                              {times.find((t) => t.round === r).start}
                            </Text>
                          )}
                        </View>
                      ))}
                      <View style={{ width: 52 }} />
                    </View>

                    {attendees.map((p, i) => {
                      const off = offRounds(p.id);
                      return (
                        <View key={p.id} style={{
                          flexDirection: 'row', alignItems: 'center',
                          backgroundColor: i % 2 ? '#fafaf9' : '#fff',
                          borderRadius: 6,
                        }}>
                          <Text numberOfLines={1} style={{
                            width: 74, fontSize: 11.5, fontWeight: '700', paddingLeft: 4,
                            color: p.gender === 'F' ? C.female : C.male,
                          }}>
                            {p.name}
                          </Text>

                          {Array.from({ length: meeting.rounds || 0 }, (_, k) => k + 1).map((r) => {
                            const on = isOff(p.id, r);
                            return (
                              <Pressable key={r} onPress={() => toggleOff(p.id, r)}
                                style={{ width: 38, alignItems: 'center', paddingVertical: 5 }}>
                                <View style={{
                                  width: 24, height: 24, borderRadius: 6,
                                  alignItems: 'center', justifyContent: 'center',
                                  backgroundColor: on ? '#fee2e2' : C.fill,
                                  borderWidth: 1.5,
                                  borderColor: on ? '#fca5a5' : C.border,
                                }}>
                                  <Text style={{
                                    fontSize: 12, fontWeight: '900',
                                    color: on ? '#b91c1c' : '#d6d3d1',
                                  }}>
                                    {on ? '✕' : ''}
                                  </Text>
                                </View>
                              </Pressable>
                            );
                          })}

                          {/* 가장 흔한 두 가지는 한 번에 */}
                          <View style={{ width: 52, flexDirection: 'row', gap: 3, justifyContent: 'center' }}>
                            {off.length > 0 ? (
                              <Pressable onPress={() => setOffPreset(p.id, 'clear')} hitSlop={6}>
                                <Text style={{ fontSize: 10, color: C.green, fontWeight: '700' }}>해제</Text>
                              </Pressable>
                            ) : (
                              <>
                                <Pressable onPress={() => setOffPreset(p.id, 'late')} hitSlop={6}>
                                  <Text style={{ fontSize: 10, color: C.faint }}>지각</Text>
                                </Pressable>
                                <Pressable onPress={() => setOffPreset(p.id, 'early')} hitSlop={6}>
                                  <Text style={{ fontSize: 10, color: C.faint }}>조퇴</Text>
                                </Pressable>
                              </>
                            )}
                          </View>
                        </View>
                      );
                    })}
                  </View>
                </ScrollView>
                <Text style={{ fontSize: 10.5, color: C.faint, marginTop: 8, lineHeight: 15 }}>
                  ✕ 표시가 그 타임에 빠지는 사람입니다. [지각]은 1타임, [조퇴]는 마지막 타임.
                  {'\n'}편성한 뒤에 손으로 빼면 그 사람이 뛴 것으로 계산돼 나머지 인원의
                  게임 수가 어긋납니다. 그래서 편성 전에 여기서 빼야 합니다.
                </Text>
              </Card>

              <SectionTitle hint={REST_SCORE_HELP}>{REST_SCORE_LABEL}</SectionTitle>
              <Card>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {attendees.map((p) => {
                    const v = (meeting.restScores || {})[p.id] || 0;
                    return (
                      <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#fafaf9', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 }}>
                        <Text style={{ fontSize: 12, fontWeight: '600' }}>{p.name}</Text>
                        <Pressable onPress={() => setRestScore(clubId, meeting.id, p.id, Math.max(0, v - 1))}><Text style={{ fontWeight: '700', paddingHorizontal: 4 }}>−</Text></Pressable>
                        <Text style={{ fontSize: 12, fontWeight: '700', width: 12, textAlign: 'center', color: v ? C.green2 : '#d6d3d1' }}>{v}</Text>
                        <Pressable onPress={() => setRestScore(clubId, meeting.id, p.id, Math.min(9, v + 1))}><Text style={{ fontWeight: '700', paddingHorizontal: 4 }}>＋</Text></Pressable>
                      </View>
                    );
                  })}
                  {attendees.length === 0 && <Text style={{ fontSize: 12, color: C.faint }}>참석자가 없습니다.</Text>}
                </View>
              </Card>

              <SectionTitle>편성 기준 우선순위 <Text style={{ fontSize: 10, color: C.faint }}>(길게 눌러 드래그)</Text></SectionTitle>
            </>
          )}
        </>
      )}
    </View>
  );

  const Footer = (
    <View>
      {meeting && matches.length > 0 && (
        <>
          <SectionTitle right={
            <View style={{ flexDirection: 'row', gap: 4 }}>
              <Chip tone={view === 'grid' ? 'green' : 'outline'} onPress={() => setView('grid')}>표</Chip>
              <Chip tone={view === 'list' ? 'green' : 'outline'} onPress={() => setView('list')}>목록</Chip>
            </View>
          }>대진표</SectionTitle>

          {/* 대진과 참석이 어긋났으면 코트에 가기 전에 알려 준다 */}
          {drawDiff && !drawDiff.inSync && (
            <Card style={{ borderColor: C.warn, borderWidth: 1.5, marginBottom: S.sm }}>
              <Text style={{ fontSize: 12.5, fontWeight: '800', color: C.warn }}>
                대진과 참석 명단이 다릅니다
              </Text>
              <Text style={{ fontSize: 11.5, color: C.sub, marginTop: 5, lineHeight: 17 }}>
                {describeDiff(drawDiff, nameOf)}
              </Text>
              <Text style={{ fontSize: 10.5, color: C.faint, marginTop: 6, lineHeight: 15 }}>
                {drawDiff.manual
                  ? '수기로 짠 대진이라 자동으로 고치지 않습니다. 손으로 짠 이유가 있을 테니 지울지만 고르세요.'
                  : '자동 편성이라 다시 돌리면 복구됩니다.'}
              </Text>
              {isAdmin && (
                <View style={{ marginTop: S.md }}>
                  <Btn full tone="primary" onPress={fixDraw}>어떻게 할지 고르기</Btn>
                </View>
              )}
            </Card>
          )}

          {/* 외부 공개 링크(2027-01-02, 앱 주인) — 대회의 「외부 공개 링크」와 같은 카드·같은 웹 페이지(/live?c=&m=).
             켜면 앱이 없는 사람도 브라우저로 대진표·결과를 본다(src/lib/meetingLive.js). 운영진만 켜고 끈다. */}
          {isAdmin && matches.length > 0 && meeting && (
            <Card style={{ marginBottom: S.md }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Text style={F.bodyBold}>외부 공개 링크</Text>
                  <Text style={{ fontSize: 11, color: C.faint, marginTop: 2, lineHeight: 16 }}>
                    켜면 링크를 받은 누구나(앱 없이도) 대진표·결과를 봅니다. 결과를 넣으면 링크 화면이 30초 안에 저절로 바뀝니다(다시 보낼 필요 없음). 참가자 이름이 보이니 필요할 때만 켜세요.
                  </Text>
                </View>
                <Chip tone={meeting.publicView ? 'green' : 'outline'}
                  onPress={() => updateMeeting(clubId, meeting.id, { publicView: !meeting.publicView })
                    .then(() => flash(meeting.publicView ? '외부 공개를 껐습니다' : '외부 공개를 켰습니다'))
                    .catch(() => flash('바꾸지 못했습니다'))}>
                  {meeting.publicView ? '켜짐' : '꺼짐'}
                </Chip>
              </View>
              {meeting.publicView && (
                <View style={{ marginTop: 10 }}>
                  <Btn small tone="ghost" onPress={() => Share.share({
                    message: `[${meeting.title || (meeting.recurring ? '정기 모임' : '모임')} ${meeting.date}] 대진표·실시간 결과\n${meetingLiveUrl(firebaseConfig.projectId, clubId, meeting.id)}`,
                  }).catch(() => {})}>링크 보내기</Btn>
                </View>
              )}
            </Card>
          )}

          {view === 'grid' ? (
            <Card style={{ padding: 10 }}>
              <MatchGrid
                matches={matches} nameOf={nameOf} genderOf={genderOf} me={me} roundTimes={times}
                venue={venueOf(meeting)}
                pending={meeting?.scores}
                onPressMatch={(m) => {
                  /* 확인 대기 중이고 내가 확인할 차례면 확인을 먼저 묻는다.
                     입력창을 띄우면 "이미 있는 점수를 또 넣으라는 건가"가 된다. */
                  if (canConfirm(m, meeting, me, isAdmin)) return askConfirm(m);
                  return openScore(m);
                }}
              />
              <MatchLegend />
              {isAdmin && <Text style={{ fontSize: 9, color: C.faint, marginTop: 4 }}>경기를 누르면 스코어를 입력할 수 있습니다.</Text>}
            </Card>
          ) : (
            <View>
              {[...new Set(matches.map((m) => m.round))].sort((a, b) => a - b).map((r) => (
                <View key={r}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: C.ink, marginTop: 10, marginBottom: 4 }}>
                    {r}타임 {times.find((t) => t.round === r) ? `(${times.find((t) => t.round === r).start}~${times.find((t) => t.round === r).end})` : ''}
                  </Text>
                  {matches.filter((m) => m.round === r).map((m) => {
                    const isMine = [...m.teamA, ...m.teamB].includes(me);
                    return (
                    <Card key={m.id} style={{
                      marginBottom: 6,
                      backgroundColor: isMine ? C.greenSoft : undefined,
                      borderColor: isMine ? C.green : undefined,
                      borderWidth: isMine ? 1.5 : undefined,
                    }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                        <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
                          <Chip tone="lime">코트 {courtLabel(venueOf(meeting), m.court)}</Chip>
                          <Chip tone={m.type === '혼복' ? 'green' : 'default'}>{m.type}</Chip>
                          {isMine && <Chip tone="green">내 경기</Chip>}
                        </View>
                        <ScoreCell m={m} />
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }}>
                        <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
                          {m.teamA.map((id) => <Avatar key={id} id={id} nameOf={nameOf} members={members} />)}
                        </View>
                        <Text style={{ fontSize: 11, fontWeight: '700', color: C.faint }}>VS</Text>
                        <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 4, justifyContent: 'flex-end' }}>
                          {m.teamB.map((id) => <Avatar key={id} id={id} nameOf={nameOf} members={members} />)}
                        </View>
                      </View>
                    </Card>
                    );
                  })}
                </View>
              ))}
            </View>
          )}

          {/* 수기 편집 — 자동으로 짠 표도 여기서 몇 칸만 고칠 수 있다 */}
          {isAdmin && (
            <>
              <SectionTitle right={
                <Chip tone={manualOn ? 'green' : 'outline'}
                  onPress={() => (manualOn
                    ? guardDraft(() => { setDraft(null); setManualOn(false); })
                    : openManual())}>
                  {manualOn ? '닫기' : '열기'}
                </Chip>
              }>수기 편집</SectionTitle>

              {manualOn && (() => {
                const rows = draft || [];
                const rv = reviewDraw(attendees, rows);
                return (
                  <Card style={dirty ? { borderColor: C.warn, borderWidth: 2 } : undefined}>
                    <Text style={{ fontSize: 11, color: C.sub, lineHeight: 16 }}>
                      칸을 눌러 그 자리에 설 사람을 고릅니다.
                      같은 타임에 이미 뛰는 사람은 목록에서 빠집니다.
                    </Text>
                    {/* ⚠️ 고치는 동안 이 줄이 늘 보여야 한다. 저장 버튼만
                        아래에 두면, 스크롤이 긴 표에서는 자기가 저장을
                        안 했다는 사실 자체가 화면 밖으로 밀려난다. */}
                    <Text style={{
                      fontSize: 11, lineHeight: 16, marginTop: 6, fontWeight: '800',
                      color: dirty ? C.warn : C.faint,
                    }}>
                      {dirty
                        ? `고친 ${changedCount}칸은 아직 저장되지 않았습니다. 아래 [저장하기]를 눌러야 반영됩니다.`
                        : '저장된 대진과 같습니다.'}
                    </Text>

                    {/* 짜는 중에 균형이 보여야 한다 — 다 짜고 나서 세면 늦다 */}
                    <View style={{
                      flexDirection: 'row', flexWrap: 'wrap', gap: 6,
                      marginTop: 10, paddingTop: 10,
                      borderTopWidth: 1, borderTopColor: C.border,
                    }}>
                      <Chip tone={rv.spread <= 1 ? 'green' : 'warn'}>
                        출전 {rv.min}~{rv.max}경기
                      </Chip>
                      {rv.incomplete.length > 0 && (
                        <Chip tone="warn">덜 채운 칸 {rv.incomplete.length}</Chip>
                      )}
                      {rv.dupes.length > 0 && (
                        <Chip tone="red">같은 타임 중복 {rv.dupes.length}</Chip>
                      )}
                      {rv.unused.length > 0 && (
                        <Chip tone="warn">한 번도 안 뛰는 {rv.unused.length}명</Chip>
                      )}
                      {rv.empty > 0 && <Chip tone="default">빈 코트 {rv.empty}</Chip>}
                    </View>
                    {rv.unused.length > 0 && (
                      <Text style={{ fontSize: 10.5, color: C.warn, marginTop: 6 }}>
                        {rv.unused.slice(0, 8).map((p) => p.name).join(', ')}
                        {rv.unused.length > 8 ? ` 외 ${rv.unused.length - 8}명` : ''} — 아직 배정 안 됨
                      </Text>
                    )}

                    <View style={{ gap: 6, marginTop: 12 }}>
                      {[...rows].sort((a, b) => a.round - b.round || a.court - b.court).map((m) => {
                        const cap = slotSize(m);
                        const aFull = (m.teamA || []).length === cap;
                        const bFull = (m.teamB || []).length === cap;
                        return (
                          <View key={m.id} style={{
                            flexDirection: 'row', alignItems: 'center', gap: 5,
                            paddingVertical: 4,
                            borderTopWidth: 1, borderTopColor: '#f5f5f4',
                          }}>
                            <Text style={{ width: 68, fontSize: 10.5, color: C.sub }}>
                              {m.round}타임 {courtLabel(venueOf(meeting), m.court)}코트
                            </Text>
                            <Text style={{ width: 40, fontSize: 9.5, color: C.faint }}>
                              {m.type || '—'}
                            </Text>
                            <Btn small tone={aFull ? 'ghost' : 'primary'}
                              style={{ flex: 1 }}
                              onPress={() => fillSlot(m, 'A')}>
                              {(m.teamA || []).map(nameOf).join('·') || '앞팀'}
                            </Btn>
                            <Text style={{ fontSize: 9, color: C.faint }}>vs</Text>
                            <Btn small tone={bFull ? 'ghost' : 'primary'}
                              style={{ flex: 1 }}
                              onPress={() => fillSlot(m, 'B')}>
                              {(m.teamB || []).map(nameOf).join('·') || '뒷팀'}
                            </Btn>
                          </View>
                        );
                      })}
                    </View>

                    {/* 저장 줄 — 표 바로 아래. 다 고친 뒤 손이 닿는 자리다. */}
                    <View style={{
                      flexDirection: 'row', gap: 6, marginTop: 14,
                      paddingTop: 12, borderTopWidth: 1, borderTopColor: C.border,
                    }}>
                      <Btn tone="ghost" style={{ flex: 1 }}
                        disabled={!dirty}
                        onPress={() => Alert.alert('고친 내용 되돌리기',
                          `${changedCount}칸을 고치기 전으로 되돌립니다.`,
                          [{ text: '취소', style: 'cancel' },
                            { text: '되돌리기', style: 'destructive', onPress: revertDraft }])}>
                        되돌리기
                      </Btn>
                      {/* ⚠️ 바뀐 게 없으면 누르지 못하게 한다. 눌러도 아무 일도
                          없는 버튼은 "저장이 안 되는 건가" 하는 의심을 만든다. */}
                      <Btn tone="primary" style={{ flex: 2 }}
                        disabled={!dirty}
                        onPress={saveDraft}>
                        {dirty ? `저장하기 (${changedCount}칸)` : '저장됨'}
                      </Btn>
                    </View>
                  </Card>
                );
              })()}
            </>
          )}

          <SectionTitle>참석자 경기 현황</SectionTitle>
          <Card style={{ padding: 10 }}>
            <AttendanceGrid attendees={attendees} matches={matches} roundTimes={times} me={me}
              venue={venueOf(meeting)} />
          </Card>

          {/* KDK 개인 순위 — 조별 */}
          {isKdk && (
            <>
              <SectionTitle hint="승수 → 득실차 → 총 득점 순. 스코어를 넣을수록 채워집니다.">
                KDK 개인 순위
              </SectionTitle>
              {kdkStandingsByGroup(attendees, matches).map(({ group, rows }) => (
                <Card key={group} style={{ marginBottom: S.sm, paddingVertical: 6 }}>
                  <Text style={{ fontSize: 11, fontWeight: '800', color: C.green, marginVertical: 6 }}>
                    {String.fromCharCode(65 + group)}조
                  </Text>
                  {rows.map((r, i) => (
                    <View key={r.id} style={{
                      flexDirection: 'row', alignItems: 'center', gap: 8,
                      paddingVertical: 8, borderTopWidth: 1, borderTopColor: C.border,
                    }}>
                      <View style={{
                        width: 22, height: 22, borderRadius: 11,
                        backgroundColor: i === 0 ? C.lime : C.fill,
                        alignItems: 'center', justifyContent: 'center',
                      }}>
                        <Text style={{ fontSize: 10.5, fontWeight: '700', color: i === 0 ? C.ink : C.sub }}>{i + 1}</Text>
                      </View>
                      <Text style={[F.bodyBold, { flex: 1 }]} numberOfLines={1}>{r.name}</Text>
                      <Text style={{ fontSize: 12, color: C.sub }}>{r.games}경기</Text>
                      <Text style={{ fontSize: 13, fontWeight: '700', color: C.green, width: 34, textAlign: 'right' }}>
                        {r.wins}승
                      </Text>
                      <Text style={{
                        fontSize: 11, width: 40, textAlign: 'right',
                        color: r.diff > 0 ? C.green2 : r.diff < 0 ? C.danger : C.faint,
                      }}>
                        {r.diff > 0 ? '+' : ''}{r.diff}
                      </Text>
                    </View>
                  ))}
                </Card>
              ))}
            </>
          )}

          <AdBanner ads={ads} slot={AD_SLOTS.MATCH} />
        </>
      )}

      {meeting && matches.length === 0 && (
        <Card style={{ marginTop: 10 }}>
          <Text style={{ fontSize: 12, color: C.sub }}>
            아직 대진이 생성되지 않았습니다.{isAdmin ? ' 위 [자동 대진 생성]을 누르세요.' : ' 운영진이 편성하면 여기에 표시됩니다.'}
          </Text>
        </Card>
      )}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScreenHeader
        title="대진"
        subtitle={meeting
          ? `${meeting.date}(${dowName(meeting.date)}) ${meeting.time || ''} · 참석 ${attendees.length}명`
          : (club?.name || '예정된 모임 없음')}
        onBack={goBack}
        backLabel={editing ? '대진표' : showTools ? '대진표' : '홈'}
      />
      <DraggableFlatList
        data={isAdmin && showTools && meeting ? rules : []}
        keyExtractor={(item) => item.key}
        onDragEnd={({ data }) => setRules(clubId, data.map((r) => r.key))}
        renderItem={({ item, drag, isActive, getIndex }) => (
          <Pressable onLongPress={drag}
            style={{
              flexDirection: 'row', alignItems: 'center', gap: 8, padding: 8, borderRadius: 12,
              marginBottom: 4, backgroundColor: isActive ? '#ecfccb' : '#fafaf9',
            }}>
            <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: C.green, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: C.lime, fontSize: 11, fontWeight: '700' }}>{getIndex() + 1}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 12, fontWeight: '700' }}>{item.name}</Text>
              <Text numberOfLines={1} style={{ fontSize: 10, color: C.faint }}>{item.desc}</Text>
            </View>
            <Text style={{ color: '#d6d3d1', fontSize: 16 }}>⠿</Text>
          </Pressable>
        )}
        ListHeaderComponent={Header}
        ListFooterComponent={Footer}
        contentContainerStyle={{ padding: 16, paddingBottom: bottomPad }}
        activationDistance={12}
      />
      {sheet.node}

      {/* 스코어 입력 — 팝업.

         ⚠️ 예전에는 이 입력칸을 대진표 **아래**에 펼쳤다. 그런데 [결과 입력]
            버튼은 화면 맨 위 카드에 있다. 누르면 입력칸은 코트장 선택·날짜·
            경기 방식·대진표 전체를 지나 한참 아래에 열려서, 스크롤하지 않으면
            아무 일도 안 일어난 것처럼 보인다. 실제로 "버튼이 안 눌린다"는
            말을 들었다 — 눌리고 있었는데 결과가 화면 밖이었다.

            일정 화면이 [＋ 새 모임]에서 똑같은 함정을 밟고 팝업으로 고쳤다.
            같은 방법을 쓴다. 누른 자리가 어디든 입력칸이 눈앞에 뜬다. */}
      <Modal
        visible={!!editing}
        animationType="slide"
        transparent
        onRequestClose={() => setEditing(null)}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-end' }}>
          {(() => {
            const m = matches.find((x) => x.id === editing);
            if (!m) return null;
            const t = times.find((x) => x.round === m.round);
            return (
              <View style={{
                backgroundColor: C.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20,
                paddingTop: 6, paddingBottom: Math.max(bottomPad, 20),
              }}>
                <View style={{
                  width: 38, height: 4, borderRadius: 2, backgroundColor: C.border,
                  alignSelf: 'center', marginBottom: 10,
                }} />
                <View style={{
                  flexDirection: 'row', alignItems: 'center', paddingHorizontal: S.lg,
                  paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: C.border,
                }}>
                  <Text style={[F.h3, { flex: 1 }]}>
                    {scoreStateOf(meeting, m.id) === SCORE_STATE.NONE ? '점수 넣기' : '점수 고치기'}
                  </Text>
                  <Pressable onPress={() => setEditing(null)} hitSlop={10}>
                    <Text style={{ fontSize: 13, color: C.sub, fontWeight: '700' }}>닫기</Text>
                  </Pressable>
                </View>

                <View style={{ padding: S.lg, gap: S.md }}>
                  <Text style={{ fontSize: 12.5, fontWeight: '700', color: C.sub }}>
                    {m.round}타임 {courtLabel(venueOf(meeting), m.court)}코트
                    {t ? ` · ${t.start}~${t.end}` : ''}
                  </Text>

                  {/* 어느 칸이 어느 팀인지 이름으로 보여 준다.
                      "앞팀/뒷팀"만 적으면 코트에서 헷갈려 거꾸로 넣는다. */}
                  <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
                    <View style={{ flex: 1, gap: 5 }}>
                      <Text numberOfLines={2} style={{ fontSize: 12, fontWeight: '800', color: C.text }}>
                        {m.teamA.map(nameOf).join(' · ')}
                      </Text>
                      <Field placeholder="0" keyboardType="number-pad" value={sc.a}
                        onChangeText={(t2) => setSc({ ...sc, a: t2 })} />
                    </View>
                    <Text style={{ fontWeight: '800', color: C.faint, paddingBottom: 12 }}>:</Text>
                    <View style={{ flex: 1, gap: 5 }}>
                      <Text numberOfLines={2} style={{ fontSize: 12, fontWeight: '800', color: C.text, textAlign: 'right' }}>
                        {m.teamB.map(nameOf).join(' · ')}
                      </Text>
                      <Field placeholder="0" keyboardType="number-pad" value={sc.b}
                        onChangeText={(t2) => setSc({ ...sc, b: t2 })} />
                    </View>
                  </View>

                  {/* ⚠️ 누르면 무슨 일이 일어나는지 먼저 적는다. 회원은
                      "저장"이 곧 확정인 줄 알고 넣는데 실제로는 상대
                      확인이 남아 있다. 모르면 확정된 줄 알고 코트를 뜬다. */}
                  <Text style={{ fontSize: 11.5, color: C.sub, lineHeight: 17 }}>
                    {isAdminOverride(m, meeting, me, isAdmin)
                      ? '운영진 수정 — 상대 확인 없이 바로 확정됩니다.'
                      : `저장하면 ${(sideOf(m, me) === 'A'
                        ? (m.teamB || []) : (m.teamA || [])).map(nameOf).join('·')} 님께 확인 요청 알림이 갑니다. 확인되면 확정됩니다.`}
                  </Text>

                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Btn tone="ghost" style={{ flex: 1 }} onPress={() => setEditing(null)}>취소</Btn>
                    <Btn tone="primary" style={{ flex: 2 }} onPress={() => saveSc(m.id)}>
                      {isAdminOverride(m, meeting, me, isAdmin) ? '확정' : '확인 요청'}
                    </Btn>
                  </View>

                  {/* 운영진만 — 잘못 확정된 경기를 다시 열어 둔다 */}
                  {isAdmin && scoreStateOf(meeting, m.id) === SCORE_STATE.FINAL && (
                    <Pressable onPress={() => doClear(m)} hitSlop={8}
                      style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1, alignSelf: 'center' })}>
                      <Text style={{ fontSize: 12, color: C.danger, fontWeight: '700' }}>
                        확정 취소하고 비우기
                      </Text>
                    </Pressable>
                  )}
                </View>
              </View>
            );
          })()}
        </View>
      </Modal>

      {toast && (
        <View style={{ position: 'absolute', bottom: 20, alignSelf: 'center', backgroundColor: C.ink, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12, maxWidth: 340 }}>
          <Text style={{ color: C.lime, fontSize: 12, fontWeight: '700', textAlign: 'center' }}>{toast}</Text>
        </View>
      )}
    </View>
  );
}

/* ---------- 모임 고르기 줄 ----------
   1줄: 날짜 칩(그날 모임이 여럿이면 "모임 2개"). 2줄: 고른 날의 시간 · 코트장 · 참석 수.
   그날 모임이 하나면 2줄은 없다. */
const goingOf = (m) => Object.values(m.rsvp || {}).filter((v) => v === RSVP.YES).length + (m.guests?.length || 0);

function MeetingStrip({ list, selected, onPick, venueOf, label = '', muted = false }) {
  const days = useMemo(() => groupByDate(list).slice(0, 14), [list]);
  const selDay = days.find((d) => d.items.some((m) => m.id === selected?.id));
  return (
    <View style={{ marginBottom: 10 }}>
      {!!label && (
        <Text style={{ fontSize: 11.5, fontWeight: '800', color: C.green, marginBottom: 5 }}>{label}</Text>
      )}
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {days.map((d) => {
            const on = selDay?.date === d.date;
            const one = d.items.length === 1 ? d.items[0] : null;
            const done = d.items.every((m) => m.matches?.length);
            return (
              <Pressable key={d.date}
                onPress={() => onPick((d.items.find((m) => m.id === selected?.id) || d.items[0]).id)}
                style={{
                  paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10, alignItems: 'center', minWidth: 74,
                  backgroundColor: on ? (muted ? C.sub : C.green) : '#fff',
                  borderWidth: on ? 0 : 1, borderColor: C.border,
                }}>
                <Text style={{ fontSize: 12, fontWeight: '800', color: on ? '#fff' : muted ? C.sub : C.ink }}>
                  {d.date.slice(5).replace('-', '/')}({dowName(d.date)})
                </Text>
                <Text style={{ fontSize: 9.5, color: on ? '#E2F3EC' : C.faint, marginTop: 1 }}>
                  {one ? `${one.time} · ${goingOf(one)}명` : `모임 ${d.items.length}개`}{done ? ' ✓' : ''}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
      {selDay && selDay.items.length > 1 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
          {selDay.items.map((m) => {
            const on = m.id === selected?.id;
            const where = venueOf(m)?.name || m.place || '';
            return (
              <Pressable key={m.id} onPress={() => onPick(m.id)}
                style={{
                  paddingHorizontal: 11, paddingVertical: 7, borderRadius: 999,
                  backgroundColor: on ? C.greenSoft : '#fff',
                  borderWidth: 1, borderColor: on ? C.green : C.border,
                }}>
                <Text style={{ fontSize: 12, fontWeight: on ? '800' : '600', color: on ? C.green : C.sub }}>
                  {m.time}{where ? ` · ${where}` : ''} · {goingOf(m)}명{m.matches?.length ? ' ✓' : ''}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}
