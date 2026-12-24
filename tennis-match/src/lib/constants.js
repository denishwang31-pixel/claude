/* ============================================================
   FIX-08 — 매직 문자열 상수화.
   역할 문자열은 firestore.rules 와 반드시 동일하게 유지할 것.
   ============================================================ */

/* ============================================================
   역할 5단계 — 위로 갈수록 권한이 넓다.

     회장   클럽의 최종 책임자. 역할 임명은 회장만 할 수 있다.
     총무   회비·지출을 다룬다. 그 밖의 운영 권한은 운영진과 같다.
     운영진 일정·대진·회원 등 일상 운영. 회비는 볼 수 없다.
     리드   자기가 맡은 코트장의 일정·대진만 다룬다.
     회원   조회와 본인 참석 체크.

   ⚠️ 이 문자열은 firestore.rules 와 반드시 같아야 한다.
   ('책임리더'는 예전 이름 — 데이터에 남아 있을 수 있어 리드와 같게 취급한다)
   ============================================================ */
/* 앱 이름 — 화면·초대 문구·약관·웹이 모두 이 값을 쓴다.
   스토어 이름을 바꾸면 여기(+ app.json 의 name)만 고친다. 예전에 "테니스매치"가
   여러 곳에 흩어져 있어 이름을 바꿨는데도 곳곳에 옛 이름이 남았다. */
export const APP_NAME = 'Court';

/* 앱 설치 페이지 — 스토어에 올리기 전까지 안드로이드는 여기서 APK 를 받는다(web/app.html).
   ?code=초대코드 를 붙이면 설치 뒤 넣을 코드를 크게 보여 준다. 주소는 Firebase 호스팅(프로젝트 tennis-match-52b31) */
export const APP_INSTALL_URL = 'https://tennis-match-52b31.web.app/app';
export const appInstallUrl = (code) => (code ? `${APP_INSTALL_URL}?code=${encodeURIComponent(String(code).toUpperCase())}` : APP_INSTALL_URL);

/* ============================================================
   역할 (2026-10 단순화 — 앱 주인)

   예전: 회장 · 총무 · 운영진 · 리드 · 회원 — 다섯 가지가 서로 겹쳐 클럽마다 맞추기 어려웠다.
   지금:
     회장          모든 권한. 운영진 대표를 임명한다.
     운영진 대표   역할 임명을 위임받는다(회장·운영진 대표 자리는 못 건드림).
     운영진        일정·대진·회원 운영. 범위는 「코트장 전체」 또는 「선택한 코트장만」
                   (예전 '리드' = 선택한 코트장만 맡는 운영진)
     총무          운영진에게 켜는 회비 관리 권한(on/off). 역할 목록(roles)에 '총무'가 같이 들어간다.
     회원

   저장 형태
     roles         : ['운영진', '총무']  ← 실제 값(겸임)
     role          : '총무'              ← 그중 가장 넓은 것(보안 규칙·옛 문서 호환)
     staffVenueIds : ['v1']              ← 운영진 범위. 비어 있으면 코트장 전체
   '리드'·'책임리더'는 예전 데이터 — 읽을 때는 '선택한 코트장만 맡는 운영진'으로 본다.
   ⚠️ firestore.rules 의 역할 함수와 반드시 같아야 한다.
   ============================================================ */
export const ROLES = {
  PRESIDENT: '회장',
  HEAD: '운영진 대표',
  MANAGER: '총무',
  STAFF: '운영진',
  LEAD: '리드',        // 예전 이름 — 새로 임명하지 않는다(= 선택한 코트장만 맡는 운영진)
  MEMBER: '회원',
};

/** 예전 이름 → 현재 이름 */
export const LEGACY_ROLE = { 책임리더: ROLES.LEAD };
export const normalizeRole = (role) => LEGACY_ROLE[role] || role || ROLES.MEMBER;

/** 운영 권한을 가진 역할 (회원 제외 전부) */
export const STAFF_ROLES = [ROLES.PRESIDENT, ROLES.HEAD, ROLES.MANAGER, ROLES.STAFF, ROLES.LEAD];

/** 읽을 때 알아보는 역할(예전 '리드' 포함) */
export const KNOWN_ROLES = [ROLES.PRESIDENT, ROLES.HEAD, ROLES.MANAGER, ROLES.STAFF, ROLES.LEAD, ROLES.MEMBER];

/** 지금 임명하는 자리 — 직책(하나) + 총무(켜고 끄기) */
export const ASSIGNABLE_ROLES = [ROLES.PRESIDENT, ROLES.HEAD, ROLES.MANAGER, ROLES.STAFF, ROLES.MEMBER];
/** 직책 — 이 중 하나 */
export const POSITION_ROLES = [ROLES.MEMBER, ROLES.STAFF, ROLES.HEAD, ROLES.PRESIDENT];

/** 역할 설명 — 회원 관리 화면에서 보여준다 */
export const ROLE_DESC = {
  [ROLES.PRESIDENT]: '모든 권한 · 운영진 대표 임명',
  [ROLES.HEAD]: '운영진 운영 + 역할 임명(회장에게 위임받음)',
  [ROLES.MANAGER]: '회비·지출 관리 (운영진에게 켜는 권한)',
  [ROLES.STAFF]: '일정·대진·회원 운영 — 코트장 전체 또는 선택한 코트장만',
  [ROLES.LEAD]: '선택한 코트장만 맡는 운영진(예전 이름)',
  [ROLES.MEMBER]: '조회 · 본인 참석 체크',
};

/** 운영 권한 여부 */
export const isStaffRole = (role) => STAFF_ROLES.includes(normalizeRole(role));

/** 회비·지출을 볼 수 있는 역할 — 회장·총무만 */
export const canSeeFees = (role) => [ROLES.PRESIDENT, ROLES.MANAGER].includes(normalizeRole(role));

/** 역할만으로 모든 코트를 보는가 — 운영진은 범위(staffVenueIds)를 따로 본다(staffScope) */
export const canSeeAllVenues = (role) =>
  [ROLES.PRESIDENT, ROLES.HEAD, ROLES.MANAGER, ROLES.STAFF].includes(normalizeRole(role));

/** 하위호환 */
export const isAdminRole = (role) => isStaffRole(role);

/** 역할 임명 권한 — 회장, 그리고 위임받은 운영진 대표 */
export const canAppointRole = (role) => [ROLES.PRESIDENT, ROLES.HEAD].includes(normalizeRole(role));

/** 회장만 정할 수 있는 자리 — 운영진 대표도 이 두 자리는 못 세우고 못 내린다 */
export const TOP_ROLES = [ROLES.PRESIDENT, ROLES.HEAD];

/** 운영진 대표가 정할 수 있는 자리 */
export const DAILY_ROLES = [ROLES.MANAGER, ROLES.STAFF, ROLES.LEAD, ROLES.MEMBER];

/**
 * actor 가 target 인 사람을 nextRole 로 바꿀 수 있는가.
 * ⚠️ firestore.rules 의 같은 규칙과 반드시 일치해야 한다.
 */
export const canAssignRole = (actorRole, targetRole, nextRole) => {
  const actor = normalizeRole(actorRole);
  if (actor === ROLES.PRESIDENT) return true;              // 회장은 전부
  if (actor !== ROLES.HEAD) return false;                  // 임명은 회장·운영진 대표만
  return !TOP_ROLES.includes(normalizeRole(nextRole))
    && !TOP_ROLES.includes(normalizeRole(targetRole));
};

/** 사람 단위 — 겸임까지 보고 판단(대상이 roles 에 회장·대표를 하나라도 갖고 있으면 대표는 못 바꾼다) */
export const canEditRolesOf = (actorRole, target) => {
  const actor = normalizeRole(actorRole);
  if (actor === ROLES.PRESIDENT) return true;
  if (actor !== ROLES.HEAD) return false;
  return !memberRoles(target).some((r) => TOP_ROLES.includes(r));
};

/** 이 사람이 지금 고를 수 있는 역할 목록 */
export const assignableRolesFor = (actorRole, targetRole) =>
  ASSIGNABLE_ROLES.filter((r) => canAssignRole(actorRole, targetRole, r));

/** 보기 모드 — 회장이 각 역할의 화면을 그대로 확인할 때 사용 */
export const VIEW_MODES = [
  { key: null, label: '내 역할' },
  { key: 'president', label: '회장' },
  { key: 'head', label: '운영진 대표' },
  { key: 'manager', label: '총무' },
  { key: 'staff', label: '운영진' },
  { key: 'lead', label: '운영진(코트장)' },
  { key: 'member', label: '회원' },
];

/** 역할 서열 — 숫자가 작을수록 권한이 넓다 */
export const ROLE_RANK = {
  [ROLES.PRESIDENT]: 0, [ROLES.HEAD]: 1, [ROLES.MANAGER]: 2, [ROLES.STAFF]: 3, [ROLES.LEAD]: 4, [ROLES.MEMBER]: 5,
};
export const roleRank = (role) => ROLE_RANK[normalizeRole(role)] ?? 5;

/* ============================================================
   역할 겸임 — 직책 하나 + 총무

   roles 를 계속 배열로 두는 이유: 총무는 운영진(또는 운영진 대표)에게 '켜는' 권한이라
   한 사람이 ['운영진', '총무'] 처럼 둘을 든다. role 은 그중 가장 넓은 것(대표 역할)으로
   보안 규칙과 옛 문서를 위해 같이 맞춰 둔다 — 읽는 쪽은 memberRoles 만 쓰면 된다.
   ============================================================ */

/** 이 회원의 역할 목록. roles 가 없으면 옛 문서이므로 role 하나로 본다 */
export function memberRoles(member) {
  const list = Array.isArray(member?.roles) ? member.roles : null;
  const cleaned = (list || [])
    .map(normalizeRole)
    .filter((r) => KNOWN_ROLES.includes(r));
  if (cleaned.length) return [...new Set(cleaned)];
  return [normalizeRole(member?.role)];
}

/** 대표 역할 — 가장 넓은 권한. 배지·목록 정렬에 쓴다 */
export const primaryRole = (member) =>
  memberRoles(member).sort((a, b) => roleRank(a) - roleRank(b))[0] || ROLES.MEMBER;

/** 이 역할을 갖고 있는가 (겸임 포함) */
export const hasRole = (member, role) =>
  memberRoles(member).includes(normalizeRole(role));

/** 저장할 값 — roles 와 대표 role 을 함께 맞춘다 */
export function rolesPayload(list) {
  const cleaned = [...new Set((list || [])
    .map(normalizeRole)
    .filter((r) => KNOWN_ROLES.includes(r)))];
  const roles = cleaned.length ? cleaned : [ROLES.MEMBER];
  /* '회원'은 "아무 역할 없음"이라 다른 역할과 같이 들 이유가 없다. */
  const withoutMember = roles.filter((r) => r !== ROLES.MEMBER);
  const final = withoutMember.length ? withoutMember : [ROLES.MEMBER];
  const sorted = final.sort((a, b) => roleRank(a) - roleRank(b));
  return { roles: sorted, role: sorted[0] };
}

/* ---------- 직책 + 총무 + 운영 범위 (회원 관리 화면) ---------- */

/** 직책 — 회장 / 운영진 대표 / 운영진 / 회원. 예전 '리드'·총무만 든 사람은 운영진으로 본다 */
export function positionOf(member) {
  const rs = memberRoles(member);
  if (rs.includes(ROLES.PRESIDENT)) return ROLES.PRESIDENT;
  if (rs.includes(ROLES.HEAD)) return ROLES.HEAD;
  if (rs.some((r) => [ROLES.STAFF, ROLES.LEAD, ROLES.MANAGER].includes(r))) return ROLES.STAFF;
  return ROLES.MEMBER;
}

/** 총무(회비 관리)를 켰는가 */
export const isTreasurer = (member) => memberRoles(member).includes(ROLES.MANAGER);

/**
 * 운영 범위 — { all: true } 또는 { all: false, venueIds: [...] }
 * staffVenueIds 가 있으면 그 코트장만. 없으면 전체 — 단 예전 '리드'는 코트장 문서의 leadId 로 맡은 곳만.
 */
export function staffScope(member, venues = []) {
  const ids = Array.isArray(member?.staffVenueIds) ? member.staffVenueIds.filter(Boolean) : [];
  if (ids.length) return { all: false, venueIds: ids };
  const rs = memberRoles(member);
  const legacyLead = rs.includes(ROLES.LEAD) && !rs.some((r) => [ROLES.PRESIDENT, ROLES.HEAD, ROLES.MANAGER, ROLES.STAFF].includes(r));
  if (legacyLead) {
    const led = (venues || []).filter((v) => v.leadId === member?.id).map((v) => v.id);
    if (led.length) return { all: false, venueIds: led };
  }
  return { all: true, venueIds: [] };
}

/**
 * 직책·총무·범위 → 저장할 값 { roles, role, staffVenueIds }
 * 회원이면 총무·범위를 지운다. 예전 '리드'는 운영진 + 선택 코트장으로 바뀐다.
 */
export function positionPayload(position, { treasurer = false, venueIds = [] } = {}) {
  const pos = POSITION_ROLES.includes(position) ? position : ROLES.MEMBER;
  if (pos === ROLES.MEMBER) return { ...rolesPayload([ROLES.MEMBER]), staffVenueIds: [] };
  const list = [pos, ...(treasurer ? [ROLES.MANAGER] : [])];
  const scoped = pos === ROLES.STAFF ? [...new Set((venueIds || []).filter(Boolean))] : [];
  return { ...rolesPayload(list), staffVenueIds: scoped };
}

/** 화면 표시 — '운영진 · 총무', '운영진(한강) ' 등 */
export const rolesLabel = (member) => memberRoles(member).join(' · ');

/** 겸임 중 하나라도 운영 권한이 있으면 운영 담당이다 */
export const isStaffMember = (member) => memberRoles(member).some(isStaffRole);
export const canSeeFeesMember = (member) => memberRoles(member).some(canSeeFees);

/** 보기 모드 → 그 모드가 흉내내는 역할 */
export const VIEW_MODE_ROLE = {
  president: ROLES.PRESIDENT,
  head: ROLES.HEAD,
  manager: ROLES.MANAGER,
  staff: ROLES.STAFF,
  lead: ROLES.LEAD,
  member: ROLES.MEMBER,
};

/** 내 역할로 미리볼 수 있는 보기 모드 — 나보다 위 역할은 흉내낼 수 없다 */
export const viewModesFor = (role) => {
  const mine = roleRank(role);
  return VIEW_MODES.filter(({ key }) => !key || roleRank(VIEW_MODE_ROLE[key]) >= mine);
};

/** 역할 배지 색상 키 */
export const roleTone = (role) => {
  const r = normalizeRole(role);
  if (r === ROLES.PRESIDENT) return 'green';
  if (r === ROLES.HEAD) return 'lime';
  if (r === ROLES.MANAGER) return 'soft';
  return isStaffRole(r) ? 'outline' : 'default';
};

/** 참석자/전적에서 게스트 ID 접두사 (뒤에 uid 가 붙음: 'g:<uid>') */
export const GUEST_PREFIX = 'g:';
export const isGuestId = (id) => typeof id === 'string' && id.startsWith(GUEST_PREFIX);
export const guestId = (uid) => GUEST_PREFIX + uid;
export const guestUid = (id) => (isGuestId(id) ? id.slice(GUEST_PREFIX.length) : id);

/**
 * RSVP 값.
 *
 * ⚠️ MAYBE('미정')는 **더 이상 고를 수 없다**. 지우지 않고 남겨 둔 이유는
 *    이미 저장된 응답이 있기 때문이다. 상수를 없애면 그 값을 읽는 자리가
 *    전부 "모르는 값"이 되고, 그 사람은 참석에도 불참에도 미응답에도
 *    안 들어가 **명단에서 조용히 사라진다**. 총무가 인원을 세는 화면에서
 *    사람이 사라지는 것은 그냥 버그가 아니라 대진이 어긋나는 일이다.
 *
 *    그래서 읽기로만 남긴다: 예전 '미정'은 **아직 답하지 않은 것**으로
 *    센다. 실제로도 그게 맞다 — 미정은 오겠다는 말도 안 오겠다는 말도
 *    아니다. 그 사람은 다시 물어봐야 한다.
 */
export const RSVP = { YES: 'yes', MAYBE: 'maybe', NO: 'no' };

/** 지금 화면에서 고를 수 있는 것. 새 UI 는 이것만 보고 그린다. */
export const RSVP_CHOICES = [RSVP.YES, RSVP.NO];

/** 예전에 저장된 '미정'인가 — 답하지 않은 것으로 다룬다 */
export const isLegacyMaybe = (v) => v === RSVP.MAYBE;

/** 답을 한 것으로 볼 값인가 ('미정'은 아니다) */
/* 대기(정원 초과 — 'wait@시각', src/lib/meetingKind.js)도 답한 것으로 본다: 투표 요청을 또 보내지 않는다 */
export const isAnswered = (v) => v === RSVP.YES || v === RSVP.NO || (typeof v === 'string' && v.startsWith('wait@'));

/** 게스트 신청 상태 */
export const GUEST_STATUS = { APPLIED: 'applied', CONFIRMED: 'confirmed' };

/** 클럽 가입 신청 상태 — 운영진이 승인해야 회원이 된다 */
export const JOIN_STATUS = { PENDING: 'pending', APPROVED: 'approved', REJECTED: 'rejected' };
export const JOIN_STATUS_LABEL = {
  pending: '승인 대기', approved: '승인됨', rejected: '거절됨',
};

/* ============================================================
   경기 방식 — 대진표를 만들 때 정한다.

   모임 등록 때 못박지 않는 이유: 같은 모임 안에서도 "1~2타임 복식,
   3타임 단식"처럼 섞어 돌리는 경우가 흔하다. 그래서 대진 화면에서
   복식 / 단식 / 혼합 중 고르고, 혼합이면 타임별로 체크한다.
   ============================================================ */
export const PLAY_MODE = { DOUBLES: 'doubles', SINGLES: 'singles', MIXED: 'mixed' };
export const PLAY_MODES = [
  { key: PLAY_MODE.DOUBLES, label: '복식', hint: '모든 타임 복식 (코트당 4명)' },
  { key: PLAY_MODE.SINGLES, label: '단식', hint: '모든 타임 단식 (코트당 2명)' },
  { key: PLAY_MODE.MIXED, label: '혼합', hint: '타임마다 복식/단식을 직접 지정' },
];

/** 대진 편성 방식 */
export const DRAW_MODE = { AUTO: 'auto', KDK: 'kdk' };
export const DRAW_MODES = [
  {
    key: DRAW_MODE.AUTO,
    label: '일반 편성',
    hint: '잡복 금지·커플·실력 매칭 등 클럽 규칙을 그대로 적용합니다.',
  },
  {
    key: DRAW_MODE.KDK,
    label: 'KDK (개인전)',
    hint: '4~8명 조로 나눠 파트너를 매 경기 바꿉니다. 전원 같은 경기 수를 뛰고 개인 승수로 순위를 냅니다.',
  },
];

/* ============================================================
   한 타임(게임) 길이

   자주 쓰는 20·30·40분은 버튼으로 바로 고르고, 그 밖의 값은
   [직접 지정]에서 5분 단위로 고른다. 클럽마다 코트 사용 시간과
   타임 수가 달라서 45분·50분·1시간 15분 같은 값도 실제로 쓰인다.
   ============================================================ */
export const ROUND_MINUTES_PRESETS = [20, 30, 40];
export const ROUND_MINUTES_MIN = 10;
export const ROUND_MINUTES_MAX = 120;
export const ROUND_MINUTES_STEP = 5;

/** 5분 단위 선택지 (10분 ~ 120분) */
export const ROUND_MINUTES_OPTIONS = Array.from(
  { length: (ROUND_MINUTES_MAX - ROUND_MINUTES_MIN) / ROUND_MINUTES_STEP + 1 },
  (_, i) => ROUND_MINUTES_MIN + i * ROUND_MINUTES_STEP,
);

/** 저장 전 보정 — 범위를 벗어나거나 5분 단위가 아니면 맞춰 준다 */
export const normalizeRoundMinutes = (v) => {
  /* null·undefined·빈 문자열은 "값이 없음"이다.
     Number(null) 은 0이라 그냥 넘기면 최솟값(10분)으로 눌려 버린다. */
  if (v === null || v === undefined || v === '') return 40;
  const n = Number(v);
  if (!Number.isFinite(n)) return 40;
  const clamped = Math.min(ROUND_MINUTES_MAX, Math.max(ROUND_MINUTES_MIN, n));
  return Math.round(clamped / ROUND_MINUTES_STEP) * ROUND_MINUTES_STEP;
};

/** "1시간 15분" 처럼 읽기 쉽게 */
export const roundMinutesLabel = (v) => {
  const n = normalizeRoundMinutes(v);
  if (n < 60) return `${n}분`;
  const h = Math.floor(n / 60);
  const m = n % 60;
  return m ? `${h}시간 ${m}분` : `${h}시간`;
};

/* ============================================================
   화면 이름 — 한 곳에서만 정한다.

   안내 문구에 "운영진이 [회원] 화면에서 …" 라고 적어 뒀는데 실제 메뉴는
   [회원 목록]이었다. 이런 어긋남은 사용자가 그 메뉴를 못 찾게 만든다.
   메뉴도 안내 문구도 여기 값을 쓰고, 테스트가 어긋남을 잡는다.
   ============================================================ */
export const SCREEN = {
  profile: '내 프로필',
  grades: '등급 배정',
  myfees: '내 회비',
  rank: '내 기록·랭킹',
  ntrp: 'NTRP 등급',
  tournament: '클럽 대회',
  clubmatch: '클럽 교류전',
  polls: '참가투표',
  board: '게시판',
  members: '회원 목록',
  guest: '게스트 모집',
  courts: '코트 검색',
  coaches: '코치 찾기',
  opens: '대회 찾기',
  coachreview: '코치 승인·광고비',
  appops: '앱 운영 관리',
  joinreq: '가입 신청',
  invite: '클럽 초대',
  attendance: '출석',
  fees: '회비·지출',
  reconcile: '입금 대사',
  dunning: '회비 현황',
  feemgmt: '회비 관리',
  settlement: '결산·회계보고',
  handover: '총무 인수인계',
  venues: '코트장 관리',
  pairs: '커플·고정 페어',
  matchcfg: '대진 설정',
  settings: '클럽 설정',
  legal: '약관·개인정보',
  deleteaccount: '계정 삭제',
  more: '더보기',
  schedule: '일정',
  match: '대진표',
  levelup: '레벨업',
  home: '홈',
};

/** 안내 문구에 넣을 때 — "[회원 목록]" 형태로 */
export const screenRef = (key) => `[${SCREEN[key] || key}]`;

/** 코트 표면 */
export const SURFACES = ['하드', '클레이', '인조잔디', '실내'];

/** 한 경기 종료 점수(게임 수) */
export const END_SCORES = [4, 6, 8, 9];

/** 실력 조(조 미사용 클럽을 위해 '선택 안함' 포함).
    A 가 가장 높다. 클럽마다 쓰는 칸 수가 달라서(A~C, A~E …) 여섯 칸까지 둔다.
    같은 글자를 대회에서도 쓴다 — 대회 등급은 클럽 조와 따로 매긴다(lib/grades.js). */
export const GRADES = ['A', 'B', 'C', 'D', 'E', 'F'];
export const GRADE_NONE = '';   // 선택 안함
/** 조 → 편성용 실력 값(NTRP 가 없을 때만 쓴다). 대진·청백전·팀 리그가 같은 값을 쓴다 */
export const GRADE_SKILL = { A: 4.0, B: 3.5, C: 3.0, D: 2.5, E: 2.0, F: 1.5 };

/* ============================================================
   부수(급수) — 한국 동호회가 실제로 쓰는 실력 단위.
   대회 참가 자격이 대부분 "3부 이하", "오픈부" 처럼 부수로 걸려 있어서
   NTRP 보다 이쪽이 먼저 통한다. NTRP 는 참고 지표로 함께 보여준다.
   ============================================================ */
export const BUSU = [
  { key: '1부', label: '1부', desc: '선수 출신·상위 입상권', ntrp: [4.5, 7.0] },
  { key: '2부', label: '2부', desc: '전국 대회 입상권', ntrp: [4.0, 4.5] },
  { key: '3부', label: '3부', desc: '지역 대회 상위권', ntrp: [3.5, 4.0] },
  { key: '4부', label: '4부', desc: '동호회 중상위·게임 운영 가능', ntrp: [3.0, 3.5] },
  { key: '5부', label: '5부', desc: '동호회 입문~중급', ntrp: [2.0, 3.0] },
  { key: '오픈부', label: '오픈부', desc: '부수 구분 없이 참가', ntrp: [0, 7.0] },
];
export const BUSU_KEYS = BUSU.map((b) => b.key);
export const BUSU_NONE = '';

/** 부수 → 대략적인 NTRP 중앙값 (실력 매칭 보조용) */
export const busuToNtrp = (busu) => {
  const b = BUSU.find((x) => x.key === busu);
  if (!b || busu === '오픈부') return null;
  return (b.ntrp[0] + b.ntrp[1]) / 2;
};

/** 부수는 숫자가 작을수록 상위 — 정렬용 순위값 */
export const busuRank = (busu) => {
  const i = BUSU_KEYS.indexOf(busu);
  return i < 0 ? 99 : i;
};

/* ============================================================
   대회 형식
   ============================================================ */
export const TOURNAMENT_FORMAT = {
  GROUP_BRACKET: 'group_bracket',  // 예선 조별리그 → 본선 토너먼트 (기존)
  KDK: 'kdk',                      // 개인전 KDK
  TEAM_BLUE_WHITE: 'blue_white',   // 청백전 — 클럽을 두 팀으로 나눠 단체전
  TEAM_LEAGUE: 'team_league',      // 팀 리그 — 3팀 이상으로 나눠 돌려가며
  TEAM_CLUB: 'club_match',         // 클럽교류전 — 우리 클럽 vs 상대 클럽
};

export const TOURNAMENT_FORMATS = [
  {
    key: TOURNAMENT_FORMAT.GROUP_BRACKET,
    label: '조별리그 + 토너먼트',
    icon: '🏆',
    desc: '예선에서 조별로 돌린 뒤 상위 팀이 본선 토너먼트로 올라갑니다.',
  },
  {
    key: TOURNAMENT_FORMAT.KDK,
    label: 'KDK 개인전',
    icon: '🎯',
    desc: '4~8명 조에서 파트너를 바꿔가며 전원 같은 경기 수를 뜁니다. 개인 승수로 순위를 냅니다.',
  },
  {
    key: TOURNAMENT_FORMAT.TEAM_BLUE_WHITE,
    label: '청백전',
    icon: '🔵',
    desc: '클럽 회원을 청팀·백팀으로 나눠 단체전을 합니다. 이긴 경기 수를 합산해 팀 승부를 가립니다.',
  },
  {
    key: TOURNAMENT_FORMAT.TEAM_LEAGUE,
    label: '팀 리그 (3팀 이상)',
    icon: '🚩',
    desc: '인원을 3~8개 팀으로 나눠 팀끼리 돌려가며 붙습니다. 팀 점수를 합산해 순위를 냅니다. '
      + '인원이 많아 두 팀으로는 대기가 길어질 때 씁니다.',
  },
];

/* 클럽 교류전은 여기서 빠졌다.

   예전에는 대회의 한 형식이었고 상대 클럽 선수를 손으로 다 쳐 넣었다.
   지금은 [클럽 교류전] 화면에서 상대 클럽을 검색해 초대하고, 상대가
   자기 명단을 직접 넣는다 — 두 클럽이 같이 보는 문서라 대회(우리 클럽
   안의 기록)와는 구조가 다르다.

   두 길을 다 열어 두면 "어디로 만들어야 하지"가 되고, 옛 길로 만든
   교류전은 상대가 볼 수 없다. 그래서 새로 만드는 길은 하나로 둔다.
   TOURNAMENT_FORMAT.TEAM_CLUB 과 TEAM_SIDES 는 남긴다 — 예전에 만든
   교류전 기록이 아직 열려야 하기 때문이다. */

/** 단체전(청백전·교류전) 팀 이름 기본값 */
export const TEAM_SIDES = {
  [TOURNAMENT_FORMAT.TEAM_BLUE_WHITE]: [
    { key: 'A', name: '청팀', color: '#1d4ed8', bg: '#eff6ff' },
    { key: 'B', name: '백팀', color: '#334155', bg: '#f8fafc' },
  ],
  [TOURNAMENT_FORMAT.TEAM_CLUB]: [
    { key: 'A', name: '우리 클럽', color: '#0d7a5f', bg: '#e7f6f1' },
    { key: 'B', name: '상대 클럽', color: '#be123c', bg: '#fff1f2' },
  ],
};

/* ============================================================
   참가투표 — 일정 RSVP 와 별개로, 아무 주제나 물어보는 투표
   (회식 날짜, 유니폼 색, 대회 참가 의사 등)
   ============================================================ */
export const POLL_TYPE = {
  ATTEND: 'attend',   // 참가 여부 (참가/불참)
  CHOICE: 'choice',   // 선택지 투표
};
/**
 * 참가 여부 투표의 선택지.
 *
 * ⚠️ '미정'을 뺐다. 취향이 아니라 운영 문제다 — 선택지에 미정이 있으면
 *    확실하지 않은 사람이 전부 거기로 몰린다. 고르기 제일 편하고 아무
 *    책임도 안 지는 칸이기 때문이다. 그러면 총무는 몇 명이 오는지 모른
 *    채로 코트를 잡아야 하고, 결국 단톡방에서 한 명씩 다시 묻게 된다.
 *    투표를 한 이유가 사라진다.
 *
 * ⚠️ 이미 '미정'으로 찍힌 표가 있다. 그래서 아래 값을 지우지 않았다 —
 *    지우면 그 표는 어느 칸에도 안 들어가서 "12명 참여"인데 칸 합은
 *    9명인 상태가 된다. 숫자가 안 맞는 화면은 아무도 못 믿는다.
 *    예전 표가 있을 때만 읽기 전용 칸으로 같이 보여 준다.
 */
export const POLL_ATTEND_OPTIONS = [
  { key: 'yes', label: '참가' },
  { key: 'no', label: '불참' },
];

/** 예전에 찍힌 '미정' 표를 보여 줄 때만 쓴다. 새로 고를 수는 없다. */
export const POLL_ATTEND_LEGACY = { key: 'maybe', label: '미정 (예전 응답)' };

/** 회비 납부 주기 */
export const FEE_CYCLE = { MONTHLY: 'monthly', YEARLY: 'yearly' };

/** 용품 광고 카테고리 */
/* 용품 카테고리 — 앱 주인이 정한 묶음(라켓 / 악세사리 / 보강재료 / 보조)을
   매장에서 흔히 쓰는 말로 맞췄다.
     「보강재료」(납·스트링 세이버 등) → 「라켓 튜닝」: 납작업·댐퍼를 흔히 "튜닝"이라 부른다
     「보조」(무릎·손목 보호대)        → 「보호대」: 찾는 사람이 먼저 떠올리는 말
     「악세사리」                      → 표준어 「액세서리」
   ⚠️ 예전 값 '스트링·소모품' 은 gearView.js 가 '스트링'으로 읽는다(지우지 말 것). */
export const GEAR_CATEGORIES = [
  '라켓', '스트링', '그립', '라켓 튜닝', '보호대', '신발', '의류', '가방', '공', '액세서리', '기타',
];
/** 등록할 때 카테고리 아래 보여 줄 예 — 어디에 넣을지 헷갈리지 않게 */
export const GEAR_CATEGORY_HINT = {
  라켓: '완성 라켓',
  스트링: '폴리·멀티·나일론·거트',
  그립: '오버그립·리플레이스먼트 그립',
  '라켓 튜닝': '납 테이프·진동 댐퍼·스트링 세이버',
  보호대: '무릎·손목·팔꿈치 보호대·테이핑',
  신발: '테니스화·깔창',
  의류: '상의·하의·스커트·양말',
  가방: '라켓 가방·백팩',
  공: '테니스공·볼 캔',
  액세서리: '모자·손목밴드·볼 홀더·타월',
  기타: '',
};

/** 원포인트 레슨 영역 */
export const TIP_CATEGORIES = ['포핸드', '백핸드', '발리', '서브', '스매시', '풋워크', '전술', '기타'];
