/* ============================================================
   가족 가계부 · 계정 삭제 — 판단만 하는 순수 함수 (scripts/test-household.mjs)
   실제 읽기·쓰기는 index.js 가 이 결과(계획)를 보고 한다. Court 의 socialAuth.js 와 같은 나눔.

   가계부(household) 모양: { id, ownerUid, memberUids[], members: { uid: { name, role, joinedAt } } }
   개인 가계부 id = 그 사람 uid.
   ============================================================ */

const INVITE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const INVITE_LEN = 8;
const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** 초대 코드 만들기 — randomInt(n) 은 0..n-1 (서버는 crypto.randomInt) */
function makeInviteCode(randomInt) {
  let s = '';
  for (let i = 0; i < INVITE_LEN; i += 1) s += INVITE_ALPHABET[randomInt(INVITE_ALPHABET.length)];
  return s;
}

/** 사용자가 넣은 코드 정리 — 공백·하이픈 빼고 대문자. 모양이 틀리면 '' */
function cleanInviteCode(raw) {
  const s = String(raw || '').toUpperCase().replace(/[\s-]/g, '');
  if (s.length !== INVITE_LEN) return '';
  for (const ch of s) if (!INVITE_ALPHABET.includes(ch)) return '';
  return s;
}

const others = (h, uid) => (h.memberUids || []).filter((u) => u !== uid);

/** 가입 순서(가장 먼저 들어온 사람부터) */
function membersByJoin(h, exceptUid) {
  const m = h.members || {};
  return others(h, exceptUid)
    .map((uid) => ({ uid, name: m[uid]?.name || '', joinedAt: Number(m[uid]?.joinedAt) || 0 }))
    .sort((a, b) => a.joinedAt - b.joinedAt || a.uid.localeCompare(b.uid));
}

/**
 * 초대 코드로 들어가기 — 되는지 판단
 * @param me        { uid, householdId }
 * @param current   지금 내 가계부(없으면 null)
 * @param target    코드가 가리키는 가계부
 * @param invite    { householdId, expiresAt }
 */
function joinDecision({ me, current, target, invite, now }) {
  if (!invite || !target) return { ok: false, code: 'not-found', error: '초대 코드를 찾을 수 없습니다. 코드를 다시 확인해 주세요.' };
  if (Number(invite.expiresAt) < now) return { ok: false, code: 'expired', error: '만료된 초대 코드입니다. 가족에게 새 코드를 받아 주세요.' };
  if (target.id === me.householdId || (target.memberUids || []).includes(me.uid)) {
    return { ok: false, code: 'already', error: '이미 이 가족 가계부에 들어와 있습니다.' };
  }
  /* 내가 소유한 가계부에 다른 가족이 있으면, 내가 나가면 그 가족이 주인 없는 가계부에 남는다 */
  if (current && current.ownerUid === me.uid && others(current, me.uid).length > 0) {
    return { ok: false, code: 'owner-with-members', error: '내 가계부에 함께 쓰는 가족이 있어 다른 가계부에 들어갈 수 없습니다. 먼저 내 가족 공유를 해제해 주세요.' };
  }
  return {
    ok: true,
    /* 남의 가계부 구성원이었다면 거기서 빠진다(내 개인 가계부는 그대로 남는다) */
    leaveFrom: current && current.ownerUid !== me.uid ? current.id : null,
  };
}

/**
 * 가족 공유에서 나가기
 *  · 구성원: 그 가계부에서 빠지고 내 개인 가계부로 돌아간다
 *  · 소유자: 가족 공유를 해제한다 — 다른 구성원은 각자 개인 가계부로 돌아가고, 가계부(데이터)는 소유자에게 남는다
 */
function leavePlan({ me, current }) {
  if (!current || others(current, me.uid).length === 0) {
    return { ok: false, code: 'not-shared', error: '가족과 함께 쓰는 가계부가 아닙니다.' };
  }
  if (current.ownerUid === me.uid) {
    return { ok: true, kind: 'dissolve', householdId: current.id, sendHome: others(current, me.uid) };
  }
  return { ok: true, kind: 'leave', householdId: current.id, sendHome: [me.uid] };
}

/**
 * 계정 삭제 계획
 * @param uid         지우는 사람
 * @param households  그 사람이 구성원인 모든 가계부(개인 가계부 포함)
 * @param opts        { groupAction: 'transfer' | 'dissolve', newOwnerUid }
 * @returns { ok, steps: [{ op, ... }] } | { ok:false, code, error, members? }
 *   op: 'deleteHousehold' (데이터째) | 'removeMember' | 'transferOwner' | 'sendHome' (그 사람을 개인 가계부로)
 */
function deletionPlan(uid, households, opts = {}) {
  const steps = [];
  for (const h of households) {
    if (h.ownerUid !== uid) {
      steps.push({ op: 'removeMember', householdId: h.id, uid });
      continue;
    }
    const rest = membersByJoin(h, uid);
    if (rest.length === 0) { steps.push({ op: 'deleteHousehold', householdId: h.id }); continue; }
    if (opts.groupAction !== 'transfer' && opts.groupAction !== 'dissolve') {
      return {
        ok: false, code: 'group-action-required',
        error: '함께 쓰는 가족이 있습니다. 가계부를 가족에게 넘길지, 가계부를 삭제할지 골라 주세요.',
        members: rest,
      };
    }
    if (opts.groupAction === 'transfer') {
      const to = opts.newOwnerUid || rest[0].uid;
      if (!rest.some((m) => m.uid === to)) return { ok: false, code: 'bad-new-owner', error: '가계부를 넘겨받을 가족이 올바르지 않습니다.' };
      steps.push({ op: 'transferOwner', householdId: h.id, from: uid, to });
      steps.push({ op: 'removeMember', householdId: h.id, uid });
    } else {
      rest.forEach((m) => steps.push({ op: 'sendHome', uid: m.uid }));
      steps.push({ op: 'deleteHousehold', householdId: h.id });
    }
  }
  return { ok: true, steps };
}

/** 계정 삭제는 최근 로그인(본인 확인) 직후에만 — Firebase 토큰의 auth_time(초) */
const REAUTH_WINDOW_SEC = 5 * 60;
const recentlyAuthed = (authTimeSec, nowMs) => !!authTimeSec && nowMs / 1000 - Number(authTimeSec) <= REAUTH_WINDOW_SEC;

/** 웹 삭제 요청 입력 검사 */
function cleanDeletionRequest(body) {
  const email = String(body?.email || '').trim().toLowerCase().slice(0, 320);
  const message = String(body?.message || '').trim().slice(0, 1000);
  const ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  return ok ? { ok: true, email, message } : { ok: false, error: '이메일 형식이 올바르지 않습니다.' };
}

module.exports = {
  INVITE_ALPHABET, INVITE_LEN, INVITE_TTL_MS,
  makeInviteCode, cleanInviteCode, membersByJoin, joinDecision, leavePlan, deletionPlan,
  REAUTH_WINDOW_SEC, recentlyAuthed, cleanDeletionRequest,
};
