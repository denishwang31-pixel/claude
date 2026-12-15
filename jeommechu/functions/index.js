/* ============================================================
   점메추리알 서버 함수 (Firebase Cloud Functions 2세대, 서울 리전)

   nearby   근처 가게 찾기 — 카카오 로컬 API 중계 (nearby.js)

   ⚠️ Cloud Functions 는 Firebase 「Blaze(종량제)」 요금제에서만 올라간다.
      점심 앱 규모에서는 무료 사용량 안에 든다. 대신 콘솔에서 예산 알림을 걸어 둘 것(RELEASE.md).

   키: KAKAO_REST_KEY — 저장소에 없다. 배포 workflow(jeommechu-server.yml)가
       GitHub Secrets 의 JEOMMECHU_KAKAO_REST_KEY 를 러너 안에서 functions/.env 로 적어 싣는다.
   ============================================================ */
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { setGlobalOptions } = require('firebase-functions/v2');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue, Timestamp } = require('firebase-admin/firestore');
const { searchNearby, NearbyError } = require('./nearby');

initializeApp();
// maxInstances: 누가 함수를 마구 불러도 동시에 뜨는 서버 수(=요금)가 여기서 막힌다.
setGlobalOptions({ region: 'asia-northeast3', maxInstances: 5, memory: '256MiB', timeoutSeconds: 10 });

/* 같은 사람이 짧은 시간에 너무 많이 부르면 끊는다(카카오 쿼터 보호).
   서버 인스턴스 메모리에만 있는 대략적인 제한이다 — 저장하지 않는다. */
const hits = new Map();
function tooMany(uid) {
  const now = Date.now();
  const arr = (hits.get(uid) || []).filter((t) => now - t < 60_000);
  arr.push(now);
  hits.set(uid, arr);
  if (hits.size > 5000) hits.clear();
  return arr.length > 20; // 1분에 20번
}

/* 위치정보법: 위치정보 이용·제공 사실 확인자료를 자동으로 기록·보존해야 한다.
   좌표·검색어는 남기지 않고 "누가(익명 uid)·언제·무엇에·어디로"만 남긴다.
   expireAt 이 지나면 Firestore TTL 이 지운다(콘솔에서 TTL 정책을 켜야 한다 — RELEASE.md).
   보존 기간 200일: 법이 정한 6개월보다 조금 길게. */
async function ledger(uid) {
  const expire = Timestamp.fromMillis(Date.now() + 200 * 24 * 3600 * 1000);
  await getFirestore().collection('lbsLedger').add({
    uid, at: FieldValue.serverTimestamp(), purpose: 'nearby-search', providedTo: 'kakao-local-api', expireAt: expire,
  });
}

exports.nearby = onCall(async (req) => {
  // 앱의 익명 로그인을 거친 호출만 받는다(브라우저에서 아무나 두드리지 못하게).
  if (!req.auth) throw new HttpsError('unauthenticated', '로그인이 필요합니다.');
  if (tooMany(req.auth.uid)) throw new HttpsError('resource-exhausted', '잠시 뒤 다시 시도해 주세요.');
  try {
    const out = await searchNearby(req.data, { key: process.env.KAKAO_REST_KEY, fetch });
    if (out.usedLocation) {
      // 기록 실패로 검색까지 막지는 않되, 실패는 로그로 남긴다(좌표 없이).
      await ledger(req.auth.uid).catch((e) => console.error('lbsLedger 기록 실패', e && e.message));
    }
    return out;
  } catch (e) {
    if (e instanceof NearbyError) throw new HttpsError(e.code, e.message);
    console.error('nearby 실패', e && e.message);
    throw new HttpsError('internal', '가게를 찾지 못했습니다.');
  }
});
