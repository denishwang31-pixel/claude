/* ============================================================
   우리집 가계부 — Cloud Functions (서울 asia-northeast3)

   앱이 부르는 것 (httpsCallable)
     createInvite      가족 초대 코드 만들기(소유자만, 7일 유효, 예전 코드는 지움)
     joinHousehold     초대 코드로 가족 가계부에 들어가기
     leaveHousehold    가족 공유에서 나가기(구성원) / 해제하기(소유자)
     deleteAccount     회원 탈퇴 — 가계부 정리 + 사용자 문서 + 로그인 계정 삭제

   웹(호스팅)이 부르는 것 (firebase.json rewrites)
     /auth/**                 socialAuth — 카카오·네이버 로그인 (Court 와 같은 코드, functions/socialAuth.js)
     /api/deletion-request    deletionRequest — 앱을 지운 사람의 계정 삭제 요청(웹 폼)

   판단은 householdLogic.js(순수 함수, 검사 있음), 여기는 읽고 쓰기만 한다.
   ⚠️ 이 함수들은 보안 규칙을 거치지 않는다(관리자 권한). 그래서 모든 입력을 여기서 다시 검사하고,
      호출한 사람(request.auth.uid)만 기준으로 움직인다 — 다른 uid 를 인자로 받지 않는다.
   ============================================================ */
const { onCall, onRequest, HttpsError } = require('firebase-functions/v2/https');
const { logger } = require('firebase-functions/v2');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');
const { randomInt, createHash } = require('node:crypto');
const L = require('./householdLogic');
const socialAuthLib = require('./socialAuth');

initializeApp();
const db = getFirestore();
const REGION = { region: 'asia-northeast3' };
const CALL = { ...REGION, maxInstances: 10, enforceAppCheck: false };

const userRef = (uid) => db.collection('users').doc(uid);
const hhRef = (hid) => db.collection('households').doc(hid);
const fail = (code, message, details) => { throw new HttpsError(code, message, details); };
const needAuth = (req) => {
  const uid = req.auth?.uid;
  if (!uid) fail('unauthenticated', '로그인이 필요합니다.');
  return uid;
};
const readHousehold = async (hid, tx) => {
  if (!hid) return null;
  const snap = tx ? await tx.get(hhRef(hid)) : await hhRef(hid).get();
  return snap.exists ? { id: snap.id, ...snap.data() } : null;
};
const myName = async (uid) => {
  const u = await userRef(uid).get();
  if (u.exists && u.data().name) return String(u.data().name).slice(0, 40);
  try { const a = await getAuth().getUser(uid); return (a.displayName || a.email || '').slice(0, 40); } catch (e) { return ''; }
};

/* 그 사람을 개인 가계부(id = uid)로 돌려보낸다 — 없으면 만든다(예전에 지워졌거나 넘겨준 경우)
   ⚠️ 트랜잭션은 읽기를 모두 마친 뒤에 써야 한다. 그래서 읽기(readHome)와 쓰기(writeHome)를 나눴다. */
const readHome = (tx, uid) => tx.get(hhRef(uid));
function writeHome(tx, uid, homeSnap, name, now) {
  const fresh = (id) => tx.set(hhRef(id), {
    ownerUid: uid, memberUids: [uid], members: { [uid]: { name: name || '', role: 'owner', joinedAt: now } },
    name: '', createdAt: now, updatedAt: now,
  });
  let homeId = uid;
  if (!homeSnap.exists) fresh(uid);
  else if (homeSnap.data().ownerUid !== uid) {
    /* 내 uid 이름의 가계부를 예전에 가족에게 넘겨준 경우 — 넘겨받은 가계부에 끼어들지 않게 다른 id */
    homeId = `${uid}_home`;
    fresh(homeId);
  }
  tx.set(userRef(uid), { householdId: homeId, updatedAt: now }, { merge: true });
}

/* ---------------- 초대 코드 ---------------- */
exports.createInvite = onCall(CALL, async (req) => {
  const uid = needAuth(req);
  const now = Date.now();
  const user = (await userRef(uid).get()).data() || {};
  const h = await readHousehold(user.householdId);
  if (!h) fail('failed-precondition', '가계부를 찾을 수 없습니다. 앱을 다시 열어 주세요.');
  if (h.ownerUid !== uid) fail('permission-denied', '초대 코드는 가계부를 만든 사람만 만들 수 있습니다.');

  let code = '';
  for (let i = 0; i < 5 && !code; i += 1) {
    const c = L.makeInviteCode(randomInt);
    if (!(await db.collection('inviteCodes').doc(c).get()).exists) code = c;
  }
  if (!code) fail('unavailable', '잠시 후 다시 시도해 주세요.');
  const expiresAt = now + L.INVITE_TTL_MS;
  const batch = db.batch();
  if (h.inviteCode) batch.delete(db.collection('inviteCodes').doc(h.inviteCode));
  batch.set(db.collection('inviteCodes').doc(code), { householdId: h.id, createdBy: uid, expiresAt, createdAt: now });
  batch.update(hhRef(h.id), { inviteCode: code, inviteExpiresAt: expiresAt, updatedAt: now });
  await batch.commit();
  return { code, expiresAt };
});

exports.joinHousehold = onCall(CALL, async (req) => {
  const uid = needAuth(req);
  const code = L.cleanInviteCode(req.data?.code);
  if (!code) fail('invalid-argument', '초대 코드는 영문·숫자 8자리입니다.');
  const name = await myName(uid);
  const now = Date.now();
  return db.runTransaction(async (tx) => {
    const inviteSnap = await tx.get(db.collection('inviteCodes').doc(code));
    const invite = inviteSnap.exists ? inviteSnap.data() : null;
    const userSnap = await tx.get(userRef(uid));
    const me = { uid, householdId: userSnap.exists ? userSnap.data().householdId : uid };
    const current = await readHousehold(me.householdId, tx);
    const target = invite ? await readHousehold(invite.householdId, tx) : null;
    const d = L.joinDecision({ me, current, target, invite, now });
    if (!d.ok) fail('failed-precondition', d.error, { code: d.code });

    if (d.leaveFrom) {
      tx.update(hhRef(d.leaveFrom), {
        memberUids: FieldValue.arrayRemove(uid), [`members.${uid}`]: FieldValue.delete(), updatedAt: now,
      });
    }
    tx.update(hhRef(target.id), {
      memberUids: FieldValue.arrayUnion(uid),
      [`members.${uid}`]: { name, role: 'member', joinedAt: now },
      updatedAt: now,
    });
    tx.set(userRef(uid), { householdId: target.id, updatedAt: now }, { merge: true });
    return { ok: true, householdId: target.id };
  });
});

exports.leaveHousehold = onCall(CALL, async (req) => {
  const uid = needAuth(req);
  const now = Date.now();
  /* 돌려보낼 사람들의 이름(개인 가계부를 새로 만들 때 씀) — 트랜잭션 밖에서 미리 */
  const user = (await userRef(uid).get()).data() || {};
  const pre = await readHousehold(user.householdId);
  const names = {};
  Object.entries(pre?.members || {}).forEach(([k, v]) => { names[k] = v?.name || ''; });

  return db.runTransaction(async (tx) => {
    const userSnap = await tx.get(userRef(uid));
    const current = await readHousehold(userSnap.data()?.householdId, tx);
    const plan = L.leavePlan({ me: { uid }, current });
    if (!plan.ok) fail('failed-precondition', plan.error, { code: plan.code });
    const homes = await Promise.all(plan.sendHome.map((who) => readHome(tx, who)));   // 읽기 먼저
    plan.sendHome.forEach((who, i) => writeHome(tx, who, homes[i], names[who], now));
    const patch = { updatedAt: now };
    plan.sendHome.forEach((who) => { patch[`members.${who}`] = FieldValue.delete(); });
    patch.memberUids = FieldValue.arrayRemove(...plan.sendHome);
    if (plan.kind === 'dissolve') { patch.inviteCode = FieldValue.delete(); patch.inviteExpiresAt = FieldValue.delete(); }
    tx.update(hhRef(plan.householdId), patch);
    if (plan.kind === 'dissolve' && current.inviteCode) tx.delete(db.collection('inviteCodes').doc(current.inviteCode));
    return { ok: true, kind: plan.kind };
  });
});

/* ---------------- 회원 탈퇴 ---------------- */
exports.deleteAccount = onCall({ ...CALL, timeoutSeconds: 300, memory: '512MiB' }, async (req) => {
  const uid = needAuth(req);
  /* 본인 확인 직후에만 — 앱이 비밀번호·소셜 재로그인으로 새 토큰을 받은 뒤 부른다 */
  if (!L.recentlyAuthed(req.auth.token?.auth_time, Date.now())) {
    fail('failed-precondition', '본인 확인 후 시간이 지났습니다. 다시 본인 확인을 해 주세요.', { code: 'reauth' });
  }
  const now = Date.now();
  const snap = await db.collection('households').where('memberUids', 'array-contains', uid).get();
  const households = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const plan = L.deletionPlan(uid, households, { groupAction: req.data?.groupAction, newOwnerUid: req.data?.newOwnerUid });
  if (!plan.ok) fail('failed-precondition', plan.error, { code: plan.code, members: plan.members || [] });

  const byId = Object.fromEntries(households.map((h) => [h.id, h]));
  for (const s of plan.steps) {
    if (s.op === 'transferOwner') {
      await hhRef(s.householdId).update({
        ownerUid: s.to, [`members.${s.to}.role`]: 'owner',
        inviteCode: FieldValue.delete(), inviteExpiresAt: FieldValue.delete(), updatedAt: now,
      });
      const old = byId[s.householdId]?.inviteCode;
      if (old) await db.collection('inviteCodes').doc(old).delete();
    } else if (s.op === 'removeMember') {
      await hhRef(s.householdId).update({
        memberUids: FieldValue.arrayRemove(s.uid), [`members.${s.uid}`]: FieldValue.delete(), updatedAt: now,
      });
    } else if (s.op === 'sendHome') {
      const name = Object.values(households).map((h) => h.members?.[s.uid]?.name).find(Boolean) || '';
      await db.runTransaction(async (tx) => writeHome(tx, s.uid, await readHome(tx, s.uid), name, now));
    } else if (s.op === 'deleteHousehold') {
      const old = byId[s.householdId]?.inviteCode;
      if (old) await db.collection('inviteCodes').doc(old).delete();
      /* 하위 컬렉션(거래·규칙·예산·설정)까지 통째로 */
      await db.recursiveDelete(hhRef(s.householdId));
    }
  }
  await db.collection('authUnlink').doc(uid).delete().catch(() => {});
  await userRef(uid).delete();
  await getAuth().deleteUser(uid);
  logger.info('account deleted', { steps: plan.steps.map((s) => s.op) });
  return { ok: true };
});

/* ---------------- 웹 계정 삭제 요청 ---------------- */
/* Google Play 「계정 삭제 URL」 — 앱을 지운 사람도 요청할 수 있어야 한다. 운영자가 본인 확인 후 처리.
   같은 곳(IP)에서 한 시간에 5번까지만 받는다. IP 는 해시로만 남긴다. */
exports.deletionRequest = onRequest({ ...REGION, cors: false, maxInstances: 3 }, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.status(405).json({ ok: false, error: 'POST 만 받습니다.' }); return; }
  const v = L.cleanDeletionRequest(req.body);
  if (!v.ok) { res.status(400).json({ ok: false, error: v.error }); return; }
  const ipKey = createHash('sha256').update(String(req.ip || 'unknown')).digest('hex').slice(0, 32);
  const hour = Math.floor(Date.now() / 3600000);
  const rl = db.collection('deletionRateLimits').doc(`${ipKey}_${hour}`);
  const allowed = await db.runTransaction(async (tx) => {
    const s = await tx.get(rl);
    const n = s.exists ? s.data().n : 0;
    if (n >= 5) return false;
    tx.set(rl, { n: n + 1, at: Date.now() });
    return true;
  });
  if (!allowed) { res.status(429).json({ ok: false, error: '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.' }); return; }
  await db.collection('deletionRequests').add({ email: v.email, message: v.message, createdAt: Date.now() });
  res.json({ ok: true });
});

/* ---------------- 카카오 · 네이버 로그인 (Court 와 같은 코드) ---------------- */
/* 로그인 결과를 state 이름으로 잠깐 맡겨 두는 곳 — 앱은 이 컬렉션을 못 읽는다(규칙에 없음) */
const HANDOFF = 'authHandoff';
const handoffStore = {
  async put(state, data) {
    await db.collection(HANDOFF).doc(state).set(data);
    const old = await db.collection(HANDOFF).where('at', '<', Date.now() - socialAuthLib.HANDOFF_TTL_MS).limit(20).get();
    await Promise.all(old.docs.map((d) => d.ref.delete()));
  },
  async take(state) {
    const ref = db.collection(HANDOFF).doc(state);
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return null;
      tx.delete(ref);
      return snap.data();
    });
  },
};
/* 탈퇴 때 카카오·네이버 연결을 끊으려고 잠깐 맡겨 두는 토큰 — 한 번 꺼내면 지운다 */
const UNLINK = 'authUnlink';
const unlinkStore = {
  async put(uid, data) {
    await db.collection(UNLINK).doc(uid).set(data);
    const old = await db.collection(UNLINK).where('at', '<', Date.now() - socialAuthLib.UNLINK_TTL_MS).limit(20).get();
    await Promise.all(old.docs.map((d) => d.ref.delete()));
  },
  async take(uid) {
    const ref = db.collection(UNLINK).doc(uid);
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return null;
      tx.delete(ref);
      return snap.data();
    });
  },
};

exports.socialAuth = onRequest({ ...REGION, cors: false, maxInstances: 5 }, async (req, res) => {
  const deps = {
    fetch, auth: getAuth(), env: process.env, handoff: handoffStore, unlinkStore,
    log: (...a) => console.warn('[socialAuth]', ...a),
  };
  res.set('Cache-Control', 'no-store');
  if (socialAuthLib.isUnlinkPath(req.path)) {
    if (req.method !== 'POST') { res.status(405).json({ ok: false, error: 'method' }); return; }
    try {
      const r = await socialAuthLib.handleUnlink(req.body || {}, deps);
      res.status(r.status).json(r.body);
    } catch (e) {
      deps.log('unlink-route', String(e?.message || e).slice(0, 120));
      res.status(200).json({ ok: false, error: 'server' });
    }
    return;
  }
  if (socialAuthLib.isResultPath(req.path)) {
    try {
      const r = await socialAuthLib.handleResult(req.query || {}, deps);
      res.status(r.status).json(r.body);
    } catch (e) {
      deps.log('result', String(e?.message || e).slice(0, 120));
      res.status(200).json({ pending: true });
    }
    return;
  }
  const url = await socialAuthLib.handle({ path: req.path, query: req.query }, deps);
  res.redirect(302, url);
});
