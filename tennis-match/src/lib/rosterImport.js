/* ============================================================
   명단 붙여넣기로 오프라인 회원 여러 명 등록 + 코트장 배정 (2026-12-29)

   카톡에 도는 명단을 그대로 붙여 넣는다 — 한 번에 코트장 하나.
     6시 남(14): 쿨쿨, 데니스, 밤송이
     6시 여(6): 테랑이, 은
   줄의 「:」 앞에 남·여가 있으면 그 성별, 뒤는 쉼표로 나눈 닉네임.

   규칙(앱 주인)
     · 같은 닉네임의 회원(앱 가입자 포함)이 있으면 새로 만들지 않고 그 회원에 코트장만 **더한다**.
       기존 코트장은 지우지 않는다. 기존 회원의 성별·이름은 바꾸지 않는다.
     · 같은 사람이 다른 시간 명단에도 있으면(코트장 두 곳) 두 번째 붙여넣기에서 기존 회원으로 잡혀 겸소속이 된다.
     · 이름이 비슷하지만 똑같지 않은 경우(원 ↔ 이선원)는 합치지 않는다 — 새로 만들고, 확인 목록으로만 보여 준다.
       합칠지는 총무가 회원 목록의 「앱에 가입한 오프라인 회원」에서 정한다.
   ============================================================ */
import { cleanName } from './reconcile.js';

const alive = (m) => m && m.id && m.deleted !== true && m.status !== '탈퇴';

/** 붙여넣은 글 → [{ name, gender: 'M'|'F'|'' }] (같은 닉네임은 한 번) */
export function parseRoster(text) {
  const out = [];
  const seen = new Set();
  String(text || '').split(/\r?\n/).forEach((line) => {
    const raw = line.trim();
    if (!raw) return;
    const i = raw.search(/[:：]/);
    const head = i >= 0 ? raw.slice(0, i) : '';
    const body = i >= 0 ? raw.slice(i + 1) : raw;
    const gender = /여/.test(head) ? 'F' : /남/.test(head) ? 'M' : '';
    body.split(/[,，、·\n]/).map((s) => s.trim()).filter(Boolean).forEach((name) => {
      const key = cleanName(name) || name;
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ name: name.slice(0, 20), gender });
    });
  });
  return out;
}

/** 이름이 비슷한가 — 한쪽이 다른 쪽에 들어 있으면(원 ↔ 이선원). 똑같으면 비슷한 게 아니라 같은 사람 */
const similar = (a, b) => {
  const x = cleanName(a); const y = cleanName(b);
  return !!x && !!y && x !== y && (x.includes(y) || y.includes(x));
};

/**
 * 등록 계획.
 * @returns {{ create: {name, gender}[], addVenue: {id, name}[], already: {id, name}[],
 *             dupNames: {name, ids}[], check: {name, like: string[]}[] }}
 *   create   새 오프라인 회원으로 만든다
 *   addVenue 같은 닉네임의 기존 회원 — 코트장만 더한다
 *   already  이미 그 코트장에 있다(아무것도 안 함)
 *   dupNames 같은 닉네임이 클럽에 둘 이상 — 누군지 몰라 건너뛴다(총무가 직접)
 *   check    새로 만들지만 비슷한 이름의 회원이 있다 — 합치지 않고 알려만 준다
 */
export function planRoster(entries, members, venueId) {
  const list = (members || []).filter(alive);
  const plan = { create: [], addVenue: [], already: [], dupNames: [], check: [] };
  (entries || []).forEach((e) => {
    const key = cleanName(e.name);
    const same = list.filter((m) => cleanName(m.name) === key || (m.nickname && cleanName(m.nickname) === key));
    if (same.length > 1) { plan.dupNames.push({ name: e.name, ids: same.map((m) => m.id) }); return; }
    if (same.length === 1) {
      const m = same[0];
      if ((m.venueIds || []).includes(venueId)) plan.already.push({ id: m.id, name: m.name });
      else plan.addVenue.push({ id: m.id, name: m.name });
      return;
    }
    plan.create.push({ name: e.name, gender: e.gender || 'M', genderGuessed: !e.gender });
    const like = list.filter((m) => similar(e.name, m.name)).map((m) => m.name);
    if (like.length) plan.check.push({ name: e.name, like: like.slice(0, 4) });
  });
  return plan;
}

/**
 * 같은 이름(또는 닉네임)의 회원 — 한 명씩 추가할 때 중복 등록을 막는다(2026-12-31, 앱 주인).
 * 공백·기호·대소문자 차이는 같은 이름으로 본다(cleanName). 탈퇴·삭제된 회원은 보지 않는다.
 * @returns {object|null}
 */
export function sameNameMember(members, name) {
  const key = cleanName(name);
  if (!key) return null;
  return (members || []).filter(alive)
    .find((m) => cleanName(m.name) === key || (m.nickname && cleanName(m.nickname) === key)) || null;
}

/** 이미 생긴 중복 — 같은 이름이 둘 이상인 묶음. [{ name, ids, offline }] (offline = 그중 앱 없는 회원 수) */
export function duplicateNames(members) {
  const by = new Map();
  (members || []).filter(alive).forEach((m) => {
    const key = cleanName(m.name);
    if (!key) return;
    if (!by.has(key)) by.set(key, []);
    by.get(key).push(m);
  });
  return [...by.values()].filter((g) => g.length > 1).map((g) => ({
    name: g[0].name,
    ids: g.map((m) => m.id),
    offline: g.filter((m) => String(m.id).startsWith('local:')).length,
  }));
}

export default { parseRoster, planRoster, sameNameMember, duplicateNames };
