/* 더보기 허브 — 메뉴 진입 + 초대/가입신청/새 클럽/로그아웃
   회비·대진설정 등 운영 메뉴는 운영진에게만 보입니다.
   서브화면을 열면 안드로이드 뒤로가기와 화면 안 [‹ 뒤로] 가 같은 동작을 합니다. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, Pressable, Alert } from 'react-native';
import { useRouter, useLocalSearchParams, useNavigation } from 'expo-router';
import { useApp } from '../_layout';
import { useBottomPad } from '../../src/hooks/useBottomPad';
import { useClub } from '../../src/hooks/useClub';
import { useBackHandler } from '../../src/hooks/useBackHandler';
import { computeStats } from '../../src/lib/matchmaking';
import { logout, getMyProfile } from '../../src/lib/auth';
import {
  subJoinRequests, subFeeAliases, subDunningLog, subExpenses,
  subHandoverHistory, loadAllFees, subFeeClaims, subDuesPools, tryAutoConfirm,
} from '../../src/lib/firestore';
import { JOIN_STATUS, normalizeRole, SCREEN, VIEW_MODES } from '../../src/lib/constants';
import { feeRule } from '../../src/lib/scope';
import { Board, Guest, Courts } from '../../src/components/MoreScreens';
import { Members } from '../../src/components/MembersScreen';
import { Reconcile } from '../../src/components/ReconcileScreen';
import { Dunning } from '../../src/components/DunningScreen';
import { FeeManage } from '../../src/components/FeeManageScreen';
import { Settlement } from '../../src/components/SettlementScreen';
import { Handover } from '../../src/components/HandoverScreen';
import { MyFees } from '../../src/components/MyFeesScreen';
import { Ntrp } from '../../src/components/NtrpScreen';
import { Tournaments } from '../../src/components/TournamentScreen';
import { Attendance } from '../../src/components/AttendanceScreen';
import { Pairs } from '../../src/components/PairsScreen';
import { ClubSettings } from '../../src/components/ClubSettingsScreen';
import { Venues } from '../../src/components/VenuesScreen';
import { breadcrumb } from '../../src/lib/crashReport';
import { MatchConfig } from '../../src/components/MatchConfigScreen';
import { JoinRequests } from '../../src/components/JoinRequestsScreen';
import { Invite } from '../../src/components/InviteScreen';
import { Polls } from '../../src/components/PollScreen';
import { ClubMatchScreen } from '../../src/components/ClubMatchScreen';
import { OpenTournaments } from '../../src/components/OpenTournamentsScreen';
import { CoachReviewScreen } from '../../src/components/CoachReviewScreen';
import { UpdateStatus } from '../../src/components/UpdateStatus';
import { SocialStatus } from '../../src/components/SocialStatus';
import { NotifyStatus } from '../../src/components/NotifyStatus';
import { DeleteAccount } from '../../src/components/DeleteAccountScreen';
import { AppOps } from '../../src/components/AppOpsScreen';
import { Legal } from '../../src/components/LegalScreen';
import { Profile } from '../../src/components/ProfileScreen';
import { GradeAssign } from '../../src/components/GradeAssignScreen';
import { ScreenHeader } from '../../src/components/ScreenHeader';
import { Card, SectionTitle, Chip, Btn, ListRow, Badge } from '../../src/components/ui';
import { C, F } from '../../src/lib/theme';
import { successionPlan, successionText } from '../../src/lib/accountDelete';
import { paySettings } from '../../src/lib/pay';

/* 어디서 들어왔는지(from) → 뒤로가기가 갈 곳.
   진입점을 새로 만들 때 여기에 한 줄만 추가하면 된다. */
const FROM_ROUTES = {
  home: '/(tabs)',
  match: '/(tabs)/match',
  schedule: '/(tabs)/schedule',
  rank: '/(tabs)/rank',
};
const FROM_LABELS = {
  home: '홈', match: '대진', schedule: '일정', rank: '랭킹',
};

/* 메뉴 분류 — [키, 아이콘, 라벨, 부제, 권한]

   분류 기준은 "누구의 것인가"다.
     내 활동   나 개인의 기록·회비. 남과 공유되지 않는다.
     클럽 활동 회원이 함께 보는 것 — 대회·공지·게시판·회원 명단
     찾아보기  클럽 밖을 보는 것 — 게스트 모집(공개 게시판)·코트 검색
     클럽 운영 운영진만. 회비·지출은 여기 하나로 모았다(일회성 정산 포함).

   예전에는 '경기·기록'에 내 회비·정산·회원·코트 검색이 섞여 있었다.
   성격이 다 달라서 어디를 눌러야 할지 알 수 없었다. */
const MENU_GROUPS = [
  {
    title: '내 활동',
    staffOnly: false,
    items: [
      ['profile', 'members', SCREEN.profile, '이름 · 성별 · 부수 · 지역 · 구력 보기와 고치기'],
      ['legal', 'settings', SCREEN.legal, '이용약관 · 개인정보처리방침'],
      ['myfees', 'fees', SCREEN.myfees, '납부 현황 확인 · 기록이 다르면 문의'],
      ['rank', 'rank', SCREEN.rank, null],
      ['ntrp', 'ntrp', SCREEN.ntrp, null],
    ],
  },
  {
    title: '클럽 활동',
    staffOnly: false,
    items: [
      ['tournament', 'tournament', SCREEN.tournament, 'KDK · 청백전 · 클럽 내 대회'],
      ['clubmatch', 'tournament', SCREEN.clubmatch, '상대 클럽을 검색해 초대하고 함께 진행'],
      ['polls', 'polls', SCREEN.polls, '회식·대회 참가 의사를 물어보세요'],
      ['board', 'board', SCREEN.board, '공지·자유 + 코트 양도·멤버 모집(다른 클럽도 봅니다)'],
      ['members', 'members', SCREEN.members, null],
    ],
  },
  {
    title: '찾아보기',
    staffOnly: false,
    items: [
      ['guest', 'guest', SCREEN.guest, '모든 클럽이 함께 보는 공개 게시판'],
      ['courts', 'courts', SCREEN.courts, '주변 공공·사설 테니스장 찾기'],
      /* 코치 찾기는 하단 「레벨업」 탭으로 옮겼다(원포인트 · 용품 · 코치).
         레슨 영상을 보다 "이거 안 되는데" 하는 순간 바로 옆에 있어야
         이어진다. 더보기 깊숙이 두면 그 순간에 아무도 못 찾는다. */
      ['opens', 'tournament', SCREEN.opens, '협회·지자체·기업이 여는 큰 대회'],
    ],
  },
  {
    /* 앱 운영자 전용. 클럽 운영진과는 다른 권한이라 묶음을 따로 둔다 —
       클럽 회장이 코치 광고비 장부를 볼 이유가 없다. */
    title: '앱 운영',
    appAdminOnly: true,
    items: [
      ['coachreview', 'ntrp', SCREEN.coachreview, '영상 승인 · 광고비 청구·수납'],
      ['appops', 'settings', SCREEN.appops, '앱 운영자 인수인계 · 클럽 검색 노출'],
    ],
  },
  {
    title: '클럽 운영',
    staffOnly: true,
    items: [
      ['joinreq', 'joinreq', SCREEN.joinreq, '검색으로 들어온 신청을 승인'],
      ['invite', 'invite', SCREEN.invite, '초대코드·링크 보내기'],
      ['grades', 'ntrp', SCREEN.grades, '부수(1부~) · 조(A~)를 회원별로 매기기'],
      ['attendance', 'attendance', SCREEN.attendance, null],
      ['feemgmt', 'fees', SCREEN.feemgmt, '회비 현황 · 납부 체크 · 지출 · 일회성 정산', 'fees'],
      ['reconcile', 'fees', SCREEN.reconcile, '거래내역 붙여넣기 → 자동 확인', 'fees'],
      ['settlement', 'rank', SCREEN.settlement, '총회 자료 자동 생성', 'fees'],
      ['handover', 'members', SCREEN.handover, '권한만 넘기면 기록은 남습니다', 'fees'],
      ['venues', 'venues', SCREEN.venues, '우리 클럽이 정기적으로 쓰는 코트'],
      ['pairs', 'pairs', SCREEN.pairs, null],
      ['matchcfg', 'matchcfg', SCREEN.matchcfg, null],
      ['settings', 'settings', SCREEN.settings, null],
    ],
  },
];

/** 서브화면 제목 검색용 평탄화 */
const MENU_FLAT = MENU_GROUPS.flatMap((g) => g.items.map(([k, , label]) => [k, label]));

/* 클럽 없이도 쓰는 메뉴 — 클럽 가입·생성 없이도 기본 화면은 열려야 한다(앱 주인).
   예전엔 클럽이 없으면 더보기가 「클럽 찾아 가입 신청」 한 장뿐이라, 홈·일정에서
   [대회 찾기]·[게스트 모집]을 눌러도 그 장으로 와 버렸다. */
const CLUBLESS_GROUPS = [
  {
    title: '내 활동',
    items: [
      ['profile', 'members', SCREEN.profile, '이름 · 성별 · 부수 · 지역 · 구력 보기와 고치기'],
      ['legal', 'settings', SCREEN.legal, '이용약관 · 개인정보처리방침'],
    ],
  },
  {
    title: '찾아보기',
    items: [
      ['opens', 'tournament', SCREEN.opens, '협회·지자체·기업이 여는 큰 대회'],
      ['guest', 'guest', SCREEN.guest, '다른 클럽 모임에 게스트로 신청'],
      ['courts', 'courts', SCREEN.courts, '주변 공공·사설 테니스장 찾기'],
    ],
  },
];
const CLUBLESS_KEYS = ['profile', 'legal', 'opens', 'guest', 'courts', 'deleteaccount'];

export default function More() {
  const { clubId, me, viewMode, isAppAdmin, resetOnboarding, openOnboarding } = useApp();
  const bottomPad = useBottomPad();
  const router = useRouter();
  const params = useLocalSearchParams();
  const navigation = useNavigation();
  const [sub, setSub] = useState(null);

  /* 홈에서 바로 들어온 경우(예: 홈 → 게시판) 해당 화면을 연다. 'manage' 는 루트 목록.

     open 값은 한 번 쓰고 즉시 비운다. 남겨 두면
       (1) 탭을 떠났다 돌아와도 그 화면이 계속 열려 있고,
       (2) 같은 화면을 다시 열려 해도 값이 안 바뀌어 effect 가 안 돈다. */
  /* 어디서 이 화면을 열었는가. 뒤로가기가 갈 곳을 정한다.
     홈의 [회원]을 눌러 들어왔으면 뒤로가기는 홈으로 가야 한다.
     더보기 목록으로 돌아가면 "누른 적 없는 화면"으로 가는 셈이라 어색하다. */
  const [cameFrom, setCameFrom] = useState(null);
  /* 서브화면 안에서 연 서브화면(내 프로필 → 계정 삭제·NTRP) — 뒤로가기는 그 화면으로 */
  const [subParent, setSubParent] = useState(null);
  const openFrom = (parent) => (k) => { setSubParent(parent); setSub(k); };
  /* 일정에서 클럽 대회로 올 때 — 바로 개설(create=1) 또는 그 대회(tid) */
  const [tourStart, setTourStart] = useState({ create: false, id: null, n: 0 });
  /* 화면을 바꾸면 맨 위부터 — 앞 화면에서 내려 둔 스크롤이 남아 새 화면이 맨 아래로 열리던 문제
     (일정 [＋ 새 모임 › 클럽 대회]로 오면 대회 개설 화면이 맨 아래에서 열렸다) */
  const scrollRef = useRef(null);
  const scrollTop = () => scrollRef.current?.scrollTo?.({ y: 0, animated: false });
  useEffect(() => { scrollTop(); }, [sub, tourStart.n]);
  /* 동작 기록 — 더보기 안의 어느 화면을 열었나(하얀 화면 추적, lib/crashReport.js) */
  useEffect(() => { breadcrumb(`더보기 ${sub || '목록'}`); }, [sub]);

  useEffect(() => {
    if (!params?.open) return;
    const k = String(params.open);
    setSub(k === 'manage' ? null : k);
    setSubParent(null);
    setCameFrom(params?.from ? String(params.from) : null);
    if (k === 'tournament') {
      setTourStart((x) => ({ create: String(params?.create || '') === '1', id: params?.tid ? String(params.tid) : null, n: x.n + 1 }));
    }
    router.setParams({ open: '', from: '', create: '', tid: '' });
  }, [params?.open]);

  /* 하단 [더보기] 탭을 누르면 언제나 메뉴 목록으로 — 마지막으로 봤던
     서브화면(게시판 등)이 열리면 "더보기를 눌렀는데 게시판이 뜬다"가 된다. */
  useEffect(() => navigation.addListener?.('tabPress', () => {
    setSub(null);
    setSubParent(null);
    setCameFrom(null);
    router.setParams({ open: '', from: '' });
  }), [navigation]);
  const [feeMonth, setFeeMonth] = useState(new Date().toISOString().slice(0, 7));
  /* 회비를 코트장마다 걷는 클럽에서 지금 보고 있는 청구 단위.
     null = 전체 한 몫. 코트장을 안 쓰는 클럽은 이 값이 계속 null 이라
     읽는 문서 이름도 예전과 똑같다(scope.feeDocKey). */
  const [feeScopeId, setFeeScopeId] = useState(null);
  const [toast, setToast] = useState(null);
  const [pendingCount, setPendingCount] = useState(0);
  /* 총무 도구용 자료 — 회비 메뉴를 볼 수 있는 사람만 구독한다 */
  const [feeAliases, setFeeAliases] = useState({});
  const [dunningLog, setDunningLog] = useState({});
  const [expenses, setExpenses] = useState([]);
  const [allFees, setAllFees] = useState([]);
  const [handoverLog, setHandoverLog] = useState([]);
  const [feeClaims, setFeeClaims] = useState([]);
  const [duesPools, setDuesPools] = useState([]);
  const flash = (m) => { setToast(m); setTimeout(() => setToast(null), 2200); };

  const {
    club, members, meetings, posts, publicPosts, guestPosts, courts, fee, pairs, tournaments,
    venues, matchConfig, rules, polls, meVal, isAdmin, canAppoint, nameOf, realRole,
    seeFees, seeAllVenues, myLeadVenues,
  } = useClub(clubId, me, { feeMonth, feeScopeId, viewMode });
  const { stats } = useMemo(() => computeStats(members, meetings), [members, meetings]);

  /* 클럽이 없을 때의 내 정보 — 클럽 회원 문서가 없으니 계정(users) 문서에서 읽는다.
     프로필을 고치고 돌아오면 다시 읽는다(sub 가 바뀔 때). */
  const [myProf, setMyProf] = useState(null);
  useEffect(() => {
    if (clubId || !me) return;
    getMyProfile(me).then(setMyProf).catch(() => setMyProf(null));
  }, [clubId, me, sub, toast]);   // toast — 프로필을 저장하면 안내가 뜨므로 그때 다시 읽는다
  const meLite = meVal || (myProf ? { id: me, ...myProf } : null);

  /* 대기 중인 가입 신청 건수 — 메뉴에 배지로 표시 */
  useEffect(() => {
    if (!clubId || !isAdmin) { setPendingCount(0); return undefined; }
    const unsub = subJoinRequests(clubId, (list) =>
      setPendingCount(list.filter((r) => r.status === JOIN_STATUS.PENDING).length));
    return () => unsub && unsub();
  }, [clubId, isAdmin]);

  /* 총무 도구 자료 구독 — 권한 없는 사람은 아예 읽지 않는다(규칙에서도 막힌다) */
  useEffect(() => {
    if (!clubId || !seeFees) {
      setFeeAliases({}); setDunningLog({}); setExpenses([]); setAllFees([]); setFeeClaims([]);
      return undefined;
    }
    const u1 = subFeeAliases(clubId, setFeeAliases);
    const u2 = subDunningLog(clubId, setDunningLog);
    const u3 = subExpenses(clubId, setExpenses);
    const u4 = subFeeClaims(clubId, setFeeClaims);
    loadAllFees(clubId).then(setAllFees).catch(() => setAllFees([]));
    return () => { u1 && u1(); u2 && u2(); u3 && u3(); u4 && u4(); };
  }, [clubId, seeFees]);

  /* 링크를 타고 간 납부 신고는 총무 승인 없이 자동 확정(2026-12-24, payReport.autoDecision).
     금액·계좌가 다르면 확정하지 않고 총무 확인으로 남긴다. 서버 함수가 배포되면 서버가 먼저 처리하고,
     그 전에는 회장·총무 앱이 이 목록을 받는 순간 처리한다. */
  const autoBusy = useRef(new Set());
  useEffect(() => {
    if (!clubId || !seeFees || !feeClaims.length) return;
    const account = paySettings(club?.settings).account;
    feeClaims
      .filter((c) => c.kind === 'paid' && c.linked && !c.resolved && !c.autoChecked)
      .forEach((c) => {
        const k = `${c.memberId}_${c.period}`;
        if (autoBusy.current.has(k)) return;
        autoBusy.current.add(k);
        tryAutoConfirm(clubId, c, account).catch(() => autoBusy.current.delete(k));
      });
  }, [feeClaims, clubId, seeFees, club?.settings]);

  useEffect(() => {
    if (!clubId) return undefined;
    return subHandoverHistory(clubId, setHandoverLog);
  }, [clubId]);

  /* 일회성 정산은 참여자 본인도 자기 몫을 알아야 하므로 회원 전체가 구독한다 */
  useEffect(() => {
    if (!clubId) return undefined;
    return subDuesPools(clubId, setDuesPools);
  }, [clubId]);

  /* 뒤로가기 — 들어온 곳으로 돌려보낸다.
     홈에서 왔으면 홈으로, 더보기 목록에서 열었으면 목록으로. */
  /* 들어온 곳으로 돌려보낸다.

     from 에 어느 탭에서 왔는지가 담겨 온다. 예전에는 'home' 만 처리해서
     대진 화면에서 [게스트 모집]으로 들어오면 뒤로가기가 더보기 목록으로
     갔다 — 가 본 적 없는 화면이라 어색하다.
     새 진입점을 만들 때 from 만 붙이면 뒤로가기는 자동으로 맞는다. */
  const goBack = () => {
    if (subParent) { setSub(subParent); setSubParent(null); return; }
    setSub(null);
    if (!cameFrom) return;              // 더보기 목록에서 열었으면 목록으로
    setCameFrom(null);
    router.replace(FROM_ROUTES[cameFrom] || '/(tabs)');
  };
  useBackHandler(() => {
    if (sub) { goBack(); return true; }
    return false; // 최상위에서는 OS 기본 동작(앱 종료)
  });

  const title = MENU_FLAT.find(([k]) => k === sub)?.[1] || '더보기';

  const renderSub = () => {
    switch (sub) {
      /* 대회 등록·[지금 찾기]는 앱 관리자만. 역할 미리보기 중이면 isAppAdmin 이 이미 false(_layout) */
      case 'opens': return <OpenTournaments me={me} flash={flash} isAppAdmin={!!isAppAdmin} />;
      case 'tournament': return (
        <Tournaments key={`tour-${tourStart.n}`} {...{ clubId, members, venues, tournaments, isAdmin, me, meVal, flash }}
          startCreate={tourStart.create} startOpenId={tourStart.id} onScreenChange={scrollTop} />
      );
      case 'clubmatch': return (
        <ClubMatchScreen
          {...{ clubId, me, members, isAdmin, flash }}
          clubName={club?.name || ''}
        />
      );
      case 'ntrp': return <Ntrp {...{ clubId, members, me, meVal, isAdmin, flash }} />;
      case 'attendance': return <Attendance {...{ clubId, members, meetings, isAdmin, flash, venues, meVal }} />;
      case 'pairs': return <Pairs {...{ clubId, members, pairs, isAdmin, flash }} />;
      case 'settings': return (
        <ClubSettings
          {...{ clubId, club, venues, members, isAdmin, flash }}
          onOpenVenues={() => setSub('venues')}
          onOpenMatchConfig={() => setSub('matchcfg')}
        />
      );
      case 'venues': return <Venues {...{ clubId, club, venues, members, isAdmin, flash }} />;
      case 'matchcfg': return <MatchConfig {...{ clubId, matchConfig, rules, isAdmin, flash }} />;
      case 'myfees': return <MyFees {...{ clubId, club, me, meVal, flash }} />;
      case 'reconcile': return (
        <Reconcile {...{
          clubId, club, members, fee, periodKey: feeMonth, aliases: feeAliases, flash,
          /* 코트장마다 걷는 클럽이면 지금 보고 있는 단위의 금액을 쓴다.
             클럽 기본값을 쓰면 2만원 코트에서 3만원으로 대사하게 된다. */
          amount: fee.amount || feeRule(club, venues.find((v) => v.id === feeScopeId)).amount,
        }} />
      );
      case 'dunning': return (
        <Dunning {...{
          clubId, club, members, fee, periodKey: feeMonth, sentLog: dunningLog, flash,
          isAdmin: seeFees, claims: feeClaims,
          venues, scopeId: feeScopeId, setScopeId: setFeeScopeId, me,
        }} />
      );
      /* 회비 관리 — 현황판 + 회비 미납 관리 + 회비 지출 관리 (+ 일회성 정산).
         예전 [회비·지출] 화면(fees)도 같은 화면으로 연다. */
      case 'fees':
      case 'feemgmt': return (
        <FeeManage {...{
          clubId, club, members, venues, feeMonth, setFeeMonth,
          scopeId: feeScopeId, setScopeId: setFeeScopeId,
          isAdmin, seeFees, seeAllVenues, myLeadVenues, expenses, pools: duesPools,
          sentLog: dunningLog, claims: feeClaims, me, flash,
        }} />
      );
      case 'settlement': return (
        <Settlement {...{ clubId, club, members, expenses, flash, isAdmin: seeFees }} />
      );
      case 'handover': return (
        <Handover {...{
          clubId, club, members, meetings, fees: allFees, history: handoverLog,
          canAppoint, me, flash,
        }} />
      );
      case 'board': return <Board {...{ clubId, club, posts, publicPosts, meVal, me, isAdmin, flash }} />;
      case 'guest': return (
        <Guest {...{
          clubId, club, guestPosts, meetings, venues, me, meVal: meLite, isAdmin, flash,
          draft: params?.draftMeetingId ? {
            meetingId: String(params.draftMeetingId),
            needM: Number(params.draftNeedM) || 0,
            needF: Number(params.draftNeedF) || 0,
            text: String(params.draftText || ''),
          } : null,
        }} />
      );
      case 'courts': return <Courts {...{ clubId, courts, me, isAdmin, flash }} />;
      case 'coachreview': return <CoachReviewScreen {...{ uid: me, flash }} />;
      case 'appops': return <AppOps {...{ me, flash }} />;
      case 'grades': return <GradeAssign {...{ clubId, members, venues, flash }} />;
      case 'profile': return <Profile {...{ clubId, club, me, meVal: meLite, venues, flash }} onOpen={openFrom('profile')} />;
      case 'legal': return <Legal />;
      case 'deleteaccount': return <DeleteAccount {...{ clubId, me, members, flash }} />;
      case 'members': return <Members {...{ clubId, members, venues, stats, me, isAdmin, canAppoint, myRole: realRole, seeFees, flash }} />;
      case 'joinreq': return <JoinRequests {...{ clubId, club, members, isAdmin, flash }} />;
      case 'invite': return <Invite {...{ clubId, club, members, isAdmin, flash }} />;
      case 'polls': return <Polls {...{ clubId, polls, members, me, isAdmin, flash }} />;
      default: return null;
    }
  };

  /* 다른 클럽으로 옮기면 지금 클럽에서는 정식으로 나간다(2026-12-21, src/lib/clubLeave.js).
     실제로 나가는 것은 새 클럽 가입·생성을 마친 뒤 — 중간에 그만두면 지금 클럽은 그대로다.
     회장이면 누가 이어받는지 미리 보여 준다(계정 삭제와 같은 규칙). */
  const leaveNote = () => {
    const name = club?.name || '지금 클럽';
    const plan = successionPlan(me, members);
    const nameOf = (id) => members.find((m) => m.id === id)?.name || '';
    const succ = successionText(plan, nameOf).replace('나가시면', '옮기시면');
    return `한 계정은 한 클럽에만 속합니다. 다른 클럽에 들어가거나 새로 만들면 「${name}」에서는 나가게 됩니다.`
      + `${succ ? `\n\n${succ}` : ''}`
      + '\n\n지난 대진표·회비 기록의 이름은 남고, 연락처·알림은 지워집니다. 나중에 초대코드로 다시 들어올 수 있습니다.';
  };
  const newClub = () => {
    Alert.alert(
      '새 클럽 만들기',
      `새로운 클럽을 만들면 그 클럽의 회장이 됩니다.\n\n${leaveNote()}`,
      [
        { text: '취소', style: 'cancel' },
        { text: '계속', onPress: () => { openOnboarding?.(); router.push('/onboarding?mode=create'); } },
      ],
    );
  };

  const findClub = () => {
    const go = () => { openOnboarding?.(); resetOnboarding?.(); router.push('/onboarding'); };
    if (!clubId) { go(); return; }   // 클럽이 없으면 나갈 곳도 없다
    Alert.alert('다른 클럽 찾기', leaveNote(), [
      { text: '취소', style: 'cancel' },
      { text: '계속', onPress: go },
    ]);
  };

  /* ---------- 클럽에 아직 속하지 않은 상태(둘러보기) ---------- */
  if (!clubId) {
    /* 클럽 없이 쓸 수 있는 화면은 그대로 연다 */
    if (sub && CLUBLESS_KEYS.includes(sub)) {
      return (
        <View style={{ flex: 1, backgroundColor: C.bg }}>
          <ScreenHeader title={title} onBack={goBack} backLabel={FROM_LABELS[cameFrom] || '더보기'} />
          <ScrollView ref={scrollRef} contentContainerStyle={{ padding: 16, paddingBottom: bottomPad }}>
            {renderSub()}
          </ScrollView>
          {toast && (
            <View style={{ position: 'absolute', bottom: 20, alignSelf: 'center', backgroundColor: C.ink, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12, maxWidth: 340 }}>
              <Text style={{ color: '#fff', fontSize: 12, fontWeight: '600', textAlign: 'center' }}>{toast}</Text>
            </View>
          )}
        </View>
      );
    }
    return (
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <ScreenHeader title="더보기" subtitle={meLite?.name ? `${meLite.name} · 클럽 없이 둘러보는 중` : '클럽 없이 둘러보는 중'} />
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: bottomPad }}>
          {CLUBLESS_GROUPS.map((g) => (
            <View key={g.title}>
              <SectionTitle>{g.title}</SectionTitle>
              <Card style={{ paddingVertical: 4 }}>
                {g.items.map(([k, icon, label, subLabel], i) => (
                  <ListRow key={k} first={i === 0} icon={icon} label={label} sub={subLabel} onPress={() => setSub(k)} />
                ))}
              </Card>
            </View>
          ))}

          <SectionTitle>클럽</SectionTitle>
          <Card style={{ backgroundColor: C.ink }}>
            <Text style={{ color: '#fff', fontSize: 14, fontWeight: '700' }}>아직 클럽에 속해 있지 않습니다</Text>
            <Text style={{ color: C.lime2, fontSize: 12, marginTop: 6, lineHeight: 18 }}>
              클럽에 들어가면 일정·대진표·회비·랭킹을 함께 쓸 수 있습니다.
              지금은 내 프로필, 대회 찾기, 게스트 모집, 코트 검색, 원포인트 영상을 쓸 수 있어요.
            </Text>
          </Card>

          <View style={{ marginTop: 12, gap: 8 }}>
            <Btn full onPress={findClub}>클럽 찾아 가입 신청</Btn>
            <Btn full tone="ghost" onPress={() => { openOnboarding?.(); router.push('/onboarding?mode=create'); }}>새 클럽 만들기</Btn>
          </View>

          {/* ⚠️ 공개 게시글은 클럽이 없을 때야말로 보여야 한다.
              **클럽 회원 모집 글을 봐야 할 사람이 바로 여기 있는 사람**
              이다. 클럽에 들어간 뒤에만 보이게 두면 그 글은 정작 대상에게
              닿지 않는다. 글쓰기는 클럽이 있어야 하므로 목록만 보여 준다. */}
          {publicPosts.length > 0 && (
            <>
              <SectionTitle right={<Chip tone="outline">{publicPosts.length}건</Chip>}>
                클럽들이 올린 공개 글
              </SectionTitle>
              <Board
                clubId={null}
                posts={[]}
                publicPosts={publicPosts}
                meVal={null}
                me={me}
                isAdmin={false}
                readOnly
                flash={flash}
              />
            </>
          )}

          <Card style={{ marginTop: 16 }}>
            <Text style={{ fontSize: 12, color: C.sub, lineHeight: 18 }}>
              초대코드나 초대 링크를 받으셨나요?{'\n'}
              링크를 누르면 바로 가입되고, 코드는 [클럽 찾기] 검색창에 그대로 넣으면 됩니다.
            </Text>
          </Card>

          {/* ⚠️ 앱 정보는 클럽이 없을 때도 보여야 한다.
              여기 있는 것들(업데이트 상태, 소셜 로그인 상태)은 로그인이나
              설치가 잘못됐을 때 원인을 찾는 자리다. 그런데 클럽에 들어간
              뒤에만 보이게 두면, 정작 필요한 상황에서 볼 수가 없다.
              실제로 "소셜 로그인 상태를 어디서 보냐"고 막혔다. */}
          <SectionTitle>앱 정보</SectionTitle>
          <UpdateStatus flash={flash} />
          <View style={{ marginTop: 8 }}>
            <SocialStatus />
          </View>

          <View style={{ marginTop: 28, alignItems: 'center' }}>
            <Pressable onPress={logout}>
              <Text style={{ color: C.danger, fontSize: 13, fontWeight: '700' }}>로그아웃</Text>
            </Pressable>
          </View>
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScreenHeader
        title={title}
        onBack={sub ? goBack : undefined}
        backLabel={FROM_LABELS[cameFrom] || '더보기'}
        right={!sub && viewMode ? (
          <Chip tone="soft">
            {`${VIEW_MODES.find((v) => v.key === viewMode)?.label || '회원'} 모드`}
          </Chip>
        ) : null}
      />

      <ScrollView ref={scrollRef} contentContainerStyle={{ padding: 16, paddingBottom: bottomPad }}>
        {!sub ? (
          <>
            {MENU_GROUPS
              .filter((g) => (!g.staffOnly || isAdmin) && (!g.appAdminOnly || isAppAdmin))
              .map((g) => (
              <View key={g.title}>
                <SectionTitle>{g.title}</SectionTitle>
                <Card style={{ paddingVertical: 4 }}>
                  {g.items
                    .filter(([, , , , gate]) => gate !== 'fees' || seeFees)
                    .map(([k, icon, label, subLabel], i) => (
                      <ListRow
                        key={k}
                        first={i === 0}
                        icon={icon}
                        label={label}
                        sub={subLabel}
                        right={k === 'joinreq' && pendingCount > 0 ? <Badge count={pendingCount} /> : null}
                        onPress={() => (k === 'rank' ? router.push('/(tabs)/rank') : setSub(k))}
                      />
                    ))}
                </Card>
              </View>
            ))}

            <SectionTitle>내 클럽</SectionTitle>
            <Card>
              <Text style={F.bodyBold}>{club?.name || '테니스클럽'}</Text>
              <Text style={[F.caption, { marginTop: 2 }]}>
                내 역할 {normalizeRole(meVal?.role)} · 회원 {members.length}명
              </Text>
              <View style={{ marginTop: 12, gap: 8 }}>
                <Btn full tone="ghost" onPress={newClub}>새 클럽 만들기</Btn>
                <Btn full tone="ghost" onPress={findClub}>다른 클럽 찾기</Btn>
              </View>
              <Text style={[F.caption, { marginTop: 8 }]}>
                초대코드를 받았다면 [다른 클럽 찾기] 검색창에 코드를 그대로 넣으세요.
              </Text>
            </Card>

            {/* 지금 어떤 버전이 돌고 있는지 — 이게 없으면 "업데이트했는데
               왜 그대로냐"의 원인을 구분할 수 없다 */}
            <SectionTitle>앱 정보</SectionTitle>
            <NotifyStatus {...{ clubId, me, flash }} />
            <UpdateStatus flash={flash} />
            {/* 소셜 로그인 키가 실제로 앱에 박혔는지 — 추측하지 않으려고 둔다 */}
            <SocialStatus />

            <View style={{ marginTop: 24, alignItems: 'center' }}>
              <Pressable onPress={logout}><Text style={{ color: C.danger, fontSize: 13, fontWeight: '600' }}>로그아웃</Text></Pressable>
              <Text style={{ color: C.faint, fontSize: 11, marginTop: 8 }}>{meVal?.name} · {meVal?.role}</Text>
            </View>
          </>
        ) : renderSub()}
      </ScrollView>

      {toast && (
        <View style={{ position: 'absolute', bottom: 20, alignSelf: 'center', backgroundColor: C.ink, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12, maxWidth: 340 }}>
          <Text style={{ color: '#fff', fontSize: 12, fontWeight: '600', textAlign: 'center' }}>{toast}</Text>
        </View>
      )}
    </View>
  );
}
