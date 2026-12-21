/* ============================================================
   클럽에서 정식으로 나가기 — 다른 클럽으로 옮길 때 · 계정을 지울 때 같이 쓴다
   (2026-12-21)

   왜 필요한가
     한 계정은 한 클럽에만 속한다(users/{uid}.clubId). 그런데 이미 클럽이 있는
     사람이 [새 클럽 만들기]·[다른 클럽 찾기]로 다른 클럽에 들어가면 clubId 만
     새 클럽으로 바뀌고, 이전 클럽의 회원 문서(역할·연락처·알림 토큰)는 그대로
     남았다. 앱에서는 다시 볼 길이 없는데 이전 클럽에는 회장으로 남아 있고,
     계정을 지워도 그 클럽은 정리되지 않았다 — 개인정보처리방침("계정을 삭제하면
     연락처·알림 정보를 지웁니다")과 어긋난다.

   무엇을 하나 (계정 삭제와 같은 규칙 — src/lib/accountDelete.js)
     1) 회장 승계: 내가 유일한 회장이면 운영진 전원(없으면 남은 회원 전원)을 회장으로.
        클럽 소유자(ownerId)가 나였으면 첫 승계자에게 넘긴다. 아무도 없으면 빈 클럽으로 닫는다.
     2) 회원 문서를 지우지 않고 비운다: 이름·성별·조만 남기고(지난 대진표·정산을 읽으려고)
        연락처·알림 토큰을 지우고, 역할은 회원으로, 상태는 「탈퇴」.
     같은 클럽에 다시 들어오면 회원 문서가 새로 쓰여 그대로 이어진다(문서 id = uid).

   어느 클럽을 정리하나 — users/{uid}.clubHistory
     2026-12-21 부터 들어간 클럽을 계정에 적어 둔다(auth.js rememberClub).
     그 전에 남은 것은 앱을 켤 때 지금 클럽만 적히므로, 예전에 남은 다른 클럽은
     관리자 작업 「club-history」(scripts/app-admin.cjs)로 한 번 채운다.

   ⚠️ 자동으로 나가게 하지 않는다. 사용자가 다른 클럽 가입·생성을 **마친 뒤**에만,
      또는 계정 삭제 때만 부른다. 가입에 실패하면 이전 클럽은 그대로다.
   ============================================================ */
import { doc, getDoc, getDocs, collection } from 'firebase/firestore';
import { db } from '../../firebaseConfig';
import {
  promoteToPresidents, handOverClub, closeEmptyClub, wipeMember,
} from './firestore';
import {
  successionPlan, WIPE_FIELDS, emptyClubPatch, alreadyLeft, leavePatch,
} from './accountDelete.js';

/* 판단(이미 나갔나·비울 내용·정리할 클럽)은 accountDelete.js 에 둔다 — 휴대폰 없이 검사한다 */
export { otherClubs } from './accountDelete.js';

/**
 * 한 클럽에서 정식으로 나간다.
 * @param members 그 클럽 회원 목록(이미 들고 있으면 넘긴다 — 없으면 읽는다)
 * @returns {{ ok, skipped?, plan?, reason? }}
 */
export async function retireFromClub(clubId, uid, members = null) {
  if (!clubId || !uid) return { ok: false, reason: 'no-club' };
  let list = members;
  try {
    if (!list) {
      const snap = await getDocs(collection(db, 'clubs', clubId, 'members'));
      list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    }
  } catch (e) {
    /* 읽을 수 없으면 이미 회원이 아니다(회원 문서가 없다) — 정리할 것이 없다 */
    return { ok: true, skipped: 'not-member' };
  }
  const myDoc = list.find((m) => m.id === uid);
  if (alreadyLeft(myDoc)) return { ok: true, skipped: 'already-left' };

  const plan = successionPlan(uid, list);
  if (plan.needed) {
    if (plan.orphan) {
      await closeEmptyClub(clubId, emptyClubPatch());
    } else if (plan.promote.length) {
      await promoteToPresidents(clubId, plan.promote);
      /* 소유자가 나였을 때만 넘긴다 — 다른 사람이 소유자면 그대로 */
      let ownerId = null;
      try { ownerId = (await getDoc(doc(db, 'clubs', clubId))).data()?.ownerId || null; } catch (e) { ownerId = null; }
      if (!ownerId || ownerId === uid) await handOverClub(clubId, plan.promote[0]);
    }
  }
  await wipeMember(clubId, uid, leavePatch(myDoc), WIPE_FIELDS);
  return { ok: true, plan };
}
