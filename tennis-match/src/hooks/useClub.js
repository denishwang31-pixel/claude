/* ============================================================
   FIX-01 — 클럽 전체 실시간 구독 훅.
   모든 탭 화면이 이 훅 하나로 데이터 + 파생값을 받는다.

   반환:
     { club, members, meetings, posts, publicPosts, guestPosts, courts, rules, fee,
       meVal, isAdmin, nameOf, genderOf, loading }

   핵심: rules 는 Firestore 에 "키 문자열 배열"로 저장되지만(setRules),
   화면·엔진은 "{key,name,desc} 객체 배열"을 기대하므로 여기서 변환(hydrateRules).
   ============================================================ */
import { useEffect, useMemo, useState } from 'react';
import {
  subClub, subMembers, subMeetings, subPosts, subPublicPosts, subGuestPosts, promoteWaiters,
  subCourts, subRules, subFee, subPairs, subTournaments, subVenues, subMatchConfig,
  subPolls, setMemberRole,
} from '../lib/firestore';
import { DEFAULT_RULES } from '../lib/matchmaking';
import { feeDocKey } from '../lib/scope';
import { windowStart, WINDOW_MONTHS } from '../lib/meetingWindow';
import { mergeScores } from '../lib/scoreReport';
import {
  isStaffRole, canAppointRole, isGuestId, guestUid, ROLES,
  normalizeRole, canSeeFees, canSeeAllVenues, VIEW_MODE_ROLE, staffScope,
  memberRoles, primaryRole,
} from '../lib/constants';
import { todayYmd } from '../lib/today';
import { promotionPatch } from '../lib/meetingKind';

const RULE_BY_KEY = Object.fromEntries(DEFAULT_RULES.map((r) => [r.key, r]));

/** 저장된 키 순서를 DEFAULT_RULES 객체 배열로 복원.
 *  - null/빈값 → 기본 순서
 *  - 알 수 없는 키는 무시, 앱 업데이트로 새로 생긴 기준(누락 키)은 기본 순서로 뒤에 보충 */
export function hydrateRules(orderKeys) {
  if (!Array.isArray(orderKeys) || orderKeys.length === 0) return DEFAULT_RULES;
  const seen = new Set();
  const ordered = [];
  orderKeys.forEach((k) => {
    if (RULE_BY_KEY[k] && !seen.has(k)) { ordered.push(RULE_BY_KEY[k]); seen.add(k); }
  });
  DEFAULT_RULES.forEach((r) => { if (!seen.has(r.key)) ordered.push(r); });
  return ordered;
}

const monthKeyNow = () => new Date().toISOString().slice(0, 7);

export function useClub(clubId, me, opts = {}) {
  const feeMonth = opts.feeMonth || monthKeyNow();
  const viewMode = opts.viewMode || null; // 'staff' | 'member' | null(실제 역할)
  /* 회비를 코트장별로 걷는 클럽이면 청구 단위마다 문서가 따로 있다.
     feeDocKey(월, null) 은 월 그대로라서, 코트장을 안 쓰는 클럽은
     지금까지 쌓인 문서를 그대로 읽는다 — 이전과 완전히 같다. */
  const feeScopeId = opts.feeScopeId || null;

  /* ---------- 모임을 얼마나 들고 있을 것인가 ----------
     예전에는 클럽의 모임을 전부 실시간 구독했다. 주 2회 × 2년이면
     200건이고 앱을 켤 때마다 전부 읽는다. 최근 1년 + 미래만 든다.

     ⚠️ 그보다 오래된 것이 필요한 화면(지난 연도 랭킹 등)은
        loadMeetingsRange 로 따로 읽고, 그렇다고 화면에 적어야 한다.
        말없이 자르면 재작년 랭킹이 조용히 0이 된다. */
  const meetingsFrom = useMemo(
    () => windowStart(todayYmd(), WINDOW_MONTHS),
    [],
  );

  const [club, setClub] = useState(null);
  const [members, setMembers] = useState([]);
  const [rawMeetings, setRawMeetings] = useState([]);

  /* ---------- 확정된 점수를 대진표에 얹는다 ----------

     점수는 이제 meeting.finals(map) 에 쌓이는데, 랭킹·통산기록·KDK
     순위·대진표는 전부 예전처럼 matches[].score 를 읽는다.
     합치는 자리를 **여기 한 곳**에 두면 읽는 쪽은 아무것도 안 고쳐도
     된다. 소비자마다 finals 를 따로 뒤지게 하면 한 군데는 반드시
     빠뜨리고, 그 화면만 점수가 비어 보인다.

     ⚠️ 확인 대기 중인 숫자(scores)는 일부러 안 얹는다. 아직 상대가
        맞다고 한 적 없는 점수로 순위를 매기면 안 된다. */
  const meetings = useMemo(
    () => rawMeetings.map((m) => (
      m.finals ? { ...m, matches: mergeScores(m.matches, m.finals) } : m
    )),
    [rawMeetings],
  );
  const [posts, setPosts] = useState([]);
  /* 다른 클럽이 공개로 올린 글. 우리 글(posts)과 따로 받아서 화면에서
     합친다 — 한 질의로 못 가져온다(우리 클럽 것은 경로로, 남의 것은
     컬렉션 그룹으로 읽는다). */
  const [publicPosts, setPublicPosts] = useState([]);
  const [guestPosts, setGuestPosts] = useState([]);
  const [courts, setCourts] = useState([]);
  const [ruleKeys, setRuleKeys] = useState(null);
  const [fee, setFee] = useState({ paid: {} });
  const [pairs, setPairsState] = useState({ couples: [], fixedPairs: [] });
  const [tournaments, setTournaments] = useState([]);
  const [venues, setVenues] = useState([]);
  const [matchConfig, setMatchConfig] = useState(null);
  const [polls, setPolls] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!clubId) { setLoading(false); return; }
    setLoading(true);
    const unsubs = [
      subClub(clubId, setClub),
      subMembers(clubId, (v) => { setMembers(v); setLoading(false); }),
      subMeetings(clubId, setRawMeetings, meetingsFrom),
      subPosts(clubId, setPosts),
      subCourts(clubId, setCourts),
      subRules(clubId, setRuleKeys),
      subFee(clubId, feeDocKey(feeMonth, feeScopeId), setFee),
      subPairs(clubId, (p) => setPairsState({ couples: p?.couples || [], fixedPairs: p?.fixedPairs || [] })),
      subTournaments(clubId, setTournaments),
      subVenues(clubId, setVenues),
      subMatchConfig(clubId, setMatchConfig),
      subPolls(clubId, setPolls),
    ];
    return () => unsubs.forEach((u) => u && u());
  }, [clubId, feeMonth, feeScopeId, meetingsFrom]);

  // 게스트 모집은 루트 공개 컬렉션(FIX-05) — clubId 무관하게 구독
  useEffect(() => {
    const unsub = subGuestPosts(setGuestPosts);
    return () => unsub && unsub();
  }, []);

  /* 다른 클럽이 공개로 올린 게시글.

     ⚠️ 클럽에 들어가지 않은 사람도 봐야 한다. 그게 이 글들의 존재
        이유다 — **클럽 회원 모집 글을 봐야 할 사람은 정작 클럽이
        없는 사람**이다. 위 구독은 clubId 가 없으면 통째로 건너뛰므로
        여기 따로 둔다. clubId 는 "우리 글을 두 번 그리지 않기 위해"
        빼는 용도로만 쓴다(없으면 아무것도 안 뺀다). */
  useEffect(() => {
    const unsub = subPublicPosts(clubId || null, setPublicPosts);
    return () => unsub && unsub();
  }, [clubId]);

  const rules = useMemo(() => hydrateRules(ruleKeys), [ruleKeys]);

  const meVal = useMemo(
    () => members.find((m) => m.id === me) || null,
    [members, me],
  );
  /* 권한 —
     realStaff  : 실제 역할 기준 운영 담당(회장·총무·운영진·리드) 여부
     isAdmin    : 화면에서 쓰는 값. 보기 모드가 켜져 있으면 그 모드를 따름
     canAppoint : 역할 임명(회장 전용) */
  /* 클럽을 만든 사람은 언제나 회장이다.

     예전 버전은 클럽 생성자에게 '총무'를 줬다. 그 시절에 만든 클럽은
     회장이 아무도 없는데 임명은 회장만 할 수 있어서, 아무도 회장이 될 수
     없는 교착에 빠진다. 그래서 ownerId 는 저장된 역할과 무관하게 회장으로
     인정하고, 아래에서 회원 문서도 조용히 회장으로 올려 준다. */
  const isOwner = !!club && !!me && club.ownerId === me;

  /* 역할은 겸임될 수 있다 — 운영진이면서 리드. 권한 판단은 목록 전체로
     하고, 화면 표시는 그중 가장 넓은 것(대표 역할)으로 한다. */
  const myRoles = useMemo(() => {
    const list = memberRoles(meVal);
    return isOwner && !list.includes(ROLES.PRESIDENT) ? [ROLES.PRESIDENT, ...list] : list;
  }, [meVal, isOwner]);
  const realRole = isOwner ? ROLES.PRESIDENT : primaryRole(meVal);
  const realStaff = !!meVal && myRoles.some(isStaffRole);

  /* 자가 치유 — 소유자인데 역할이 회장이 아니면 한 번만 올려 준다 */
  useEffect(() => {
    if (!clubId || !isOwner || !meVal) return;
    if (normalizeRole(meVal.role) === ROLES.PRESIDENT) return;
    setMemberRole(clubId, me, ROLES.PRESIDENT).catch(() => {});
  }, [clubId, isOwner, meVal?.role]);

  /* 보기 모드가 켜져 있으면 그 역할인 척한다.
     실제 역할보다 넓은 권한은 절대 주지 않는다 — 회원이 회장 모드를 켜도
     아무것도 열리지 않게. (규칙에서도 막히지만 화면에서 먼저 거른다) */
  const viewRole = viewMode ? VIEW_MODE_ROLE[viewMode] : null;
  const effectiveRole = viewRole && realStaff ? viewRole : realRole;

  const isAdmin = isStaffRole(effectiveRole);

  /* 정원·대기자 자동 승격을 저장값에 반영한다(2026-12-24, src/lib/meetingKind.js).
     화면은 계산으로 이미 「참석」으로 보여 주지만, 대진 화면처럼 저장값('yes')을 보는 곳도 있어
     실제 값도 바꿔 둔다. 운영진(실제 역할) 앱은 전부, 회원 앱은 자기 것만(규칙상 남의 칸은 못 쓴다).
     서버 함수(onMeetingUpdated)가 배포되면 서버도 같은 일을 하고 알림을 보낸다 — 겹쳐도 같은 값이라 안전. */
  useEffect(() => {
    if (!clubId || !me) return;
    const ymd = todayYmd();
    rawMeetings
      .filter((m) => m && !m.canceled && String(m.date || '') >= ymd)
      .forEach((m) => {
        const patch = promotionPatch(m, realStaff ? 'admin' : me);
        const ids = Object.keys(patch);
        if (!ids.length) return;
        promoteWaiters(clubId, m.id, ids, me).catch(() => {});
      });
  }, [rawMeetings, clubId, me, realStaff]);
  /* 겸임 중 하나라도 회비 권한이 있으면 본다.
     보기 모드로 낮춰 봤을 때는 그 모드를 따른다. */
  const seeFees = canSeeFees(effectiveRole) && myRoles.some(canSeeFees);
  /* 운영 범위 — 회장·운영진 대표는 전체. 운영진은 「코트장 전체 / 선택한 코트장만」(staffVenueIds).
     예전 '리드'는 코트장 문서의 leadId 로 맡은 곳만(staffScope). */
  const myScope = useMemo(() => staffScope(meVal ? { ...meVal, id: me } : null, venues), [meVal, me, venues]);
  const topRole = myRoles.includes(ROLES.PRESIDENT) || myRoles.includes(ROLES.HEAD);
  const seeAllVenues = viewRole
    ? (viewRole === ROLES.LEAD ? false : canSeeAllVenues(effectiveRole))
    : (realStaff && (topRole || myScope.all));
  const canAppoint = canAppointRole(realRole) && !viewMode;
  const isPresident = realRole === ROLES.PRESIDENT;

  /* 내가 맡은 코트장(운영진 범위) / 내가 소속(정기 운동)된 코트장 */
  const myLeadVenues = useMemo(
    () => (myScope.all ? venues.filter((v) => v.leadId === me) : venues.filter((v) => myScope.venueIds.includes(v.id))),
    [venues, me, myScope],
  );
  const myVenues = useMemo(
    () => venues.filter((v) => (meVal?.venueIds || []).includes(v.id)),
    [venues, meVal],
  );

  /* 보기 모드에 따라 "내가 볼 수 있는 코트장" 범위를 정한다
     staff  : 전체
     lead   : 내가 리드인 코트장(없으면 전체 — 리드 지정 전 테스트 대비)
     member : 내가 소속된 코트장
     null   : 실제 역할대로 */
  const scopeVenues = useMemo(() => {
    if (seeAllVenues) return venues;                    // 회장·운영진 대표·운영진(전체)
    if (effectiveRole === ROLES.LEAD || (!viewRole && realStaff)) {
      /* 운영진(선택한 코트장만) — 맡은 코트장 + 내가 운동하는 코트장 */
      if (!myLeadVenues.length) return viewRole ? venues : myVenues;
      return [...new Set([...myLeadVenues, ...myVenues])];
    }
    return myVenues;                                    // 회원 — 내가 속한 코트장
  }, [seeAllVenues, effectiveRole, venues, myLeadVenues, myVenues, viewRole, realStaff]);

  // 게스트 ID('g:<uid>')는 저장된 표시명을 우선 사용(타 클럽 회원일 수 있음)
  const nameOf = useMemo(() => {
    const byId = Object.fromEntries(members.map((m) => [m.id, m]));
    const guestNames = {};
    meetings.forEach((mt) => (mt.guests || []).forEach((g) => {
      if (g.uid) guestNames[g.uid] = g.name;
    }));
    return (id) => {
      if (isGuestId(id)) {
        const uid = guestUid(id);
        return (guestNames[uid] || byId[uid]?.name || uid) + '(G)';
      }
      return byId[id]?.name || '?';
    };
  }, [members, meetings]);

  /* 성별 — 대진표 이름 색에 쓴다. nameOf 와 같은 규칙으로 게스트까지 본다.
     게스트는 회원 문서가 없을 수 있어(타 클럽 사람) 모임에 적힌 값을 쓴다. */
  const genderOf = useMemo(() => {
    const byId = Object.fromEntries(members.map((m) => [m.id, m]));
    const guestGender = {};
    meetings.forEach((mt) => (mt.guests || []).forEach((g) => {
      const key = g.uid || g.name;
      if (key) guestGender[key] = g.gender;
    }));
    return (id) => {
      if (isGuestId(id)) {
        const uid = guestUid(id);
        return guestGender[uid] || byId[uid]?.gender || '';
      }
      return byId[id]?.gender || '';
    };
  }, [members, meetings]);

  return {
    club, members, meetings, meetingsFrom, posts, publicPosts, guestPosts, courts, rules, fee,
    pairs, tournaments, venues, matchConfig, polls, meVal,
    isAdmin, realStaff, canAppoint, isPresident, viewMode, nameOf, genderOf, loading,
    myLeadVenues, myVenues, scopeVenues,
    realRole, myRoles, effectiveRole, seeFees, seeAllVenues, isOwner,
  };
}
