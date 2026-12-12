/* ============================================================
   계정 삭제 — 카카오·네이버·구글 쪽 연결 끊기
   (화면에 띄우는 문구가 아니라 삭제 화면이 결과만 보고 판단한다 — 그래서 socialSignIn 의
    [G·S 번호] 규칙 밖에 따로 둔다)

   Court 계정만 지우면 카카오·네이버·구글 쪽 「연결된 서비스」에 Court 가 남는다.
   삭제 과정에서(로그인 계정을 지우기 **전에** — 우리 서버가 누구인지 확인해야 하므로) 끊는다.
   실패해도 삭제는 계속한다. 화면이 "직접 끊어 주세요"라고 알린다.
   서버 쪽: functions/socialAuth.js 「연결 끊기」
   ============================================================ */
import { socialUnlinkUrl } from './social';

/** 카카오·네이버 — 우리 서버가 본인 확인 때 맡아 둔 토큰으로 끊는다 */
export async function unlinkSocial() {
  try {
    const [{ auth }] = await Promise.all([import('../../firebaseConfig')]);
    const idToken = await auth.currentUser?.getIdToken?.();
    if (!idToken) return { ok: false, error: 'auth' };
    const r = await fetch(socialUnlinkUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ idToken }),
    });
    const j = await r.json().catch(() => ({}));
    return j && typeof j.ok === 'boolean' ? j : { ok: false, error: `http-${r.status}` };
  } catch (e) {
    return { ok: false, error: 'network' };
  }
}

/** 구글 — 본인 확인 때 받은 토큰을 구글에 반납하면 Court 의 접근 권한이 사라진다 */
export async function revokeGoogle(accessToken) {
  if (!accessToken) return { ok: false, error: 'no-token' };
  try {
    const r = await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(accessToken)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });
    return { ok: r.ok };
  } catch (e) {
    return { ok: false, error: 'network' };
  }
}

/** 애플 — 본인 확인 때 받은 authorizationCode 로 애플 토큰을 철회한다(애플 심사 요구사항: 계정 삭제 = 토큰 철회).
 *  Firebase 가 대신 애플에 철회를 보낸다 — Firebase 콘솔의 Apple 설정에 팀 ID·키 ID·비공개 키(.p8)가 있어야 한다.
 *  코드는 5분 안에 한 번만 쓸 수 있다(본인 확인 4분 안에 삭제하므로 맞다). */
export async function revokeApple(authorizationCode) {
  if (!authorizationCode) return { ok: false, error: 'no-code' };
  try {
    const [{ revokeAccessToken }, { auth }] = await Promise.all([import('firebase/auth'), import('../../firebaseConfig')]);
    await revokeAccessToken(auth, authorizationCode);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String(e?.code || 'revoke') };
  }
}

export default { unlinkSocial, revokeGoogle, revokeApple };
