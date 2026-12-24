/* 홈 — 오늘 필요한 것만 보여준다.

   구성 원칙 (v3)
     · 홈의 주인공은 "다음 모임" 하나. 그 아래로 매일 쓰는 4개(일정·대진표·
       게시판·게스트)만 바로가기로 둔다.
     · 대회·랭킹·NTRP 같은 나머지는 [더보기]에 묶고, 운영진 기능은
       "클럽 운영" 입구 하나로 모은다. 홈에 기능 18개를 늘어놓지 않는다.
     · 아이콘은 전부 벡터(Ionicons), 이모지 없음. */
import React, { useMemo, useState, useEffect } from 'react';
import { View, Text, ScrollView, Pressable, Linking } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useApp } from '../_layout';
import { useBottomPad } from '../../src/hooks/useBottomPad';
import { useClub } from '../../src/hooks/useClub';
import { useVenueScope } from '../../src/hooks/useVenueScope';
import { WINDOW_MONTHS } from '../../src/lib/meetingWindow';
import { computeStats } from '../../src/lib/matchmaking';
import { weatherFor } from '../../src/lib/weather';
import {
  updateMeeting, subGear, subJoinRequests, subServiceStats, setRsvp,
} from '../../src/lib/firestore';
import { dowName } from '../../src/lib/schedule';
import { ddayOf, tournamentState, T_STATE } from '../../src/lib/agenda';
import { membersInScope } from '../../src/lib/scope';
import { canRsvpSelf, rsvpBlockReason, splitByTie } from '../../src/lib/scheduleView';
import { normalizeAsk, deadlineLabel } from '../../src/lib/rsvpAsk';

/* 한국 시각 [YYYY-MM-DD, HH:MM] — 투표 마감 D-day(서버와 같은 기준) */
const kstNow = () => {
  const k = new Date(Date.now() + 9 * 3600000).toISOString();
  return [k.slice(0, 10), k.slice(11, 16)];
};
import {
  RSVP, isAnswered, viewModesFor, roleTone, JOIN_STATUS, screenRef,
} from '../../src/lib/constants';
import { AD_SLOTS } from '../../src/lib/ads';
import { AdBanner } from '../../src/components/AdBanner';
import { LegalNotice } from '../../src/components/LegalNotice';
import { VenuePicker } from '../../src/components/VenuePicker';
import { UpdateBanner } from '../../src/components/UpdateBanner';
import { Icon } from '../../src/components/Icon';
import {
  Card, SectionTitle, Chip, Btn, IconTile, StatCard, EmptyState, Badge,
  HeroCard, HeroPill, RsvpRow, QuickTile, StatTile,
} from '../../src/components/ui';
import { C, S, R, F, SHADOW } from '../../src/lib/theme';
import { APP_NAME } from '../../src/lib/constants';
import { todayYmd, isYmd } from '../../src/lib/today';
import { isTennis, tennisOnly, kindInfo, capOf, myStatus, joinValue, effectiveState } from '../../src/lib/meetingKind';
import { upcomingOpens, normalizeBooking, kstNowParts } from '../../src/lib/bookingOpen';

const today = () => todayYmd();

/* 클럽 운영 — 홈에 바로 펼치는 것은 "자주 하는 일"만.

   설정류(대진 설정 · 커플·페어 · 코트장 관리 · 클럽 설정)와 초대는
   한 번 정해 두면 잘 안 바뀐다. 홈에 두면 매일 보는 화면만 복잡해진다.
   그런 것은 [더보기] → 클럽 운영에 그대로 있다.

   [키, 라벨, 더보기 화면키, 권한] */
const MANAGE = [
  ['members', '회원', 'members'],
  ['joinreq', '가입 신청', 'joinreq'],
  ['attendance', '출석', 'attendance'],
  /* 회비는 한 칸 — 들어가서 위쪽 드롭다운으로 회비 현황·정기 회비·지출·일회성 정산을 고른다.
     예전엔 회비·지출 / 입금 대사 / 회비 알림이 따로 있었다. 입금 대사는 은행 내역을
     붙여넣어야 해서 실제로 쓰기 어렵다는 앱 주인 판단으로 홈에서 뺐다(더보기에는 남김). */
  ['fees', '회비 관리', 'feemgmt', 'fees'],
];

/** 매일 쓰는 것만 바로가기로 — 나머지는 [더보기] */
/* 매일 쓰는 네 가지.
   시안처럼 이름 아래 한 줄을 더 둔다 — 아이콘과 이름만 있으면
   "지금 저기에 뭐가 있는지"를 들어가 봐야 안다. 그 한 줄은 지어내지
   않고 실제 값에서 만든다(아래 quickSub). */
const QUICK = [
  ['schedule', '일정 · 투표', '/(tabs)/schedule'],
  ['match', '대진 · 점수', '/(tabs)/match'],
  ['board', '게시판', { more: 'board' }],
  ['guest', '게스트 모집', { more: 'guest' }],
];

export default function Home() {
  const { clubId, me, viewMode, setViewMode, realAppAdmin, resetOnboarding, openOnboarding } = useApp();
  const bottomPad = useBottomPad();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const {
    club, members, meetings, posts, publicPosts, guestPosts, venues, meVal,
    isAdmin, realStaff, scopeVenues, seeAllVenues, realRole, seeFees, tournaments,
  } = useClub(clubId, me, { viewMode });
  const { venueId, setVenueId } = useVenueScope(scopeVenues);
  /* 투표 마감 — 모임에서 따로 정했으면 그 값, 아니면 클럽 설정 */
  const askCfg = normalizeAsk(club?.settings?.rsvpAsk);
  const dlOf = (m) => {
    if (!askCfg.enabled && m.rsvpDeadlineDays == null) return null;
    const [ny, nt] = kstNow();
    return deadlineLabel(m, askCfg, ny, nt);
  };

  const [ads, setAds] = useState([]);
  const [pendingJoins, setPendingJoins] = useState(0);
  const [svc, setSvc] = useState(null);

  useEffect(() => subServiceStats(setSvc), []);
  useEffect(() => subGear(setAds), []);

  const { stats } = useMemo(() => computeStats(members, tennisOnly(meetings)), [members, meetings]);   // 전적은 테니스만

  useEffect(() => {
    if (!clubId || !isAdmin) { setPendingJoins(0); return undefined; }
    const unsub = subJoinRequests(clubId, (list) =>
      setPendingJoins(list.filter((r) => r.status === JOIN_STATUS.PENDING).length));
    return () => unsub && unsub();
  }, [clubId, isAdmin]);

  /* 보기 모드에 따라 노출 범위가 달라진다 */
  const myViewModes = useMemo(() => viewModesFor(realRole), [realRole]);
  /* 역할이 내려가면 예전에 골라둔 보기 모드는 풀어 준다 */
  useEffect(() => {
    if (viewMode && !myViewModes.some((v) => v.key === viewMode)) setViewMode(null);
  }, [viewMode, myViewModes]);
  const scopeIds = useMemo(() => scopeVenues.map((v) => v.id), [scopeVenues]);
  /* 선택한 코트장만 맡는 운영진은 '담당 코트' 모드(예전 리드) */
  const mode = viewMode || (realStaff ? (seeAllVenues ? 'staff' : 'lead') : 'member');
  const visible = useMemo(() => {
    const upcoming = meetings.filter((m) => !m.canceled && m.date >= today());
    const inScope = upcoming.filter((m) => {
      /* 회장·운영진 대표·운영진(전체)은 전 코트장의 일정을 본다. 선택한 코트장만 맡는 운영진은 그곳만 */
      if (seeAllVenues) return true;
      const mineGroup = m.venueId ? scopeIds.includes(m.venueId) : scopeIds.length === 0;
      const asGuest = (m.guests || []).some((g) => g.uid === me);
      const invited = m.rsvp?.[me] !== undefined;
      return mineGroup || asGuest || invited;
    });
    const list = venueId ? inScope.filter((m) => m.venueId === venueId) : inScope;
    return [...list].sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  }, [meetings, seeAllVenues, scopeIds, venueId, me]);

  /* 홈은 앱을 열면 가장 먼저 그려지는 화면이다. 일정이 100건 쌓였다고
     홈이 느려지면 앱 전체가 느린 것처럼 느껴진다. 가까운 것만 보여주고
     나머지는 [일정] 탭으로 보낸다. */
  const HOME_LIMIT = 6;
  /* 내 코트 모임이 먼저 — 운영진은 전 코트장 일정을 보지만, 맨 위 "다음 모임"
     카드가 내가 나가지도 않는 코트의 06:00 모임이면 참석 버튼도 못 누르는
     카드가 홈 한가운데를 차지한다. 일정·대진 화면과 같은 기준(meetingTie). */
  const ordered = useMemo(() => {
    const { mine, other } = splitByTie(visible, meVal, (venues || []).length);
    return [...mine, ...other];
  }, [visible, meVal, venues]);
  const homeList = ordered.slice(0, HOME_LIMIT);
  const moreCount = ordered.length - homeList.length;

  const meeting = ordered[0];
  /* 날씨(우천)는 테니스 모임만 */
  const w = meeting && isTennis(meeting) ? weatherFor(meeting.date, meeting.forecast) : null;
  /* 참석은 정원을 본다 — 꽉 찼으면 대기 순번(meetingKind.joinValue) */
  const answer = (m, v) => setRsvp(clubId, m.id, me, v === RSVP.YES ? joinValue(m, me) : v, me);

  /* 다음 모임의 응답 현황.
     ⚠️ 참석 수에는 게스트를 더한다. 게스트는 rsvp 맵이 아니라 guests 에
        들어 있어서, 빼면 "14명 온다는데 표에는 11명"이 된다. */
  const rsvpVals = Object.values(meeting?.rsvp || {});
  /* 자동 승격된 대기자도 참석으로 센다(meetingKind.effectiveState) */
  const yes = meeting ? effectiveState(meeting).going : 0;
  const noCount = rsvpVals.filter((v) => v === RSVP.NO).length;
  /* 미응답 = 이 코트장 소속 회원 중 아직 답을 안 준 사람.

     ⚠️ 답으로 세는 것은 참석·불참뿐이다. 예전에 저장된 '미정'은 답이
        아니라 미응답으로 센다 — 미정은 이제 고를 수 없고, 애초에
        오겠다는 말도 안 오겠다는 말도 아니다. 그냥 빼 버리면 그 사람은
        참석·불참·미응답 어디에도 안 들어가 화면에서 사라진다.
     0 보다 작아지지 않게 막는다 — 명단이 바뀌는 중에 음수가 스칠 수 있다. */
  const answeredCount = rsvpVals.filter((v) => isAnswered(v)).length;
  const unanswered = meeting
    ? Math.max(0, membersInScope(members, meeting.venueId || null).length - answeredCount) : 0;
  const myRsvp = meeting?.rsvp?.[me];

  /* D-day 문구. 계산을 새로 만들지 않고 일정 화면이 쓰는 것을 그대로
     가져다 쓴다 — 같은 계산이 두 벌이면 반드시 갈라진다. */
  const ddayText = meeting ? ddayOf(meeting.date, today()) : '';

  /* 대회는 단발성 주요 이벤트다. [더보기] 안에 묻혀 있으면 아무도 못 본다.
     다음 모임 바로 아래에 둬서 접근성을 올린다. */
  /* 일정 화면과 같은 기준(src/lib/agenda.js tournamentState) — 끝난 대회만 빼고, 날짜가 막 지났어도
     [종료] 전이면 남긴다. 아무것도 안 정한 준비 중 대회는 운영진에게만. (예전엔 status 'done' 을 봤는데
     실제 값은 'finished' 라 걸러지지 않았고, 날짜가 하루 지나면 사라졌다) */
  const upcomingTournaments = useMemo(
    () => (tournaments || [])
      .filter((t) => {
        const st = tournamentState(t, today());
        if (st === T_STATE.DONE) return false;
        return isAdmin || st !== T_STATE.DRAFT;
      })
      .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')))
      .slice(0, 3),
    [tournaments, isAdmin],
  );

  /* 3일 안에 열리는 코트 예약(운영진 홈 카드) */
  const bookingSoon = useMemo(() => {
    if (!realStaff) return [];
    const [ny, nt] = kstNowParts();
    const out = [];
    (venues || []).forEach((v) => {
      if (!v?.bookingOpen) return;
      const url = normalizeBooking(v.bookingOpen)?.url || '';
      upcomingOpens(v.bookingOpen, ny, nt, meetings.filter((m) => m.venueId === v.id), 3)
        .forEach((o) => out.push({ ...o, venue: v, url }));
    });
    return out.sort((a, b) => a.at - b.at).slice(0, 4);
  }, [venues, meetings, realStaff]);

  const myStat = stats[me];
  const venueName = (id) => venues.find((v) => v.id === id)?.name;

  /* 타일 밑줄. ⚠️ 없는 숫자를 지어내지 않는다. 셀 수 있는 것만 세고,
     셀 수 없으면 빈 문자열을 돌려 밑줄 자체를 안 그린다. */
  const quickSub = (key) => {
    if (key === 'schedule') {
      return visible.length ? `예정 ${visible.length}건` : '예정 없음';
    }
    if (key === 'match') {
      return meeting?.matches?.length ? `${meeting.matches.length}경기 편성됨` : '아직 편성 전';
    }
    if (key === 'board') {
      /* 다른 클럽 공개 글도 게시판에 같이 보인다. 우리 글만 세면
         "글 0개"인데 들어가면 글이 있는 상태가 된다. */
      const n = (posts?.length || 0) + (publicPosts?.length || 0);
      return n ? `글 ${n}개` : '아직 글이 없음';
    }
    if (key === 'guest') {
      const open = (guestPosts || []).filter((g) => !g.closed).length;
      return open ? `모집 중 ${open}건` : '모집 중 없음';
    }
    return '';
  };

  /* 화면 이동.

     코트 선택은 라우터 파라미터로 넘기지 않는다. 파라미터로 넘기면
     "같은 화면 + 다른 파라미터"가 히스토리에 쌓여서, 뒤로가기가 홈이 아니라
     필터 없는 같은 화면으로 돌아간다. 코트는 앱 상태(useApp)에 있고
     일정·대진 화면이 그걸 직접 본다. */
  const go = (target) => {
    if (typeof target === 'string') return router.push(target);
    /* from: 'home' — 더보기 화면의 뒤로가기가 목록이 아니라 홈으로 가게 한다.
       홈에서 [회원]을 눌렀는데 뒤로가기가 더보기 목록으로 가면,
       가 본 적 없는 화면으로 돌아가는 셈이라 어색하다. */
    return router.push({
      pathname: '/(tabs)/more',
      params: { open: target.more, from: 'home' },
    });
  };

  /* 바로가기는 홈 맨 위에서 고른 코트장을 그대로 따라간다.

     ⚠️ 한때 여기서 "어느 코트를 볼까요?"를 매번 물었다. 코트를 한 번
        고르면 그 뒤로 영영 그 코트만 열리는 것이 문제라고 봤기
        때문인데, 잘못 짚었다. 홈 맨 위에 이미 코트장 드롭다운이 있고
        거기 고른 값이 곧 "지금 보고 있는 코트"다. 화면에 답이 떠
        있는데 또 묻는 셈이라, 누를 때마다 한 단계가 늘기만 했다.

        진짜 문제는 "지금 무엇으로 걸러져 있는지 모른다"였고, 그건
        위쪽 드롭다운이 이미 답하고 있다. 일정·대진 화면에도 같은
        드롭다운이 있어서 거기서 바꿀 수 있다. */
  const goScoped = (path) => go(path);

  /* 모임 하나를 콕 집어 일정으로.

     예전엔 대진으로 바로 갔다. 그런데 순서는 "누가 오나 확인·확정 → 대진"이다
     (앱 주인). 그래서 일정 탭에서 그 모임의 날짜만 띄우고 명단을 펼친다.
     대진은 일정 카드의 [대진] 버튼으로 간다.

     코트 범위는 건드리지 않는다. 홈에서 고른 코트가 곧 일정 화면의 범위이고
     (앱 상태를 공유하므로 그대로 따라간다), 여기서 몰래 바꾸면 돌아왔을 때
     홈의 선택이 달라져 있어 혼란스럽다. */
  const goMeeting = (m) => (m
    ? router.push({ pathname: '/(tabs)/schedule', params: { meetingId: m.id } })
    : undefined);

  /* ---------- 클럽 없이 둘러보는 중 ---------- */
  if (!clubId) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <View style={{
          backgroundColor: C.surface, paddingTop: insets.top + 8, paddingBottom: 12,
          paddingHorizontal: S.lg, borderBottomWidth: 1, borderBottomColor: C.border,
        }}>
          <Text style={F.h2}>{APP_NAME}</Text>
          <Text style={{ fontSize: 12, color: C.sub, marginTop: 2 }}>클럽 없이 둘러보는 중</Text>
        </View>
        <ScrollView contentContainerStyle={{ padding: S.lg, paddingBottom: bottomPad }}>
          <LegalNotice onOpen={() => router.push({ pathname: '/(tabs)/more', params: { open: 'legal', from: 'home' } })} />
          <EmptyState
            title="클럽에 들어가면 시작됩니다"
            body={'일정·대진표·회비·랭킹은 클럽 단위로 운영됩니다.\n클럽을 찾아 가입 신청하거나 직접 만들어 보세요.'}
            action={(
              <View style={{ gap: S.sm }}>
                <Btn full onPress={() => { resetOnboarding?.(); router.push('/onboarding'); }}>클럽 찾기</Btn>
                {/* ⚠️ 「나중에」로 둘러보는 사람은 표시(openOnboarding) 없이 가면 가드가 홈으로 되돌린다
                    — 눌러도 반응이 없던 문제(2026-12-22, 외부 테스터) */}
                <Btn full tone="ghost" onPress={() => { openOnboarding?.(); router.push('/onboarding?mode=create'); }}>새 클럽 만들기</Btn>
              </View>
            )}
          />
          {!!svc && (svc.clubs > 0 || svc.members > 0) && (
            <Card style={{ marginTop: S.md }}>
              <Text style={[F.label, { marginBottom: 10 }]}>{APP_NAME}와 함께하는 중</Text>
              <View style={{ flexDirection: 'row', gap: S.sm }}>
                <StatCard value={(svc.clubs || 0).toLocaleString()} label="클럽" />
                <StatCard value={(svc.members || 0).toLocaleString()} label="회원" />
                <StatCard value={(svc.matches || 0).toLocaleString()} label="누적 경기" />
              </View>
            </Card>
          )}
          <AdBanner ads={ads} slot={AD_SLOTS.HOME} />
          {/* 클럽 없이도 쓰는 것 — 가입·생성 없이도 기본 화면은 열린다(앱 주인) */}
          <SectionTitle>클럽 없이도 쓸 수 있어요</SectionTitle>
          {[
            ['guest', 'guest', '게스트 모집 게시판', `다른 클럽 모임에 게스트로 신청 · 공개 모집 ${guestPosts.length}건`, () => go({ more: 'guest' })],
            ['opens', 'tournament', '대회 찾기', '협회·오픈 대회 일정과 접수 마감', () => go({ more: 'opens' })],
            ['courts', 'courts', '코트 검색', '주변 공공·사설 테니스장과 예약 바로가기', () => go({ more: 'courts' })],
            ['levelup', 'ntrp', '원포인트 레슨', '짧은 레슨 영상 — 하단 [레벨업]', () => router.push('/(tabs)/levelup')],
            ['profile', 'members', '내 프로필', '이름 · 성별 · 부수 · 지역 · 구력', () => go({ more: 'profile' })],
          ].map(([k, icon, label, sub, onPress]) => (
            <Card key={k} style={{ marginTop: S.sm }} onPress={onPress}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Icon name={icon} size={20} color={C.green} />
                <View style={{ flex: 1 }}>
                  <Text style={F.bodyBold}>{label}</Text>
                  <Text style={[F.caption, { marginTop: 2 }]}>{sub}</Text>
                </View>
                <Icon name="forward" size={16} color={C.faint} />
              </View>
            </Card>
          ))}
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      {/* 헤더 */}
      <View style={{
        backgroundColor: C.surface, paddingTop: insets.top + 8, paddingBottom: 10,
        paddingHorizontal: S.lg, borderBottomWidth: 1, borderBottomColor: C.border,
      }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={F.h2} numberOfLines={1}>{club?.name || '테니스클럽'}</Text>
          {/* 내 이름을 누르면 내 프로필 */}
          <Pressable
            accessibilityRole="button" accessibilityLabel="내 프로필"
            hitSlop={8}
            onPress={() => router.push({ pathname: '/(tabs)/more', params: { open: 'profile', from: 'home' } })}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, opacity: pressed ? 0.6 : 1 })}>
            <Text style={{ fontSize: 12, color: C.sub }}>{meVal?.name}</Text>
            <Chip tone={roleTone(realRole)}>{realRole}</Chip>
          </Pressable>
        </View>

        {/* 보기 모드 — 앱 운영자에게만 보인다.

            원래 내가 두 화면(운영진/회원)을 번갈아 확인하려고 넣은 장치다.
            실제 클럽 운영진이 보면 "내가 지금 운영진인가 회원인가"를 헷갈리고,
            모드를 바꿔 둔 채 잊으면 "메뉴가 사라졌다"고 하게 된다.
            기능이 아니라 개발 도구이므로 앱 운영자에게만 남긴다. */}
        {realAppAdmin && realStaff && myViewModes.length > 1 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ flexDirection: 'row', gap: 6, marginTop: 10 }}
          >
            {myViewModes.map(({ key: v, label }) => (
              <Pressable key={label} onPress={() => { setViewMode(v); setVenueId(null); }}
                style={{
                  paddingHorizontal: 11, paddingVertical: 6, borderRadius: R.pill,
                  backgroundColor: viewMode === v ? C.green : C.fill,
                }}>
                <Text style={{ fontSize: 11.5, fontWeight: '600', color: viewMode === v ? '#fff' : C.sub }}>
                  {label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        )}
      </View>

      <ScrollView contentContainerStyle={{ padding: S.lg, paddingBottom: bottomPad }}>
        {/* 약관·방침 변경 안내 — 시행 7일 전부터(약관 제3조) */}
        <LegalNotice onOpen={() => router.push({ pathname: '/(tabs)/more', params: { open: 'legal', from: 'home' } })} />
        {/* 코트장 드롭다운 — 여기서 고른 코트가 일정·대진표까지 이어진다 */}
        {/* 받아 놓은 업데이트가 있을 때만 뜬다. 평소엔 아무것도 안 그린다 */}
        <UpdateBanner />

        {scopeVenues.length > 1 && (
          <View style={{ marginBottom: S.md, zIndex: 20 }}>
            <VenuePicker mineIds={meVal?.venueIds} venues={scopeVenues} value={venueId} onChange={setVenueId} />
            <Text style={[F.caption, { marginTop: 5 }]}>
              {venueId
                ? '아래 일정·대진표도 이 코트만 보여줍니다.'
                : '전체 코트 기준입니다. 일정·대진표를 누르면 코트를 고를 수 있습니다.'}
            </Text>
          </View>
        )}

        {/* ---------- 다음 모임 (시안의 Now Card) ----------

            시안에서 가장 값어치 있는 부분이다. 회원이 이 앱에서 하는
            일의 대부분은 "갈까 말까"에 한 번 답하는 것인데, 지금까지는
            모임을 눌러 들어가야 응답할 수 있었다. 화면을 열자마자
            누를 수 있게 한다.

            ⚠️ 시안에는 "14 / 16명 정원 · 잔여 2자리" 게이지가 있다.
               이 앱의 모임에는 정원 필드가 없다. 코트 수로 어림해 그리면
               그럴듯한 거짓 숫자가 되므로, 분모 없이 실제 응답 수만 적는다.
               정원을 정말 쓰려면 먼저 기능으로 만들어야 한다. */}
        <HeroCard onPress={meeting ? () => goMeeting(meeting) : undefined}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <HeroPill>
              {meeting ? `${ddayText} 모임` : '다음 모임'}
            </HeroPill>
            {w && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <Icon name="weather" size={16} color={C.lime} />
                <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 12.5, fontWeight: '600' }}>
                  {w.temp}° · 강수 {w.rain}%
                </Text>
              </View>
            )}
          </View>

          {meeting ? (
            <>
              <Text style={{
                color: '#fff', fontSize: 23, fontWeight: '800',
                marginTop: S.md, letterSpacing: -0.6, lineHeight: 30,
              }}>
                {/* 날짜를 알아볼 수 없으면 원래 글자를 그대로 — 「81월 0일()」처럼 깨진 숫자를 만들지 않는다 */}
                {isYmd(meeting.date)
                  ? `${Number(meeting.date.slice(5, 7))}월 ${Number(meeting.date.slice(8, 10))}일(${dowName(meeting.date)})`
                  : `날짜 확인 필요 (${String(meeting.date || '-')})`}
                {` ${meeting.time || ''}${meeting.endTime ? `~${meeting.endTime}` : ''}`}
              </Text>
              <Text style={{ color: 'rgba(255,255,255,0.68)', fontSize: 13, marginTop: 5, lineHeight: 19 }}>
                {!isTennis(meeting) ? `${kindInfo(meeting).icon} ${meeting.title || kindInfo(meeting).label} · ` : ''}
                {meeting.place || venueName(meeting.venueId) || '장소 미정'}
                {isTennis(meeting) && meeting.courts ? ` · ${meeting.courts}코트` : ''}
                {isTennis(meeting) && meeting.rounds ? ` · ${meeting.rounds}타임` : ''}
                {capOf(meeting) ? ` · 정원 ${capOf(meeting)}명` : ''}
              </Text>
              {myStatus(meeting, me).status === 'wait' && (
                <Text style={{ color: '#FCD34D', fontSize: 12.5, fontWeight: '800', marginTop: 4 }}>
                  {`정원이 차서 대기 ${myStatus(meeting, me).order}번 · 자리가 나면 자동으로 참석이 됩니다`}
                </Text>
              )}

              {/* 응답 현황 — 분모 없이, 있는 값만 */}
              <View style={{
                flexDirection: 'row', alignItems: 'center', gap: S.md,
                marginTop: S.lg, paddingTop: S.md,
                borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.12)',
              }}>
                <RsvpCount label="참석" value={yes} tone="lime" />
                <RsvpCount label="불참" value={noCount} />
                {unanswered > 0 && <RsvpCount label="미응답" value={unanswered} />}
              </View>

              {/* 1-탭 응답 */}
              {canRsvpSelf(meVal, meeting) ? (
                <View style={{ marginTop: S.lg }}>
                  <Text style={{ color: 'rgba(255,255,255,0.6)', fontSize: 11.5, fontWeight: '600', marginBottom: 7 }}>
                    내 참석 여부 — 누르면 바로 반영됩니다
                  </Text>
                  {(() => {
                    const lb = dlOf(meeting);
                    if (!lb) return null;
                    return (
                      <Text style={{
                        color: lb.passed ? 'rgba(255,255,255,0.5)' : lb.urgent ? '#FCA5A5' : '#FCD34D',
                        fontSize: 12.5, fontWeight: '800', marginBottom: 8,
                      }}>
                        ⏰ {lb.text}
                      </Text>
                    );
                  })()}
                  <RsvpRow
                    dark
                    value={myRsvp}
                    onPick={(v) => answer(meeting, v)}
                    options={[
                      { key: RSVP.YES, label: '참석', icon: 'check' },
                      { key: RSVP.NO, label: '불참', icon: 'close' },
                    ]}
                  />
                </View>
              ) : (
                !!rsvpBlockReason(meVal, meeting, venueName(meeting.venueId)) && (
                  <Text style={{ color: 'rgba(255,255,255,0.55)', fontSize: 11.5, marginTop: S.md, lineHeight: 17 }}>
                    {rsvpBlockReason(meVal, meeting, venueName(meeting.venueId))}
                  </Text>
                )
              )}

              <View style={{
                flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
                marginTop: S.lg, paddingTop: S.md,
                borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.12)',
              }}>
                <Text style={{ color: 'rgba(255,255,255,0.6)', fontSize: 12 }}>
                  {!isTennis(meeting) ? (meeting.costPerHead ? `1인 약 ${Number(meeting.costPerHead).toLocaleString()}원` : ' ')
                    : meeting.matches?.length
                      ? `대진 ${meeting.matches.length}경기 생성됨`
                      : '대진은 아직 짜이지 않았습니다'}
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Text style={{ color: C.lime, fontSize: 13, fontWeight: '700' }}>명단 확인</Text>
                  <Icon name="forward" size={14} color={C.lime} />
                </View>
              </View>
            </>
          ) : (
            <Text style={{ color: 'rgba(255,255,255,0.85)', marginTop: S.md, fontSize: 15, lineHeight: 22 }}>
              {isAdmin ? '예정된 모임이 없습니다.\n[일정]에서 새 모임을 만들어 보세요.' : '참여 예정인 모임이 없습니다.'}
            </Text>
          )}

          {w && w.rain >= 60 && isAdmin && meeting && (
            <View style={{
              marginTop: S.md, backgroundColor: 'rgba(220,38,38,0.18)', borderRadius: R.md,
              padding: S.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: S.sm,
            }}>
              <Text style={{ color: '#FCA5A5', fontSize: 12.5, flex: 1 }}>우천 예보 — 취소 여부를 정해 주세요</Text>
              <Btn small tone="danger" onPress={() => updateMeeting(clubId, meeting.id, { canceled: true })}>우천 취소</Btn>
            </View>
          )}
        </HeroCard>

        {/* 다가오는 대회 — 단발성이라 놓치기 쉽다. 다음 모임 바로 다음 자리 */}
        {/* 코트 예약 오픈 — 3일 안에 열리는 것(운영진만, src/lib/bookingOpen.js). 예약은 대신 하지 않는다 */}
        {realStaff && bookingSoon.length > 0 && (
          <Card style={{ marginTop: S.md, backgroundColor: C.infoBg }}>
            <Text style={[F.bodyBold, { color: C.info }]}>📣 곧 열리는 코트 예약</Text>
            {bookingSoon.map((o) => (
              <Pressable key={`${o.venue.id}_${o.ymd}_${o.time}_${o.forDate || ''}`}
                disabled={!o.url} onPress={() => Linking.openURL(o.url).catch(() => {})}
                style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8 }}>
                <Text style={{ flex: 1, fontSize: 13, color: C.text }}>
                  {`${o.venue.name} · ${Number(o.ymd.slice(5, 7))}/${Number(o.ymd.slice(8, 10))} ${o.time}${o.forDate ? ` (${Number(o.forDate.slice(5, 7))}/${Number(o.forDate.slice(8, 10))} 이용분)` : ''}`}
                </Text>
                {!!o.url && <Text style={{ fontSize: 12.5, fontWeight: '800', color: C.info }}>예약 페이지 ›</Text>}
              </Pressable>
            ))}
          </Card>
        )}

        {upcomingTournaments.length > 0 && (
          <>
            <SectionTitle right={<Chip tone="outline">{upcomingTournaments.length}건</Chip>}>
              다가오는 대회
            </SectionTitle>
            {upcomingTournaments.map((t) => (
              <Card key={t.id} style={{ marginBottom: S.sm }}
                onPress={() => go({ more: 'tournament' })}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <View style={{
                    width: 38, height: 38, borderRadius: R.md, backgroundColor: C.greenSoft,
                    alignItems: 'center', justifyContent: 'center',
                  }}>
                    <Icon name="tournament" size={19} color={C.green} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={F.bodyBold} numberOfLines={1}>{t.name || '클럽 대회'}</Text>
                    <Text style={[F.caption, { marginTop: 2 }]}>
                      {t.date || '날짜 미정'}
                      {t.date ? ` (${dowName(t.date)})` : ''}
                      {t.courts ? ` · ${t.courts}면` : ''}
                      {t.roster?.length ? ` · ${t.roster.length}명` : ''}
                    </Text>
                  </View>
                  <Icon name="forward" size={16} color={C.faint} />
                </View>
              </Card>
            ))}
          </>
        )}

        {/* 바로가기 — 매일 쓰는 4개만. 시안의 2×2 타일 */}
        <View style={{ flexDirection: 'row', gap: S.sm, marginTop: S.lg }}>
          {QUICK.slice(0, 2).map(([key, label, target]) => (
            <QuickTile key={key} icon={key} label={label} sub={quickSub(key)}
              onPress={() => (typeof target === 'string' ? goScoped(target) : go(target))} />
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: S.sm, marginTop: S.sm }}>
          {QUICK.slice(2).map(([key, label, target]) => (
            <QuickTile key={key} icon={key} label={label} sub={quickSub(key)}
              onPress={() => (typeof target === 'string' ? goScoped(target) : go(target))} />
          ))}
        </View>


        {/* 클럽 운영 — 예전에는 [더보기]로 넘기는 입구 하나였는데, 한 번 더
           들어가야 해서 손이 많이 갔다. 위 바로가기처럼 아이콘을 직접 펼친다. */}
        {isAdmin && (
          <>
            <SectionTitle>클럽 운영</SectionTitle>
            <Card style={{ paddingVertical: S.lg }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                {MANAGE.filter(([, , , gate]) => gate !== 'fees' || seeFees)
                  .map(([key, label, target]) => (
                    <IconTile
                      key={key} icon={key} label={label} width="25%"
                      badge={key === 'joinreq' ? pendingJoins : 0}
                      onPress={() => go({ more: target })}
                    />
                  ))}
              </View>
              <Pressable
                onPress={() => router.push({
                  pathname: '/(tabs)/more', params: { open: 'manage', from: 'home' },
                })}
                style={({ pressed }) => ({ marginTop: S.md, opacity: pressed ? 0.6 : 1 })}>
                <Text style={{ fontSize: 11.5, color: C.green, fontWeight: '600' }}>
                  설정 · 초대 · 코트장 관리는 더보기에서 →
                </Text>
              </Pressable>
            </Card>
          </>
        )}

        {/* 예정 일정 — 회원도 여기서 참석 여부를 바로 정한다.

           예전에는 운영진에게만 목록을 보여 줬다. 회원은 일정을 보려면
           일정 탭으로, 참석 체크하러 또 들어가야 했다.
           홈에서 다 끝나야 한다:
             참석 확정 → 초록 강조
             불참     → 흐리게
             아직 응답 없음 → 그 자리에서 [참석] / [불참] 버튼 */}
        {visible.length > 0 && (
          <>
            <SectionTitle right={<Chip tone="outline">{visible.length}건</Chip>}>
              {seeAllVenues ? '예정 일정 · 전체 코트' : mode === 'lead' ? '예정 일정 · 담당 코트' : '내 예정 일정'}
            </SectionTitle>
            <Card style={{ paddingVertical: 4 }}>
              {homeList.map((m, i) => {
                /* 참석 수 = 저장 참석 + 자동 승격된 대기자 + 게스트(meetingKind.effectiveState) */
                const cnt = effectiveState(m).going;
                // 단식 모임은 코트당 2명이 정원이다 · 테니스가 아니면 정원(없으면 충분으로 본다)
                const per = m.playMode === 'singles' ? 2 : 4;
                const enough = isTennis(m) ? cnt >= (m.courts || 1) * per : (capOf(m) ? cnt >= capOf(m) : true);
                const mst = myStatus(m, me).status;
                /* ⚠️ 예전에 저장된 '미정'은 "아직 안 정한 것"으로 본다.
                   그래야 [참석]/[불참] 버튼이 다시 나와서 고칠 수 있다.
                   답한 것으로 두면 미정인 채로 영영 갇힌다. */
                const saved = m.rsvp?.[me];
                const mine = isAnswered(saved) ? saved : undefined;
                const going = mine === RSVP.YES || mst === 'promoted';
                const notGoing = mine === RSVP.NO;
                return (
                  <View key={m.id} style={{
                    borderTopWidth: i ? 1 : 0, borderTopColor: C.border,
                    backgroundColor: going ? C.greenSoft : 'transparent',
                    borderRadius: going ? R.md : 0,
                    marginTop: i ? 0 : 0,
                  }}>
                    {/* 불참이면 일정 정보만 흐리게 한다. 아래 [참석으로] 버튼까지
                       흐리면 "눌러도 안 되는 것"으로 보여서 아무도 안 누른다
                       (앱 주인이 겪음). */}
                    <Pressable
                      onPress={() => goMeeting(m)}
                      style={({ pressed }) => ({
                        flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
                        paddingVertical: 11, paddingHorizontal: going ? 10 : 0,
                        opacity: pressed ? 0.6 : notGoing ? 0.45 : 1,
                      })}>
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Text style={[F.bodyBold, going && { color: C.green }]}>
                            {!isTennis(m) ? `${kindInfo(m).icon} ` : ''}
                            {m.date.slice(5).replace('-', '.')} ({dowName(m.date)}) {m.time}{m.endTime ? `~${m.endTime}` : ''}
                          </Text>
                          {going && <Chip tone="green">참석</Chip>}
                          {mst === 'wait' && <Chip tone="warn">{`대기 ${myStatus(m, me).order}번`}</Chip>}
                          {notGoing && <Chip tone="outline">불참</Chip>}
                        </View>
                        <Text style={[F.caption, { marginTop: 2 }]}>
                          {isTennis(m)
                            ? `${m.place || venueName(m.venueId) || '장소 미정'} · ${m.courts}면 · ${m.rounds}타임${m.matches?.length ? ' · 대진 완료' : ''}`
                            : `${m.title || kindInfo(m).label} · ${m.place || '장소 미정'}`}
                        </Text>
                        {/* 투표 마감 — 아직 답하지 않았으면 진하게 */}
                        {(() => {
                          const lb = dlOf(m);
                          if (!lb || !canRsvpSelf(meVal, m) || (lb.passed && mine !== undefined)) return null;
                          return (
                            <Text style={{
                              fontSize: 11.5, marginTop: 3, fontWeight: mine === undefined ? '800' : '600',
                              color: lb.passed ? C.faint : mine === undefined ? (lb.urgent ? '#B91C1C' : '#B45309') : C.sub,
                            }}>
                              {lb.text}
                            </Text>
                          );
                        })()}
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Chip tone={enough ? 'soft' : 'warn'}>참석 {cnt}</Chip>
                        <Icon name="forward" size={14} color={C.faint} />
                      </View>
                    </Pressable>

                    {/* 아직 정하지 않았으면 여기서 바로 정한다.
                       단, 내가 속한 코트장의 모임에서만 — 운영진은 모든 코트를
                       보지만 안 나가는 코트에 참석을 넣으면 그 대진에 잡힌다. */}
                    {mine === undefined && canRsvpSelf(meVal, m) && (
                      <View style={{ flexDirection: 'row', gap: 6, paddingBottom: 11 }}>
                        <Btn small onPress={() => answer(m, RSVP.YES)}>참석</Btn>
                        <Btn small tone="ghost" onPress={() => answer(m, RSVP.NO)}>불참</Btn>
                      </View>
                    )}
                    {!canRsvpSelf(meVal, m) && mine === undefined && (
                      <Text style={{ fontSize: 10.5, color: C.faint, paddingBottom: 10 }}>
                        {rsvpBlockReason(meVal, m, venueName(m.venueId))}
                      </Text>
                    )}
                    {/* 이미 정했어도 바꿀 수 있다.

                       ⚠️ 예전에는 흐린 글씨 한 줄이었다. 눌리는 것인 줄
                          아무도 몰랐다 — 회색 작은 글씨는 안내문처럼
                          보인다. 참석을 바꾸는 일은 자주 있고, 못 바꾸면
                          당일에 인원이 어긋난다. 버튼으로 만든다.
                          두 선택지를 다 보여 줘서 지금 무엇으로 되어
                          있는지도 같이 알 수 있게 한다. */}
                    {mine !== undefined && canRsvpSelf(meVal, m) && (
                      <View style={{ flexDirection: 'row', gap: 6, paddingBottom: 11 }}>
                        {/* 불참 상태에서 할 수 있는 일은 "참석으로 바꾸기" 하나다 —
                           그 버튼을 초록으로 채워 눈에 띄게 한다 */}
                        <Btn small
                          tone={going || notGoing ? 'primary' : 'ghost'}
                          onPress={() => answer(m, RSVP.YES)}>
                          {going ? '참석 중' : notGoing ? '참석으로 바꾸기' : '참석으로'}
                        </Btn>
                        <Btn small
                          tone="ghost"
                          onPress={() => answer(m, RSVP.NO)}>
                          {notGoing ? '불참 중' : '불참으로'}
                        </Btn>
                      </View>
                    )}
                  </View>
                );
              })}

              {/* 가까운 것만 홈에 둔다 — 나머지는 일정 탭이 제자리다 */}
              {moreCount > 0 && (
                <Pressable
                  onPress={() => router.push('/(tabs)/schedule')}
                  style={{ paddingVertical: 11, alignItems: 'center' }}>
                  <Text style={{ fontSize: 12, color: C.green, fontWeight: '700' }}>
                    일정 {moreCount}건 더 보기 →
                  </Text>
                </Pressable>
              )}
            </Card>
          </>
        )}

        {/* 회원/리드: 내 코트 안내 */}
        {!seeAllVenues && (
          <>
            <SectionTitle>{mode === 'lead' ? '내가 담당하는 코트' : '내 정기 운동 그룹'}</SectionTitle>
            <Card>
              {scopeVenues.length ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {scopeVenues.map((v) => <Chip key={v.id} tone="soft">{v.name} {v.startTime}</Chip>)}
                </View>
              ) : (
                <Text style={{ fontSize: 12.5, color: C.sub, lineHeight: 19 }}>
                  아직 지정된 그룹이 없습니다. 운영진이 {screenRef('members')}에서 소속 코트장을 지정하면
                  그 그룹의 일정만 표시됩니다.
                </Text>
              )}
            </Card>
          </>
        )}

        {/* 내 기록 */}
        {myStat?.games > 0 && (
          <>
            {/* 홈은 최근 1년치 모임만 들고 있다(useClub 의 창).
               "내 기록"이라고만 적으면 통산 기록으로 읽힌다. 랭킹 화면에서
               [전체 불러오기]를 누르면 통산이 나온다. */}
            <SectionTitle
              hint={`최근 ${WINDOW_MONTHS}개월 기준 · 통산은 [내 기록·랭킹]에서`}
              right={<Chip tone="outline" onPress={() => router.push('/(tabs)/rank')}>자세히</Chip>}>
              내 기록
            </SectionTitle>
            <Card>
              <View style={{ flexDirection: 'row', gap: S.sm }}>
                <StatTile value={myStat.games} label="총 경기수" />
                <StatTile value={`${myStat.wins}승 ${Math.max(0, myStat.games - myStat.wins)}패`} label="승 / 패" />
                <StatTile tone="soft"
                  value={`${Math.round((myStat.wins / myStat.games) * 100)}%`} label="승률" />
              </View>
              {/* ⚠️ 시안에는 "최고 승률 파트너 · 케미 85%" 줄이 있다.
                  파트너 궁합을 계산하는 기능이 이 앱에 없다. 숫자를
                  지어내지 않고 줄 자체를 빼 둔다. 만들면 그때 넣는다. */}
            </Card>
          </>
        )}

        {/* 공지 */}
        <SectionTitle right={<Chip tone="outline" onPress={() => go({ more: 'board' })}>전체</Chip>}>
          공지사항
        </SectionTitle>
        {posts.filter((p) => p.type === 'notice').slice(0, 2).map((p) => (
          <Card key={p.id} style={{ marginBottom: S.sm }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              {p.pinned && <Chip tone="soft">고정</Chip>}
              <Text style={F.bodyBold} numberOfLines={1}>{p.title}</Text>
            </View>
            <Text numberOfLines={2} style={{ color: C.sub, fontSize: 12.5, marginTop: 5, lineHeight: 18 }}>{p.body}</Text>
          </Card>
        ))}
        {posts.filter((p) => p.type === 'notice').length === 0 && (
          <Card><Text style={{ fontSize: 12, color: C.faint }}>등록된 공지가 없습니다.</Text></Card>
        )}

        {/* 광고 */}
        <AdBanner ads={ads} slot={AD_SLOTS.HOME} />
      </ScrollView>
    </View>
  );
}

/** 히어로 안의 응답 숫자 한 칸 */
const RsvpCount = ({ label, value, tone }) => (
  <View>
    <Text style={{
      fontSize: 19, fontWeight: '800', letterSpacing: -0.5,
      color: tone === 'lime' ? C.lime : '#fff',
    }}>{value}</Text>
    <Text style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)', marginTop: 1 }}>{label}</Text>
  </View>
);
