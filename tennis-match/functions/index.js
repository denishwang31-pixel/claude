/* ============================================================
   PHASE 3·4 — Cloud Functions (v2, Node 20)
   푸시 트리거 4종 + 기상청 단기예보 수집.
   배포: firebase deploy --only functions   (Blaze 요금제 필요 — 무료 쿼터 내 사용)
   날씨 키(선택): functions/.env 에 KMA_SERVICE_KEY=공공데이터포털_일반인증키
                 없어도 배포된다. 날씨 예보만 쉰다.
   ============================================================ */
const {
  onDocumentCreated, onDocumentUpdated, onDocumentDeleted, onDocumentWritten,
} = require('firebase-functions/v2/firestore');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue, Timestamp } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');
const { logger } = require('firebase-functions/v2');

initializeApp();
const db = getFirestore();
/* 기상청 키는 배포를 막지 않는다.

   예전에는 defineSecret + secrets:[…] 로 묶었다. 그러면 그 시크릿이
   Secret Manager 에 없을 때 배포가 통째로 실패한다. 실제로 그렇게 됐다 —
   쓰지도 않는 날씨 키 하나 때문에 참석 투표 알림도, 교류전 초대 푸시도
   올라가지 못했다. 곁가지 기능이 본 기능의 배포를 막으면 안 된다.

   그래서 런타임에 환경변수로 읽고, 없으면 그 함수만 조용히 쉰다.
   키를 넣는 방법은 두 가지이고 둘 다 process.env 로 들어온다.
     · functions/.env 파일에  KMA_SERVICE_KEY=발급키
     · 또는 시크릿을 만든 뒤 이 함수에 secrets 로 다시 묶는다 */
const kmaKey = () => process.env.KMA_SERVICE_KEY || '';

const REGION = { region: 'asia-northeast3' }; // 서울

const {
  normalizeAsk, dueAskKey, askTargetDates, pendingVoters, askMessage, pushWorthyChanges, changeDigest, inMeeting,
} = require('./rsvpAsk');
const { inviteMessage, responseMessage } = require('./clubMatch');
const { scorePushPlan, scorePushText } = require('./scoreReport');
const { onRequest } = require('firebase-functions/v2/https');
const rsvpLinkLib = require('./rsvpLink');
const meetingKind = require('./meetingKind');
const bookingLib = require('./bookingOpen');
const payReportLib = require('./payReport');
const mergeLib = require('./mergeMember');
const socialAuthLib = require('./socialAuth');
const {
  planAutoSend, unpaidMembers, summaryForManager,
  DUN_STAGES, recipientsFor, messageFor, canSend, dueDateOf,
} = require('./dunning');
const {
  billingScopes, membersInScope, feeDocKey, notifyRule,
} = require('./scope');

/** 운영 담당 — 참석 변경·미납 현황 같은 운영 알림을 받는 사람 */
/* 역할 — 겸임(roles 배열)까지 본다. src/lib/constants.js STAFF_ROLES 와 같게
   (회장 · 운영진 대표 · 총무 · 운영진 · 예전 '리드'/'책임리더') */
const STAFF = ['회장', '운영진 대표', '총무', '운영진', '리드', '책임리더'];
const rolesOf = (m) => (Array.isArray(m && m.roles) && m.roles.length ? m.roles : [(m && m.role) || '회원']);
const hasAnyRole = (m, list) => rolesOf(m).some((r) => list.includes(r));
const isStaff = (role) => STAFF.includes(role);
const isStaffM = (m) => hasAnyRole(m, STAFF);

/* ---------------- Expo Push 발송 헬퍼 ----------------

   응답을 읽어 죽은 토큰을 지운다.

   앱을 지우거나 기기를 바꾸면 그 토큰은 영영 못 받는 것이 된다.
   그런데 회원 문서에는 그대로 남아 있어서, 다음 발송 때도 그 토큰에
   또 쏜다. 쌓이면 "20명에게 보냈다"는데 실제로 받는 사람은 12명인
   상태가 되고, 발송 통계가 거짓말을 하기 시작한다.

   Expo 는 토큰마다 결과를 돌려주고, 못 쓰는 토큰에는
   DeviceNotRegistered 를 준다. 그걸 보고 지운다.
   토큰이 어느 회원 것인지 모르므로 컬렉션 그룹으로 찾아 지운다. */
async function dropDeadToken(token) {
  try {
    const hits = await db.collectionGroup('members')
      .where('pushToken', '==', token).get();
    await Promise.all(hits.docs.map((d) =>
      d.ref.update({ pushToken: FieldValue.delete() })));
    if (hits.size) logger.info('죽은 푸시 토큰 정리', hits.size, '건');
  } catch (e) {
    logger.warn('죽은 토큰 정리 실패', e);
  }
}

async function sendPush(tokens, title, body, data = {}) {
  const valid = [...new Set(tokens)].filter((t) => typeof t === 'string' && t.startsWith('ExponentPushToken'));
  if (!valid.length) return;
  for (let i = 0; i < valid.length; i += 100) {
    const batch = valid.slice(i, i + 100);
    const chunk = batch.map((to) => ({ to, title, body, data, sound: 'default' }));
    try {
      const res = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(chunk),
      });
      if (!res.ok) { logger.warn('push send non-200', await res.text()); continue; }

      /* 응답은 보낸 순서대로 온다. 실패한 자리의 토큰을 그대로 짚을 수 있다. */
      const json = await res.json().catch(() => null);
      const tickets = (json && json.data) || [];
      for (let k = 0; k < tickets.length; k += 1) {
        const t = tickets[k];
        if (!t || t.status !== 'error') continue;
        const reason = t.details && t.details.error;
        if (reason === 'DeviceNotRegistered') await dropDeadToken(batch[k]);
        else logger.warn('push 실패', reason || t.message);
      }
    } catch (e) { logger.error('push send failed', e); }
  }
}

/** 클럽 멤버들의 푸시 토큰 (filterFn 으로 대상 축소) */
async function clubTokens(clubId, filterFn = () => true) {
  const snap = await db.collection('clubs').doc(clubId).collection('members').get();
  return snap.docs
    .filter((d) => filterFn({ id: d.id, ...d.data() }))
    .map((d) => d.data().pushToken)
    .filter(Boolean);
}

/* ---------------- 1) 모임 생성 → 전체 알림 ---------------- */
exports.onMeetingCreated = onDocumentCreated({ ...REGION, document: 'clubs/{clubId}/meetings/{meetingId}' }, async (event) => {
  const mt = event.data?.data();
  if (!mt) return;
  /* 코트장 모임이면 그 코트장에 배정된 회원에게만(2026-12-31) */
  const tokens = await clubTokens(event.params.clubId, (m) => m.status === '활동' && inMeeting(m, mt));
  /* 회식·일반 모임은 제목과 종류로(2026-12-24, meetingKind.js) */
  const msg = meetingKind.newMeetingText(mt);
  await sendPush(tokens, msg.title, msg.body, { type: 'meeting', meetingId: event.params.meetingId });
});

/* ---------------- 2) 모임 갱신 → 대진 발표 / 우천 취소 ---------------- */
exports.onMeetingUpdated = onDocumentUpdated({ ...REGION, document: 'clubs/{clubId}/meetings/{meetingId}' }, async (event) => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  if (!before || !after) return;
  const { clubId, meetingId } = event.params;

  /* 오프라인 회원을 합치면서 다시 쓴 것 — 사람이 바꾼 게 아니다. 알림을 보내면
     "○○님이 참석으로 바꿨습니다"가 무더기로 간다. */
  if (mergeLib.isMergeWrite(before, after)) return;

  // 우천/기타 취소
  if (!before.canceled && after.canceled) {
    const tokens = await clubTokens(clubId, (m) => m.status === '활동' && inMeeting(m, after));
    await sendPush(tokens, meetingKind.isTennis(after) ? '🌧 모임 취소' : '📢 모임 취소',
      `${after.date} ${meetingKind.isTennis(after) ? '' : `${after.title || ''} `}모임이 취소되었습니다.`, { type: 'canceled', meetingId });
    return;
  }

  /* 정원·대기자 자동 승격(2026-12-24, meetingKind.js)
     1) 자리가 났는데 아직 대기('wait@시각')로 저장된 사람이 있으면 'yes' 로 바꿔 적고 끝낸다.
        이 쓰기가 다시 이 함수를 부르고, 그때 2)가 알림을 보낸다(같은 일을 두 번 하지 않게).
     2) 대기 → 참석으로 바뀐 사람에게 「참석 확정」, 운영진에게 한 통으로 묶어 알린다.
        앱(운영진·본인)이 먼저 바꿔 적어도 2)는 똑같이 동작한다. */
  if (!after.canceled) {
    const patch = meetingKind.promotionPatch(after);
    const ids = Object.keys(patch);
    if (ids.length) {
      const upd = {};
      ids.forEach((id) => { upd[`rsvp.${id}`] = 'yes'; upd[`rsvpBy.${id}`] = id; });
      await event.data.after.ref.update(upd).catch((e) => logger.warn('대기 승격 실패', String(e && e.message || e)));
      return;
    }
    const up = meetingKind.promotedBetween(before, after);
    if (up.length) {
      try {
        const memberSnap = await db.collection('clubs').doc(clubId).collection('members').get();
        const byId = {};
        const staff = [];
        memberSnap.docs.forEach((d) => {
          const m = d.data();
          byId[d.id] = m;
          if (isStaffM(m) && m.pushToken && !up.includes(d.id)) staff.push(m.pushToken);
        });
        const label = meetingKind.isTennis(after) ? '모임' : (after.title || meetingKind.KIND_LABEL[meetingKind.kindOf(after)]);
        const mine = up.map((id) => byId[id] && byId[id].pushToken).filter(Boolean);
        await sendPush(mine, '✅ 대기에서 참석 확정',
          `${after.date} ${after.time || ''} ${label} — 자리가 나서 참석으로 확정됐습니다. 못 가면 앱에서 불참으로 바꿔 주세요.`,
          { type: 'waitPromoted', meetingId });
        const names = up.map((id) => (byId[id] && byId[id].name) || '').filter(Boolean);
        await sendPush(staff, '👥 대기자 자동 참석',
          `${after.date} ${label} — ${names.slice(0, 3).join(', ')}${names.length > 3 ? ` 외 ${names.length - 3}명` : ''} 대기에서 참석으로 올라갔습니다.`,
          { type: 'waitPromoted', meetingId });
      } catch (e) { logger.warn('대기 승격 알림 실패', String(e && e.message || e)); }
    }
  }

  /* 참석을 바꾼 사람 → 운영진에게. 단, **정말 급한 것만**.

     ⚠️ 예전에는 바뀔 때마다 한 통씩 보냈다. 회원이 참석을 누를 때마다,
        불참으로 바꿀 때마다, 다시 참석으로 돌릴 때마다 회장 폰이
        울렸다. 회원이 서른 명이면 모임 하나에 알림이 수십 개다.
        그러면 사람은 알림을 꺼 버리고, 그 순간 **정말 중요한 알림도
        같이 죽는다**. 알림을 줄이는 일은 편의가 아니라 기능을 지키는
        일이다.

        이제 대진이 이미 편성된 뒤에 참석에서 빠진 경우만 보낸다 —
        그게 원래 이 알림을 만든 이유(짜 둔 대진에 구멍이 나는 사고)다.
        조건은 rsvpAsk.js 의 pushWorthyChanges 에 있고 검사가 본다.

     ⚠️ 여러 명이 한꺼번에 빠져도 **한 통**으로 묶는다. 한 명당 한 통씩
        보내면 명단을 손보는 순간 알림이 우수수 쏟아지고, 그때 사람은
        내용을 읽지 않고 전부 쓸어 버린다. */
  const changes = pushWorthyChanges(before, after);
  if (changes.length) {
    const club = (await db.collection('clubs').doc(clubId).get()).data() || {};
    const memberSnap = await db.collection('clubs').doc(clubId).collection('members').get();
    const nameById = {};
    const staffTokens = [];
    memberSnap.docs.forEach((d) => {
      const m = d.data();
      nameById[d.id] = m.name || '';
      if (isStaffM(m) && m.pushToken) staffTokens.push(m.pushToken);
    });
    if (staffTokens.length) {
      const msg = changeDigest(club.name, changes.map((ch) => nameById[ch.id]), after);
      await sendPush(staffTokens, msg.title, msg.body,
        { type: 'rsvpChanged', meetingId });
    }
  }

  /* 점수 확인 요청 — 상대 팀에게 "확인해 주세요", 아니라고 하면 넣은
     사람에게 "다시 넣어 주세요". 할 일이 생긴 사람에게만 간다.

     ⚠️ 이게 없으면 코트를 떠난 뒤에는 확인할 게 있다는 걸 아무도
        모른다. 점수는 영영 "확인 대기"에 남고, 두 팀이 확인하는
        방식 자체가 무너진다.
     ⚠️ 확정됐을 때는 보내지 않는다. 할 일이 없는 알림이 쌓이면
        사람은 알림을 끄고, 그러면 정말 필요한 알림도 같이 죽는다. */
  const plan = scorePushPlan(before, after);
  if (plan) {
    try {
      const memberSnap = await db.collection('clubs').doc(clubId).collection('members').get();
      const byId = {};
      memberSnap.docs.forEach((d) => { byId[d.id] = d.data(); });
      /* 게스트는 id 가 'g:이름' 이다 — 회원 문서가 없으니 이름을 id 에서 읽는다 */
      const nameOf = (id) => (byId[id] && byId[id].name)
        || (String(id).startsWith('g:') ? String(id).slice(2) : '');
      const tokens = plan.to.map((id) => byId[id] && byId[id].pushToken).filter(Boolean);
      const msg = scorePushText(plan, nameOf);
      if (tokens.length && msg) {
        await sendPush(tokens, msg.title, msg.body,
          { type: plan.kind === 'report' ? 'scoreConfirm' : 'scoreRejected', meetingId });
      }
    } catch (e) {
      /* 알림이 실패해도 점수 기록은 이미 끝났다. 여기서 던지면
         재시도가 걸려 같은 알림이 여러 번 갈 수 있다 — 남기고 끝낸다. */
      logger.warn('점수 알림 실패', { clubId, meetingId, err: String(e && e.message || e) });
    }
  }

  // 대진 발표(0 → n)
  if ((before.matches || []).length === 0 && (after.matches || []).length > 0) {
    const attendeeIds = new Set([
      ...Object.entries(after.rsvp || {}).filter(([, v]) => v === 'yes').map(([id]) => id),
      ...(after.guests || []).map((g) => g.uid).filter(Boolean),
    ]);
    const tokens = await clubTokens(clubId, (m) => attendeeIds.has(m.id));
    // 게스트(타 클럽) 토큰: users 프로필의 clubId 로 조회
    for (const g of after.guests || []) {
      if (!g.uid || tokens.length > 500) break;
      const u = await db.collection('users').doc(g.uid).get();
      const gClub = u.exists ? u.data().clubId : null;
      if (gClub) {
        const md = await db.collection('clubs').doc(gClub).collection('members').doc(g.uid).get();
        if (md.exists && md.data().pushToken) tokens.push(md.data().pushToken);
      }
    }
    await sendPush(tokens, '🎾 대진표 발표', `${after.date} 모임 대진이 확정되었습니다. 코트 배정을 확인하세요!`, { type: 'matches', meetingId });
  }
});

/* ================= 참석 투표 요청 =================
   총무가 단톡방에서 "아직 답 안 주신 분?"을 손으로 세지 않게 한다.

   두 갈래로 들어온다.
     자동 — 모임 6일 전·5일 전 정오(기본), 클럽마다 바꿈 (clubs/{id}.settings.rsvpAsk.sends)
     수동 — 총무가 [투표 요청]을 누름 (pushJobs 문서가 생김)

   어느 쪽이든 아직 답하지 않은 사람에게만 간다. 이미 참석이라고 한
   사람에게 또 물으면 알림이 성가신 것이 되고, 그러면 알림 자체를
   꺼 버린다 — 그 순간 이 기능은 죽는다. */

/** 대상에게 실제로 쏘고, 모임에 발송 기록을 남긴다 */
async function sendRsvpAsk(clubRef, meetingRef, meeting, targetIds, { auto, autoKey } = {}) {
  const memberSnap = await clubRef.collection('members').get();
  const wanted = targetIds ? new Set(targetIds) : null;
  /* 대상 판단은 앱과 같은 pendingVoters — 휴면·다른 코트장·이미 답한 사람은 빠진다.
     요청서가 만들어진 뒤 답한 사람도 여기서 빠진다(답한 사람에게 보내지 않는다). */
  const all = memberSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const tokens = pendingVoters(all, meeting)
    .filter((m) => !wanted || wanted.has(m.id))
    .map((m) => m.pushToken)
    .filter(Boolean);

  const patch = {};
  if (auto) patch['rsvpAsk.auto'] = auto;
  /* 자동 발송은 보낼 사람이 없어도 "그 차례는 끝났다"고 적는다 — 안 적으면
     30분마다 같은 차례를 다시 확인하며 헛돈다 */
  if (autoKey) patch[`rsvpAsk.autoSent.${autoKey}`] = true;
  if (!tokens.length) {
    if (Object.keys(patch).length) await meetingRef.update(patch);
    return 0;
  }

  const club = (await clubRef.get()).data() || {};
  const msg = askMessage(club.name, meeting, (club.settings || {}).rsvpAsk);
  await sendPush(tokens, msg.title, msg.body,
    { type: 'rsvpAsk', meetingId: meetingRef.id });

  await meetingRef.update({
    ...patch,
    'rsvpAsk.lastAt': new Date(),
    'rsvpAsk.count': FieldValue.increment(1),
    'rsvpAsk.lastTo': tokens.length,
  });
  return tokens.length;
}

/** 수동 — 총무가 [투표 요청]을 누르면 요청서 한 장이 생긴다 */
/* ---------------- 테스트 알림 ----------------

   왜 필요한가
     "알림이 안 와요"의 원인은 앱 쪽(토큰을 못 받음)일 수도, 서버 쪽
     (토큰을 못 찾음)일 수도, Expo 쪽(토큰이 죽음)일 수도 있다. 앱만 보면
     어느 쪽인지 알 수 없어서 며칠을 헤매게 된다.

     여기서는 서버가 "그 회원 문서에서 실제로 무엇을 읽었는지"를 결과에
     그대로 적어 돌려준다. 토큰이 없으면 없다고, Expo 가 거절하면 그
     사유를 적는다. 앱은 그걸 화면에 띄운다.

   보내는 대상은 요청한 본인뿐이다. 이 통로로 남에게 알림을 쏠 수 없다. */
async function runTestPush(clubRef, uid) {
  const snap = await clubRef.collection('members').doc(uid).get();
  if (!snap.exists) return { status: 'failed', reason: 'no-member', detail: '회원 문서를 찾을 수 없습니다' };

  const token = snap.data().pushToken;
  if (!token) {
    return {
      status: 'failed',
      reason: 'no-token',
      detail: '서버가 이 회원 문서에서 pushToken 을 찾지 못했습니다. '
        + '앱에서 [알림 확인]을 눌러 토큰을 저장하세요.',
    };
  }
  if (!String(token).startsWith('ExponentPushToken')) {
    return { status: 'failed', reason: 'bad-token', detail: `토큰 모양이 이상합니다: ${String(token).slice(0, 24)}…` };
  }

  /* sendPush 는 실패를 로그로만 남긴다. 여기서는 Expo 응답을 그대로 받아야
     하므로 직접 호출한다 — 화면에 사유를 보여 주는 것이 이 기능의 전부다. */
  try {
    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify([{
        to: token,
        title: '🎾 테스트 알림',
        body: '이 알림이 보이면 푸시가 정상입니다.',
        data: { type: 'test' },
        sound: 'default',
      }]),
    });
    const text = await res.text();
    if (!res.ok) return { status: 'failed', reason: 'expo-http', detail: `${res.status} ${text.slice(0, 300)}` };

    const json = JSON.parse(text);
    const ticket = json && json.data && json.data[0];
    if (ticket && ticket.status === 'error') {
      const why = (ticket.details && ticket.details.error) || ticket.message || 'unknown';
      if (why === 'DeviceNotRegistered') await dropDeadToken(token);
      return { status: 'failed', reason: `expo-${why}`, detail: ticket.message || why };
    }
    return {
      status: 'done',
      sent: 1,
      detail: `Expo 접수 완료 (${(ticket && ticket.id) || 'ok'}). 몇 초 안에 도착합니다.`,
      tokenTail: String(token).slice(-10),
    };
  } catch (e) {
    return { status: 'failed', reason: 'exception', detail: String((e && e.message) || e) };
  }
}

/** 총무가 누른 회비 알림 한 단계를 실제로 보낸다. 대상·문구는 공용 모듈이 정한다
    (앱이 보낸 명단을 믿지 않는다 — 미납자만 서버가 다시 고른다). */
async function runDunningJob(clubRef, job) {
  const stage = DUN_STAGES.find((x) => x.key === job.stageKey);
  const period = String(job.period || '');
  if (!stage || !/^\d{4}(-\d{2})?$/.test(period)) return { status: 'failed', reason: 'bad-request', detail: '잘못된 요청입니다' };

  const logRef = clubRef.collection('meta').doc('dunning');
  const [clubSnap, memberSnap, venueSnap, logSnap] = await Promise.all([
    clubRef.get(), clubRef.collection('members').get(), clubRef.collection('venues').get(), logRef.get(),
  ]);
  if (!clubSnap.exists) return { status: 'failed', reason: 'no-club' };
  const clubData = { id: clubRef.id, ...clubSnap.data() };
  const members = memberSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const venues = venueSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const scope = billingScopes(clubData, venues).find((x) => (x.id || null) === (job.scopeId || null));
  if (!scope) return { status: 'failed', reason: 'scope', detail: '청구 단위를 찾을 수 없습니다' };
  const venue = venues.find((v) => v.id === scope.id) || null;
  if (!notifyRule(clubData, venue, 'fee').on) return { status: 'skipped', reason: 'off', detail: '회비 알림이 꺼져 있습니다' };

  const docKey = feeDocKey(period, scope.id);
  const sent = logSnap.exists ? (logSnap.data().sent || {}) : {};
  const today = seoulToday();
  const gate = canSend(stage, docKey, sent, today);
  if (!gate.ok) return { status: 'skipped', reason: 'dup', detail: gate.reason };

  const feeDoc = await clubRef.collection('fees').doc(docKey).get();
  const paid = feeDoc.exists ? (feeDoc.data().paid || {}) : {};
  const amount = (feeDoc.exists && feeDoc.data().amount) || scope.amount;
  const scoped = membersInScope(members, scope.id);
  const to = recipientsFor(stage, scoped, paid);
  if (!to.length) return { status: 'skipped', reason: 'none', detail: '보낼 대상이 없습니다' };

  const clubName = scope.id ? `${clubData.name || '클럽'} ${scope.name}` : clubData.name;
  const msg = messageFor(stage, {
    clubName, monthKey: period, amount, dueDate: dueDateOf(period, scope.dueDay), account: scope.account,
  });
  const tokens = to.map((m) => m.pushToken).filter(Boolean);
  if (tokens.length) {
    await sendPush(tokens, msg.title, msg.body, { type: 'fee', month: period, scope: scope.id || '', stage: stage.key });
  }
  await logRef.set({
    sent: { [docKey]: { [stage.key]: today, [`${stage.key}Times`]: FieldValue.increment(1) } },
  }, { merge: true });
  const noApp = to.length - tokens.length;
  return {
    status: 'done', sent: tokens.length, recipients: to.length,
    detail: `${to.length}명 중 ${tokens.length}명에게 보냈습니다${noApp ? ` (앱 알림을 못 받는 ${noApp}명 제외)` : ''}`,
  };
}

exports.onPushJobCreated = onDocumentCreated(
  { ...REGION, document: 'clubs/{clubId}/pushJobs/{jobId}' },
  async (event) => {
    const job = event.data?.data();
    if (!job) return;
    const { clubId } = event.params;

    /* 회비 알림을 총무가 손으로 보낸 것. 예전엔 앱이 "보냈다"고 기록만 하고
       실제로는 아무것도 안 보냈다 — 최종 안내는 자동 발송에서 빠지므로
       한 번도 나간 적이 없었다. 여기서 실제로 보낸다. */
    if (job.type === 'dunning') {
      const result = await runDunningJob(db.collection('clubs').doc(clubId), job)
        .catch((e) => ({ status: 'failed', reason: 'exception', detail: String((e && e.message) || e) }));
      await event.data.ref.update({ ...result, doneAt: new Date() }).catch(() => {});
      return;
    }

    if (job.type === 'test') {
      const result = await runTestPush(db.collection('clubs').doc(clubId), job.by);
      await event.data.ref.update({ ...result, doneAt: new Date() }).catch(() => {});
      return;
    }

    if (job.type !== 'rsvpAsk' || !job.meetingId) return;
    const clubRef = db.collection('clubs').doc(clubId);
    const meetingRef = clubRef.collection('meetings').doc(job.meetingId);
    try {
      const snap = await meetingRef.get();
      if (!snap.exists) {
        await event.data.ref.update({ status: 'skipped', reason: 'no-meeting' });
        return;
      }
      const meeting = snap.data();
      if (meeting.canceled) {
        await event.data.ref.update({ status: 'skipped', reason: 'canceled' });
        return;
      }
      const sent = await sendRsvpAsk(clubRef, meetingRef, meeting, job.targets);
      await event.data.ref.update({ status: 'done', sent, doneAt: new Date() });
    } catch (e) {
      logger.error('rsvpAsk job failed', clubId, event.params.jobId, e);
      await event.data.ref.update({ status: 'failed' }).catch(() => {});
    }
  },
);

/* 자동 — 30분마다 돌면서 "오늘이 그날인가"를 본다.
   기본은 모임 6일 전·5일 전 정오 두 번, 알림에 마감(4일 전 정오)을 적는다.
   클럽 설정(settings.rsvpAsk.sends / deadline)으로 바꾼다. 판단은 rsvpAsk.js.

   정각 한 번만 보는 방식이면 그 시각에 실행이 밀리거나 배포 중이면
   그날 발송이 통째로 사라진다. 예정 시각을 지났으면 같은 날 안에서는
   늦게라도 보내고, 이미 보낸 날은 rsvpAsk.auto 로 걸러 중복을 막는다. */
exports.autoRsvpAsk = onSchedule(
  { ...REGION, schedule: 'every 30 minutes', timeZone: 'Asia/Seoul' },
  async () => {
    const kst = new Date(Date.now() + 9 * 3600000);
    const nowYmd = kst.toISOString().slice(0, 10);
    const nowHHMM = kst.toISOString().slice(11, 16);
    const clubs = await db.collection('clubs').get();

    for (const club of clubs.docs) {
      try {
        const cfg = normalizeAsk((club.data().settings || {}).rsvpAsk);
        if (!cfg.enabled) continue;
        /* 발송일이 오늘인 모임만 꺼낸다 — 발송 차례마다 모임 날짜가 하나씩(6일 뒤, 5일 뒤 …) */
        for (const date of askTargetDates(cfg, nowYmd)) {
          const target = await club.ref.collection('meetings').where('date', '==', date).get();
          for (const mdoc of target.docs) {
            const mt = mdoc.data();
            const key = dueAskKey(mt, cfg, nowYmd, nowHHMM);
            if (!key) continue;
            const n = await sendRsvpAsk(club.ref, mdoc.ref, mt, null, { autoKey: key });
            logger.info('rsvpAsk auto', club.id, mdoc.id, key, 'sent', n);
          }
        }
      } catch (e) {
        logger.error('autoRsvpAsk failed for club', club.id, e);
      }
    }
  },
);


/* ================= 클럽 교류전 =================
   초대를 보내도 상대가 앱을 열어 보지 않으면 아무 일도 안 일어난다.
   그래서 초대와 응답을 양쪽 운영진에게 밀어 준다. */

/** 그 클럽 운영 담당의 푸시 토큰 */
async function staffTokens(clubId) {
  if (!clubId) return [];
  const snap = await db.collection('clubs').doc(clubId).collection('members').get();
  return snap.docs
    .filter((d) => isStaffM(d.data()))
    .map((d) => d.data().pushToken)
    .filter(Boolean);
}

exports.onClubMatchCreated = onDocumentCreated(
  { ...REGION, document: 'clubMatches/{matchId}' },
  async (event) => {
    const m = event.data?.data();
    // 미등록 상대는 받을 사람이 없다 — 주최 클럽이 혼자 진행한다
    if (!m || !m.guestClubId || m.status !== 'pending') return;
    const tokens = await staffTokens(m.guestClubId);
    if (!tokens.length) return;
    const msg = inviteMessage(m);
    await sendPush(tokens, msg.title, msg.body,
      { type: 'clubMatchInvite', matchId: event.params.matchId });
  },
);

exports.onClubMatchUpdated = onDocumentUpdated(
  { ...REGION, document: 'clubMatches/{matchId}' },
  async (event) => {
    const b = event.data?.before.data();
    const a = event.data?.after.data();
    if (!b || !a) return;
    const { matchId } = event.params;

    // 수락·거절 → 주최 클럽에게
    if (b.status === 'pending' && (a.status === 'accepted' || a.status === 'declined')) {
      const tokens = await staffTokens(a.hostClubId);
      if (tokens.length) {
        const msg = responseMessage(a, a.status === 'accepted');
        await sendPush(tokens, msg.title, msg.body, { type: 'clubMatchAnswer', matchId });
      }
      return;
    }

    // 대진 발표(0 → n) → 양 클럽 운영진에게
    if ((b.matches || []).length === 0 && (a.matches || []).length > 0) {
      const tokens = [
        ...await staffTokens(a.hostClubId),
        ...await staffTokens(a.guestClubId),
      ];
      if (tokens.length) {
        await sendPush(tokens, '🎾 교류전 대진 발표',
          `${a.hostClubName || ''} vs ${a.guestClubName || ''} ${a.date || ''} 대진이 확정되었습니다.`,
          { type: 'clubMatchDraw', matchId });
      }
    }
  },
);

/* ---------------- 3) 게스트 확정 → 본인 알림 ---------------- */
exports.onApplicantConfirmed = onDocumentUpdated({ ...REGION, document: 'guestPosts/{postId}/applicants/{uid}' }, async (event) => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  if (!before || !after) return;
  if (before.status === 'confirmed' || after.status !== 'confirmed') return;

  const { uid } = event.params;
  const post = (await db.collection('guestPosts').doc(event.params.postId).get()).data() || {};
  // 신청자 소속 클럽에서 토큰 조회(신청 시 clubId 저장됨, 없으면 users 프로필)
  let clubId = after.clubId;
  if (!clubId) {
    const u = await db.collection('users').doc(uid).get();
    clubId = u.exists ? u.data().clubId : null;
  }
  if (!clubId) return;
  const md = await db.collection('clubs').doc(clubId).collection('members').doc(uid).get();
  const token = md.exists ? md.data().pushToken : null;
  if (token) {
    await sendPush([token], '✅ 게스트 확정', `${post.clubName || ''} ${post.date || ''} 게스트로 확정되었습니다!`, { type: 'guestConfirmed', postId: event.params.postId });
  }
});

/* ---------------- 4) 매월 1일 회비 리마인드 ---------------- */
/* ================= 회비 독촉 =================
   총무가 "형, 회비요..." 를 보내지 않아도 되게 하는 것이 목적이다.
   매일 09시에 돌면서 오늘이 어느 단계인지 보고, 해당하는 사람에게만 보낸다.

   단계·문구·대상 판단은 functions/dunning.js 에 있다. 그 파일은
   src/lib/dunning.js 의 사본이고, scripts/test-manager.mjs 가 둘을
   대조한다. 예전에는 이 로직이 여기 손으로 적혀 있었고 대조가 없어서
   실제로 어긋나 있었다 — 앱은 최종 단계에 "사정이 있으시면 운영진에게
   알려 주세요"를 쓰는데 서버는 2차 문구를 그대로 다시 보냈다.

   여기서는 Firestore 를 읽고 쓰는 일만 한다. 판단은 하지 않는다.  */

const seoulToday = () =>
  new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);

/* ---------------- 코트 예약 오픈 알림 (2026-12-24, src/lib/bookingOpen.js) ----------------
   10분마다 코트장별 오픈 일정(매월 ○일 ○시 / 이용일 ○일 전 ○시)을 보고, 알림 시각(오픈 − lead)이
   지난 10분 안에 든 것을 그 코트장 담당·운영진에게 보낸다. 예약은 대신 하지 않는다 — 주소만 알림에 담는다.
   같은 알림을 두 번 보내지 않게 클럽 meta/bookingReminders 에 보낸 것을 적는다(60일 지나면 지운다). */
exports.bookingOpenReminder = onSchedule(
  { ...REGION, schedule: 'every 10 minutes', timeZone: 'Asia/Seoul' },
  async () => {
    const [ny, nt] = bookingLib.kstNowParts();
    const to = bookingLib.stamp(ny, nt);
    const from = to - 10;
    const clubs = await db.collection('clubs').get();
    for (const club of clubs.docs) {
      try {
        const venues = (await club.ref.collection('venues').get()).docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .filter((v) => bookingLib.normalizeBooking(v.bookingOpen));
        if (!venues.length) continue;
        const metaRef = club.ref.collection('meta').doc('bookingReminders');
        const sent = ((await metaRef.get()).data() || {}).sent || {};
        let members = null;
        let meetings = null;
        const marks = {};
        for (const v of venues) {
          let list = [];
          if (v.bookingOpen.mode === 'before') {
            if (!meetings) {
              const until = bookingLib.addDays(ny, 100);
              meetings = (await club.ref.collection('meetings').where('date', '>=', ny).where('date', '<=', until).get())
                .docs.map((d) => d.data());
            }
            list = meetings.filter((m) => m.venueId === v.id);
          }
          const due = bookingLib.dueReminders(v.bookingOpen, from, to, list)
            .filter((o) => !sent[`${v.id}_${o.key}`]);
          if (!due.length) continue;
          if (!members) members = (await club.ref.collection('members').get()).docs.map((d) => ({ id: d.id, ...d.data() }));
          const tokens = bookingLib.reminderTargets(members, v, isStaffM).map((m) => m.pushToken).filter(Boolean);
          for (const o of due) {
            const msg = bookingLib.reminderText(v.name, o, v.bookingOpen);
            await sendPush(tokens, msg.title, msg.body,
              { type: 'bookingOpen', venueId: v.id, url: bookingLib.normalizeBooking(v.bookingOpen).url || '' });
            marks[`${v.id}_${o.key}`] = to;
          }
        }
        if (Object.keys(marks).length) {
          const keep = {};
          Object.entries({ ...sent, ...marks }).forEach(([k, at]) => { if (to - Number(at) < 60 * 1440) keep[k] = at; });
          await metaRef.set({ sent: keep }, { merge: false });
        }
      } catch (e) { logger.warn('예약 오픈 알림 실패', club.id, String(e && e.message || e)); }
    }
  },
);

exports.dailyFeeDunning = onSchedule(
  { ...REGION, schedule: '0 9 * * *', timeZone: 'Asia/Seoul' },
  async () => {
    const today = seoulToday();
    const month = today.slice(0, 7);
    const clubs = await db.collection('clubs').get();

    for (const club of clubs.docs) {
      try {
        const clubData = { id: club.id, ...club.data() };

        const logRef = club.ref.collection('meta').doc('dunning');
        const [logDoc, memberSnap, venueSnap] = await Promise.all([
          logRef.get(),
          club.ref.collection('members').get(),
          club.ref.collection('venues').get(),
        ]);
        const sent = logDoc.exists ? (logDoc.data().sent || {}) : {};
        const members = memberSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
        const venues = venueSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

        /* ---------- 청구 단위마다 한 번씩 ----------
           코트장을 안 쓰는 클럽은 단위가 하나(id=null)뿐이고, 그때 문서
           이름은 기간 그대로라서 예전과 완전히 같은 문서를 읽는다.
           코트장마다 걷는 클럽은 금액·납부일·대상자·발송 기록이 단위마다
           따로 간다 — 염곡 1차를 보냈다고 수도공고까지 보낸 것으로
           기록되면 그 코트는 영영 안내를 못 받는다. */
        for (const scope of billingScopes(clubData, venues)) {
          const venue = venues.find((v) => v.id === scope.id) || null;

          /* 이 코트장에서 회비 알림을 꺼 두었으면 보내지 않는다.
             끄고도 자동 발송이 나가면 끈 의미가 없다. */
          if (!notifyRule(clubData, venue, 'fee').on) continue;

          const docKey = feeDocKey(month, scope.id);
          const feeDoc = await club.ref.collection('fees').doc(docKey).get();
          const paid = feeDoc.exists ? (feeDoc.data().paid || {}) : {};
          const amount = (feeDoc.exists && feeDoc.data().amount) || scope.amount;
          const scoped = membersInScope(members, scope.id);

          /* 보낼지 말지, 누구에게, 무슨 문구로 — 전부 공용 모듈이 정한다.
             auto:false 단계(최종 안내)와 중복 발송도 여기서 걸러진다. */
          const plan = planAutoSend({
            clubName: scope.id ? `${clubData.name || '클럽'} ${scope.name}` : clubData.name,
            monthKey: month,
            today,
            dueDay: scope.dueDay,
            amount,
            members: scoped,
            paidMap: paid,
            sent,
            account: scope.account,
          });
          if (!plan.recipients.length || !plan.message) continue;

          const wanted = new Set(plan.recipients.map((m) => m.id));
          const tokens = scoped
            .filter((m) => wanted.has(m.id))
            .map((m) => m.pushToken)
            .filter(Boolean);
          if (!tokens.length) continue;

          await sendPush(tokens, plan.message.title, plan.message.body,
            { type: 'fee', month, scope: scope.id || '', stage: plan.stage.key });
          await logRef.set(
            { sent: { [docKey]: { [plan.stage.key]: today } } },
            { merge: true },
          );

          // 2차 단계에서는 총무에게 현황을 요약해 준다
          if (plan.stage.key === 'second') {
            const staff = members.filter((m) => hasAnyRole(m, ['회장', '총무']));
            const staffPush = staff.map((m) => m.pushToken).filter(Boolean);
            if (staffPush.length) {
              const unpaid = unpaidMembers(scoped, paid);
              const sum = summaryForManager(
                scope.id ? `${clubData.name || '클럽'} ${scope.name}` : clubData.name,
                month, unpaid, amount,
              );
              await sendPush(staffPush, sum.title, sum.body, { type: 'fee-summary', month });
            }
          }
        }
      } catch (e) {
        logger.error('dunning failed for club', club.id, e);
      }
    }
  },
);

/* ================= PHASE 4 — 기상청 단기예보 =================
   12시간마다: 3일 내 모임 → 장소를 코트 DB와 매칭해 좌표 획득 → 격자 변환 →
   getVilageFcst 호출 → meeting.forecast 저장 → 강수확률 60%↑면 총무 푸시 */

/* 기상청 격자 변환(위경도 → nx, ny) — 표준 dfs_xy_conv */
function toGrid(lat, lon) {
  const RE = 6371.00877, GRID = 5.0, SLAT1 = 30.0, SLAT2 = 60.0, OLON = 126.0, OLAT = 38.0, XO = 43, YO = 136;
  const DEGRAD = Math.PI / 180.0;
  const re = RE / GRID;
  const slat1 = SLAT1 * DEGRAD, slat2 = SLAT2 * DEGRAD, olon = OLON * DEGRAD, olat = OLAT * DEGRAD;
  let sn = Math.tan(Math.PI * 0.25 + slat2 * 0.5) / Math.tan(Math.PI * 0.25 + slat1 * 0.5);
  sn = Math.log(Math.cos(slat1) / Math.cos(slat2)) / Math.log(sn);
  let sf = Math.tan(Math.PI * 0.25 + slat1 * 0.5);
  sf = (Math.pow(sf, sn) * Math.cos(slat1)) / sn;
  let ro = Math.tan(Math.PI * 0.25 + olat * 0.5);
  ro = (re * sf) / Math.pow(ro, sn);
  let ra = Math.tan(Math.PI * 0.25 + lat * DEGRAD * 0.5);
  ra = (re * sf) / Math.pow(ra, sn);
  let theta = lon * DEGRAD - olon;
  if (theta > Math.PI) theta -= 2.0 * Math.PI;
  if (theta < -Math.PI) theta += 2.0 * Math.PI;
  theta *= sn;
  return { nx: Math.floor(ra * Math.sin(theta) + XO + 0.5), ny: Math.floor(ro - ra * Math.cos(theta) + YO + 0.5) };
}

const rainIcon = (rain) => (rain >= 60 ? '🌧' : rain >= 30 ? '⛅' : '☀️');

async function fetchKmaForecast(serviceKey, nx, ny, targetDate) {
  const now = new Date(Date.now() + 9 * 3600 * 1000); // KST
  const baseDate = now.toISOString().slice(0, 10).replace(/-/g, '');
  const url = 'http://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/getVilageFcst'
    + `?serviceKey=${encodeURIComponent(serviceKey)}&dataType=JSON&numOfRows=1000&pageNo=1`
    + `&base_date=${baseDate}&base_time=0500&nx=${nx}&ny=${ny}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('KMA http ' + res.status);
  const json = await res.json();
  const items = json?.response?.body?.items?.item || [];
  const target = targetDate.replace(/-/g, '');
  const day = items.filter((i) => i.fcstDate === target);
  if (!day.length) return null;
  const pops = day.filter((i) => i.category === 'POP').map((i) => +i.fcstValue);
  const noonTmp = day.find((i) => i.category === 'TMP' && i.fcstTime === '1200');
  const rain = pops.length ? Math.max(...pops) : 0;
  const temp = noonTmp ? +noonTmp.fcstValue : null;
  return { rain, temp, icon: rainIcon(rain), txt: rain >= 60 ? '비 예보' : rain >= 30 ? '구름 많음' : '맑음' };
}

exports.updateForecasts = onSchedule(
  { ...REGION, schedule: 'every 12 hours', timeZone: 'Asia/Seoul' },
  async () => {
    const key = kmaKey();
    if (!key) { logger.warn('KMA_SERVICE_KEY 미설정 — 예보 스킵'); return; }

    const today = new Date().toISOString().slice(0, 10);
    const limit = new Date(Date.now() + 3 * 86400 * 1000).toISOString().slice(0, 10);
    const clubs = await db.collection('clubs').get();

    for (const club of clubs.docs) {
      const meetings = await club.ref.collection('meetings')
        .where('date', '>=', today).where('date', '<=', limit).get();
      if (meetings.empty) continue;
      const courts = (await club.ref.collection('courts').get()).docs.map((d) => d.data());

      for (const mdoc of meetings.docs) {
        const mt = mdoc.data();
        /* 우천 알림은 테니스 모임만 — 회식·일반 모임은 실내일 수 있다(meetingKind.js) */
        if (mt.canceled || !meetingKind.isTennis(mt)) continue;
        // 모임 자체 좌표 우선, 없으면 코트 DB에서 장소명 매칭
        let { lat, lng } = mt;
        if (!lat || !lng) {
          const court = courts.find((c) => c.lat && c.lng && mt.place && (mt.place.includes(c.name) || c.name.includes(mt.place)));
          if (court) { lat = court.lat; lng = court.lng; }
        }
        if (!lat || !lng) continue;

        try {
          const { nx, ny } = toGrid(lat, lng);
          const forecast = await fetchKmaForecast(key, nx, ny, mt.date);
          if (!forecast) continue;
          const prevRain = mt.forecast?.rain ?? -1;
          await mdoc.ref.update({ forecast });
          // 강수확률 60% 이상 최초 감지 시 총무·운영진 알림
          if (forecast.rain >= 60 && prevRain < 60) {
            const tokens = await clubTokens(club.id, (m) => hasAnyRole(m, ['운영진 대표', '총무', '운영진', '리드', '책임리더']));
            await sendPush(tokens, '🌧 우천 예보', `${mt.date} ${mt.place || ''} 강수확률 ${forecast.rain}% — 취소 여부를 결정하세요.`, { type: 'weather', meetingId: mdoc.id });
          }
        } catch (e) { logger.error('forecast failed', club.id, mdoc.id, e); }
      }
    }
  },
);


/* ============================================================
   공개 클럽 목록 동기화 — 회원 수·남녀 비율

   왜 서버에서 하나
     회원이 가입해도 clubDirectory 는 운영진만 쓸 수 있어서, 새로 들어온
     사람이 스스로 인원수를 고칠 수 없다. 그래서 검색 목록의 "회원 12명"이
     한동안 옛날 값으로 남아 있었다. 회원 문서가 생기거나 지워질 때
     서버가 대신 세어 준다.

   FieldValue.increment 대신 실제로 세는 이유: 중간에 어긋난 값이 있어도
   한 번 쓸 때마다 정확한 수로 맞춰지기 때문. 회원 수 규모(수십~수백)라
   비용도 문제되지 않는다.
   ============================================================ */
async function syncClubDirectory(clubId) {
  const [clubSnap, memberSnap] = await Promise.all([
    db.collection('clubs').doc(clubId).get(),
    db.collection('clubs').doc(clubId).collection('members').get(),
  ]);
  if (!clubSnap.exists) return;
  const club = clubSnap.data();

  let male = 0;
  let female = 0;
  memberSnap.docs.forEach((d) => {
    const g = d.data().gender;
    if (g === 'F') female += 1; else male += 1;
  });

  const name = club.name || '';
  const region = club.settings?.region || '';
  const normalize = (v) => String(v || '').trim().toLowerCase().replace(/\s+/g, '');

  await db.collection('clubDirectory').doc(clubId).set({
    name,
    nameLower: normalize(name),
    region,
    regionLower: normalize(region),
    image: club.image || '',
    hasPassword: !!club.joinPassword,
    memberCount: memberSnap.size,
    maleCount: male,
    femaleCount: female,
    updatedAt: new Date(),
  }, { merge: true });
}

/** 회원이 들어오거나 나갈 때 공개 목록을 다시 센다 */
/* ---------------- 송금 뒤 납부 신고 자동 확정 (2026-12-24, src/lib/payReport.js autoDecision) ----------------
   회원이 회비 화면의 송금 버튼을 타고 간 뒤 [예]·공유로 신고(linked)하면 총무 승인 없이 바로 납부 확정.
   금액·받은 계좌가 회비·클럽 계좌와 다르면 확정하지 않고 총무 확인으로 남긴다(이유·경고를 신고에 적음).
   회장·총무 앱도 같은 일을 한다(firestore.tryAutoConfirm) — 서버가 먼저 하면 앱은 처리된 것을 건너뛴다. */
function clubAccount(settings) {
  const p = (settings && settings.payment) || {};
  const acc = (p.account && p.account.number) ? p.account : (p.number ? { bank: p.bank, number: p.number } : null);
  if (acc) return acc;
  const t = String((settings && settings.feeAccount) || '');
  const m = t.match(/[0-9][0-9-]{6,}[0-9]/);
  return m ? { bank: (t.match(/^[^\s0-9]+/) || [''])[0], number: m[0] } : null;
}
exports.onMemberFeeClaim = onDocumentWritten(
  { ...REGION, document: 'clubs/{clubId}/memberFees/{memberId}' },
  async (event) => {
    const after = event.data && event.data.after && event.data.after.data();
    if (!after) return;
    const { clubId, memberId } = event.params;
    const claims = after.claims || {};
    const todo = Object.entries(claims).filter(([, c]) => c && c.kind === 'paid' && c.linked && !c.resolved && !c.autoChecked);
    if (!todo.length) return;
    const clubRef = db.collection('clubs').doc(clubId);
    const club = (await clubRef.get()).data() || {};
    const account = clubAccount(club.settings);
    const seoul = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
    for (const [period, c] of todo) {
      try {
        const feeRef = clubRef.collection('fees').doc(period);
        const fee = (await feeRef.get()).data() || {};
        const due = Number(fee.amount) || 0;
        const dec = payReportLib.autoDecision(c, due, account, seoul);
        const mRef = clubRef.collection('memberFees').doc(memberId);
        if (!dec.auto) {
          await mRef.set({ claims: { [period]: { autoChecked: true, autoBlocked: dec.reason, warnings: dec.warnings.slice(0, 5) } } }, { merge: true });
          continue;
        }
        const at = new Date().toISOString();
        await feeRef.set({ paid: { [memberId]: true }, amount: due }, { merge: true });
        await mRef.set({
          periods: { [period]: { paid: true, amount: due, at } },
          claims: { [period]: { resolved: true, autoChecked: true, autoConfirmed: true, warnings: dec.warnings.slice(0, 5), confirmedAt: at } },
        }, { merge: true });
      } catch (e) { logger.warn('납부 자동 확정 실패', clubId, memberId, period, String((e && e.message) || e)); }
    }
  },
);

exports.onMemberWritten = onDocumentWritten(
  { ...REGION, document: 'clubs/{clubId}/members/{memberId}' },
  async (event) => {
    const before = event.data?.before?.exists;
    const after = event.data?.after?.exists;
    // 인원수·성별이 바뀔 때만 — 이름·부수만 고친 경우는 건너뛴다
    if (before && after) {
      const b = event.data.before.data();
      const a = event.data.after.data();
      if (b.gender === a.gender) return;
    }
    try {
      await syncClubDirectory(event.params.clubId);
    } catch (e) {
      logger.error('syncClubDirectory failed', event.params.clubId, e);
    }
  },
);

/** 클럽 이름·지역·비밀번호가 바뀌면 공개 목록도 따라간다 */
exports.onClubUpdated = onDocumentUpdated(
  { ...REGION, document: 'clubs/{clubId}' },
  async (event) => {
    const b = event.data.before.data();
    const a = event.data.after.data();
    const changed = b.name !== a.name
      || b.image !== a.image
      || !!b.joinPassword !== !!a.joinPassword
      || (b.settings?.region || '') !== (a.settings?.region || '');
    if (!changed) return;
    try {
      await syncClubDirectory(event.params.clubId);
    } catch (e) {
      logger.error('syncClubDirectory failed', event.params.clubId, e);
    }
  },
);

/* ---------------- 서비스 전체 현황 카운터 ----------------
   온보딩·홈에 보여주는 "클럽 N개 · 회원 M명 · 누적 경기 K건".
   클럽/회원이 생기거나 사라질 때 증감시킨다. */

exports.onClubCreatedStat = onDocumentCreated(
  { ...REGION, document: 'clubs/{clubId}' },
  async () => {
    await db.collection('stats').doc('service')
      .set({ clubs: FieldValue.increment(1) }, { merge: true });
  },
);

exports.onClubDeletedStat = onDocumentDeleted(
  { ...REGION, document: 'clubs/{clubId}' },
  async (event) => {
    await db.collection('stats').doc('service')
      .set({ clubs: FieldValue.increment(-1) }, { merge: true });
    await db.collection('clubDirectory').doc(event.params.clubId).delete().catch(() => {});
  },
);

exports.onMemberCountStat = onDocumentWritten(
  { ...REGION, document: 'clubs/{clubId}/members/{memberId}' },
  async (event) => {
    const before = event.data?.before?.exists;
    const after = event.data?.after?.exists;
    if (before === after) return;               // 수정은 무시, 생성/삭제만
    await db.collection('stats').doc('service')
      .set({ members: FieldValue.increment(after ? 1 : -1) }, { merge: true });
  },
);

/** 대진에 스코어가 기록되면 누적 경기 수를 올린다.

    ⚠️ 점수가 이제 matches[].score 가 아니라 finals(확정본 map)에
       쌓인다. 예전 방식(matches 안의 score)만 세면 이 숫자가 **조용히
       멈춘다** — 에러도 안 나고 아무도 모른다. 둘 다 센다(같은 경기는
       한 번만). */
exports.onMatchesRecorded = onDocumentUpdated(
  { ...REGION, document: 'clubs/{clubId}/meetings/{meetingId}' },
  async (event) => {
    const scored = (m) => {
      const ids = new Set(Object.keys(m.finals || {}));
      (m.matches || []).forEach((x) => { if (x && x.score && x.id) ids.add(x.id); });
      return ids.size;
    };
    if (mergeLib.isMergeWrite(event.data.before.data(), event.data.after.data())) return;
    const delta = scored(event.data.after.data()) - scored(event.data.before.data());
    if (delta <= 0) return;
    await db.collection('stats').doc('service')
      .set({ matches: FieldValue.increment(delta) }, { merge: true });
  },
);

/* ================= 카톡 참석 링크 =================
   앱이 없는 오프라인 회원이 카톡으로 받은 링크에서 참석/불참을 누른다.
   판단은 전부 rsvpLink.js 에 있다 — 여기는 읽고 쓰기만 한다.

   GET  /api/rsvp?c=클럽&t=열쇠      → 다가오는 모임과 오프라인 회원 명단
   POST /api/rsvp {c,t,meetingId,memberId,value}  → 답 하나 적기

   웹 페이지(/rsvp)와 같은 주소(Firebase Hosting)에서 부른다 — firebase.json
   의 rewrites 가 /api/rsvp 를 이 함수로 넘긴다. 같은 주소라 CORS 가 필요 없다.

   ⚠️ 이 함수는 링크만 있으면 누구나 부를 수 있다. 그래서
      · 열쇠가 클럽에 저장된 것과 다르면 아무것도 보여 주지 않는다
      · 내보내는 것은 오프라인 회원의 이름과 참석 여부뿐이다
      · 쓸 수 있는 것은 오프라인 회원의 참석 여부 한 칸뿐이다 */
/* ---------------- 대회 외부 공개 보기 (/api/live) ----------------
   운영진이 [외부 공개 링크]를 켠 클럽 대회만, 앱이 없는 사람도 브라우저로
   대진표·결과·실시간 순위를 본다(public/live.html 이 30초마다 다시 읽는다).
   청백전·팀 리그는 팀 점수판·타임별 대진(shared/teamLive.js).
   ⚠️ 내보내는 것은 groupLeague.liveView 가 고른 것뿐 — 이름·조·시간표·결과·순위·본선.
      공개가 꺼졌거나 없는 대회는 구별 없이 같은 답(대회 id 를 캐 볼 수 없게). */
exports.liveTournament = onRequest({ ...REGION, cors: true, maxInstances: 5 }, async (req, res) => {
  /* 여러 사람이 같은 링크를 열어도 15초 동안은 호스팅이 같은 답을 나눠 준다 — 서버·DB 를 사람 수만큼 부르지 않게 */
  res.set('Cache-Control', 'public, max-age=15, s-maxage=15');
  const fail = (status, message) => res.status(status).json({ ok: false, message });
  try {
    if (req.method !== 'GET') return fail(405, '지원하지 않는 요청입니다.');
    /* 설치 페이지(/app?code=초대코드) — 그 클럽이 공개한 대회 목록(shared/teamLive.js publicTournamentList).
       ⚠️ 초대코드가 맞을 때만, 공개를 켠 대회만. 이름·날짜·진행 여부·링크 id 만 준다 */
    if (req.query?.code != null) {
      const code = String(req.query.code || '').toUpperCase();
      if (!/^[A-Z0-9]{4,12}$/.test(code)) return fail(400, '초대코드가 잘못되었습니다.');
      const inv = await db.collection('inviteCodes').doc(code).get();
      const cid = inv.exists ? String(inv.data()?.clubId || '') : '';
      if (!cid) return fail(404, '초대코드를 찾지 못했습니다.');
      const cref = db.collection('clubs').doc(cid);
      const [cs, ts] = await Promise.all([cref.get(), cref.collection('tournaments').where('publicView', '==', true).get()]);
      const { publicTournamentList } = await import('./shared/teamLive.js');
      const today = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
      const list = publicTournamentList(ts.docs.map((d) => ({ id: d.id, ...d.data() })), today);
      return res.json({ ok: true, club: String(cs.data()?.name || ''), c: cid, list });
    }
    /* 설치 페이지를 초대코드 없이 열었을 때(/app) — 공개를 켠 대회 중 오늘 전후 10일 안의 것(클럽 이름과 함께).
       ⚠️ 공개를 켠 대회만. 이름·날짜·진행 여부·클럽 이름·링크 id 만 준다 */
    if (req.query?.list === 'today') {
      const { todayPublicTournaments } = await import('./shared/teamLive.js');
      const today = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
      const qs = await db.collectionGroup('tournaments').where('publicView', '==', true).get();
      const raw = qs.docs.map((d) => ({ id: d.id, c: d.ref.parent.parent?.id || '', ...d.data() }));
      const cids = [...new Set(raw.map((t) => t.c).filter(Boolean))].slice(0, 30);
      const names = {};
      await Promise.all(cids.map(async (cid) => { names[cid] = String((await db.collection('clubs').doc(cid).get()).data()?.name || ''); }));
      return res.json({ ok: true, list: todayPublicTournaments(raw.map((t) => ({ ...t, club: names[t.c] || '' })), today) });
    }
    /* 모임(정기 모임 포함) 대진표 — /live?c=클럽&m=모임, 대회와 같은 페이지 (2027-01-02, shared/meetingLive.js).
       ⚠️ 운영진이 대진 화면의 「외부 공개 링크」를 켠 모임만. 이름·점수·시간·장소만 준다.
          회원 문서는 대진에 나온 사람만, 이름 칸만 읽는다 */
    if (req.query?.m != null) {
      const cid = String(req.query?.c || '');
      const mid = String(req.query?.m || '');
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(cid) || !/^[A-Za-z0-9_-]{1,64}$/.test(mid)) return fail(400, '링크 주소가 잘못되었습니다.');
      const cref = db.collection('clubs').doc(cid);
      const ms = await cref.collection('meetings').doc(mid).get();
      const mt = ms.exists ? ms.data() : null;
      if (!mt || mt.publicView !== true) return fail(404, '공개되지 않았거나 없는 모임입니다. 운영진에게 링크를 다시 받아 주세요.');
      const { meetingLiveView, memberIdsInMatches } = await import('./shared/meetingLive.js');
      const ids = memberIdsInMatches(mt.matches).slice(0, 200);
      const [cs, vs, docs] = await Promise.all([
        cref.get(),
        mt.venueId ? cref.collection('venues').doc(String(mt.venueId)).get() : Promise.resolve(null),
        ids.length ? db.getAll(...ids.map((id) => cref.collection('members').doc(id))) : Promise.resolve([]),
      ]);
      const names = {};
      docs.forEach((d) => { if (d.exists) names[d.id] = String(d.data()?.name || ''); });
      const club = cs.data() || {};
      const venue = vs && vs.exists ? vs.data() : null;
      return res.json({ ok: true, at: Date.now(), ...meetingLiveView(mt, names, { club: club.name || '', venue, roundMinutes: club.settings?.roundMinutes }) });
    }
    const clubId = String(req.query?.c || '');
    const tid = String(req.query?.t || '');
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(clubId) || !/^[A-Za-z0-9_-]{1,64}$/.test(tid)) return fail(400, '링크 주소가 잘못되었습니다.');
    const ref = db.collection('clubs').doc(clubId);
    const snap = await ref.collection('tournaments').doc(tid).get();
    const t = snap.exists ? snap.data() : null;
    if (!t || t.publicView !== true) return fail(404, '공개되지 않았거나 없는 대회입니다. 운영진에게 링크를 다시 받아 주세요.');
    const club = (await ref.get()).data() || {};
    /* 청백전(2팀·3팀)·팀 리그는 팀 대항 모양으로(shared/teamLive.js) — 나머지는 조별·본선·KDK */
    if (t.stage === 'team' || t.stage === 'league') {
      const { teamLiveView } = await import('./shared/teamLive.js');
      return res.json({ ok: true, at: Date.now(), ...teamLiveView(t, club.name || '') });
    }
    const { liveView } = await import('./shared/groupLeague.js');
    return res.json({ ok: true, at: Date.now(), ...liveView(t, club.name || '') });
  } catch (e) {
    logger.error('liveTournament', e);
    return fail(500, '잠시 후 다시 열어 주세요.');
  }
});

exports.rsvpLink = onRequest({ ...REGION, cors: false, maxInstances: 5 }, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const fail = (status, code, message) => res.status(status).json({ ok: false, code, message });
  try {
    const isPost = req.method === 'POST';
    if (!isPost && req.method !== 'GET') return fail(405, 'method', '지원하지 않는 요청입니다.');
    const q = isPost ? (req.body || {}) : (req.query || {});
    const clubId = String(q.c || '');
    const token = String(q.t || '');
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(clubId) || !rsvpLinkLib.validToken(token)) {
      return fail(400, 'link', '링크 주소가 잘못되었습니다. 총무에게 새 링크를 받아 주세요.');
    }

    const clubRef = db.collection('clubs').doc(clubId);
    const clubSnap = await clubRef.get();
    const club = clubSnap.exists ? clubSnap.data() : null;
    if (!rsvpLinkLib.tokenOk(club, token)) {
      /* ⚠️ 클럽이 없는 것과 열쇠가 틀린 것을 구별해 알려 주지 않는다.
            구별해 주면 클럽 id 가 있는지 없는지를 캐 볼 수 있다. */
      return fail(403, 'link', '링크가 바뀌었거나 잘못되었습니다. 총무에게 새 링크를 받아 주세요.');
    }

    const today = rsvpLinkLib.todayKST();
    const memberSnap = await clubRef.collection('members').get();
    const members = memberSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

    if (!isPost) {
      const mtSnap = await clubRef.collection('meetings').where('date', '>=', today).get();
      const meetings = mtSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      return res.json({ ok: true, ...rsvpLinkLib.boardOf({ club, members, meetings, today }) });
    }

    const meetingId = String(q.meetingId || '');
    const memberId = String(q.memberId || '');
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(meetingId)) return fail(400, 'meeting', '모임을 찾지 못했습니다.');
    const mtRef = clubRef.collection('meetings').doc(meetingId);
    const mtSnap = await mtRef.get();
    const meeting = mtSnap.exists ? { id: mtSnap.id, ...mtSnap.data() } : null;
    const member = members.find((m) => m.id === memberId) || null;

    const r = rsvpLinkLib.checkAnswer({
      club, token, member, meeting, value: q.value, today, members,
    });
    if (!r.ok) return fail(r.code === 'link' ? 403 : 400, r.code, r.message);
    const update = { ...r.patch };
    (r.remove || []).forEach((path) => { update[path] = FieldValue.delete(); });
    await mtRef.update(update);
    return res.json({ ok: true });
  } catch (e) {
    logger.error('카톡 참석 링크 실패', { err: String((e && e.message) || e) });
    return fail(500, 'server', '잠시 후 다시 해 주세요.');
  }
});

/* ================= 오프라인 회원 → 앱 가입 회원 합치기 =================
   회장·총무가 [합치기]를 누르면 clubs/{c}/memberJobs 에 일감이 생기고,
   여기서 클럽 안의 모든 기록에서 오프라인 아이디를 새 uid 로 바꿔 쓴다.

   왜 서버에서 하나
     회비 명단은 회장·총무만, 구력은 한 번 적으면 잠기는 등 칸마다 규칙이
     다르다. 앱에서 하나하나 고치면 한 군데서 막혀 반만 합쳐진 채로 남는다.
     서버는 규칙을 거치지 않으므로 한 번에 끝까지 간다. 누가 부를 수
     있는지는 규칙(memberJobs 만들기 = 회장·총무)과 아래 확인이 막는다.
   판단은 mergeMember.js — 여기는 읽고 쓰기만. */
async function runMerge(clubRef, offlineId, uid) {
  const [offSnap, onSnap] = await Promise.all([
    clubRef.collection('members').doc(offlineId).get(),
    clubRef.collection('members').doc(uid).get(),
  ]);
  const check = mergeLib.checkMerge({
    offlineId, uid,
    offline: offSnap.exists ? offSnap.data() : null,
    online: onSnap.exists ? onSnap.data() : null,
  });
  if (!check.ok) return { status: 'failed', reason: check.code, detail: check.message };

  const mark = { from: offlineId, to: uid, at: new Date().toISOString() };
  let writer = db.batch();
  let pending = 0;
  let docs = 0;
  const flush = async (force) => {
    if (pending && (force || pending >= 400)) { await writer.commit(); writer = db.batch(); pending = 0; }
  };
  const rewrite = async (ref, data, extra = {}) => {
    const r = mergeLib.renameDeep(data, offlineId, uid);
    if (!r.changed) return;
    writer.set(ref, { ...r.value, ...extra });
    pending += 1; docs += 1;
    await flush(false);
  };

  for (const name of mergeLib.CLUB_COLLECTIONS) {
    const snap = await clubRef.collection(name).get();
    for (const d of snap.docs) {
      /* 이 두 문서는 아이디가 곧 문서 이름이라 아래에서 따로 옮긴다 */
      if ((name === 'members' || name === 'memberFees') && (d.id === offlineId || d.id === uid)) continue;
      await rewrite(d.ref, d.data(), name === 'meetings' ? { [mergeLib.MERGE_MARK]: mark } : {});
    }
  }
  const clubSnap = await clubRef.get();
  if (clubSnap.exists) await rewrite(clubRef, clubSnap.data());
  for (const field of ['hostClubId', 'guestClubId']) {
    const snap = await db.collection('clubMatches').where(field, '==', clubRef.id).get();
    for (const d of snap.docs) await rewrite(d.ref, d.data());
  }

  /* 회원 문서 — 비어 있는 칸만 채우고 오프라인 문서는 지운다 */
  const offData = mergeLib.renameDeep(offSnap.data(), offlineId, uid).value;
  const onData = mergeLib.renameDeep(onSnap.data(), offlineId, uid).value;
  writer.set(onSnap.ref, { ...onData, ...mergeLib.memberPatch(onData, offData, offlineId), mergedAt: new Date() });
  writer.delete(offSnap.ref);
  pending += 2;

  /* 개인 납부 내역 — 합치고 옛 것은 지운다(겹치면 앱 계정 쪽을 남긴다) */
  const [feeOff, feeOn] = await Promise.all([
    clubRef.collection('memberFees').doc(offlineId).get(),
    clubRef.collection('memberFees').doc(uid).get(),
  ]);
  if (feeOff.exists) {
    const a = mergeLib.renameDeep(feeOff.data(), offlineId, uid).value;
    const b = feeOn.exists ? mergeLib.renameDeep(feeOn.data(), offlineId, uid).value : {};
    writer.set(feeOn.ref, mergeLib.mergeKeep(b, a));
    writer.delete(feeOff.ref);
    pending += 2;
  }
  await flush(true);
  return { status: 'done', docs, detail: `기록 ${docs}건을 옮겼습니다.` };
}

exports.onMemberJobCreated = onDocumentCreated(
  { ...REGION, document: 'clubs/{clubId}/memberJobs/{jobId}', timeoutSeconds: 300 },
  async (event) => {
    const job = event.data?.data();
    if (!job || job.type !== 'mergeOffline') return;
    const clubRef = db.collection('clubs').doc(event.params.clubId);
    try {
      const result = await runMerge(clubRef, job.offlineId, job.uid);
      await event.data.ref.update({ ...result, doneAt: new Date() });
    } catch (e) {
      logger.error('mergeOffline failed', event.params.clubId, e);
      await event.data.ref.update({ status: 'failed', reason: 'exception', detail: String((e && e.message) || e) }).catch(() => {});
    }
  },
);

/* ============================================================
   대회 되돌리기 — 앱의 운영진 버튼(clubs/{c}/restoreJobs) → 지난 시각 상태로 (2026-10-06)
   서버 백업(PITR, 7일)은 서버에서만 지난 시각을 읽을 수 있다. 판단은 shared/restoreJob.js.
     preview: 그 시각·지금 숫자만 / restore: 지금 상태를 tournamentBackups 에 남기고 그 시각 상태로 /
     undo: 마지막으로 남긴 상태로(그 전에 지금 상태도 남긴다 — 취소도 취소할 수 있게)
   ⚠️ 규칙이 운영진만 일감을 만들게 막지만, 여기서도 요청한 사람이 운영진인지 다시 본다.
   ============================================================ */
exports.onRestoreJobCreated = onDocumentCreated(
  { ...REGION, document: 'clubs/{clubId}/restoreJobs/{jobId}', timeoutSeconds: 120 },
  async (event) => {
    const job = event.data?.data();
    if (!job) return;
    const done = (patch) => event.data.ref.update({ ...patch, doneAt: new Date() }).catch(() => {});
    try {
      const { restoreReadTime, tournamentCounts, isStaffDoc, RESTORE_TYPES } = await import('./shared/restoreJob.js');
      if (!RESTORE_TYPES.includes(job.type)) return done({ status: 'failed', reason: '모르는 요청입니다.' });
      const clubRef = db.collection('clubs').doc(event.params.clubId);
      const [club, member] = await Promise.all([clubRef.get(), clubRef.collection('members').doc(String(job.by || '')).get()]);
      if (!isStaffDoc(member.data(), club.data(), job.by)) return done({ status: 'failed', reason: '운영진만 되돌릴 수 있습니다.' });
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(String(job.tournamentId || ''))) return done({ status: 'failed', reason: '대회를 찾지 못했습니다.' });
      const tRef = clubRef.collection('tournaments').doc(job.tournamentId);
      const backups = clubRef.collection('tournamentBackups');
      const nowSnap = await tRef.get();
      const now = nowSnap.exists ? nowSnap.data() : null;
      const keepNow = (reason) => (now
        ? backups.doc(`${job.tournamentId}_${Date.now()}`).set({ tournamentId: job.tournamentId, savedAt: FieldValue.serverTimestamp(), by: job.by, reason, data: now })
        : Promise.resolve());

      if (job.type === 'undo') {
        const list = (await backups.where('tournamentId', '==', job.tournamentId).get()).docs
          .map((d) => ({ ref: d.ref, ...d.data() }))
          .sort((a, b) => (b.savedAt?.toMillis?.() || 0) - (a.savedAt?.toMillis?.() || 0));
        const last = list[0];
        if (!last?.data) return done({ status: 'failed', reason: '되돌리기 전 상태가 남아 있지 않습니다.' });
        await keepNow('undo 직전 상태');
        await tRef.set({ ...last.data, restoredAt: Date.now() });
        await last.ref.delete();
        return done({ status: 'done', now: tournamentCounts(last.data) });
      }

      const rt = restoreReadTime(job.at);
      if (!rt.ok) return done({ status: 'failed', reason: rt.error });
      const past = await db.runTransaction(async (tx) => {
        const s = await tx.get(tRef);
        return s.exists ? s.data() : null;
      }, { readOnly: true, readTime: Timestamp.fromMillis(rt.readMs) });
      if (job.type === 'preview') {
        return done({ status: 'done', readMs: rt.readMs, then: tournamentCounts(past), now: tournamentCounts(now) });
      }
      if (!past) return done({ status: 'failed', reason: '그 시각에는 이 대회가 없었습니다(개설 전).' });
      await keepNow('restore 직전 상태');
      await tRef.set({ ...past, restoredAt: Date.now() });
      await clubRef.collection('tournamentTrash').doc(job.tournamentId).delete().catch(() => {});
      return done({ status: 'done', readMs: rt.readMs, then: tournamentCounts(past), now: tournamentCounts(past) });
    } catch (e) {
      logger.error('restoreJob failed', event.params.clubId, e);
      return done({ status: 'failed', reason: '서버에서 처리하지 못했습니다. 잠시 뒤 다시 해 주세요.', detail: String((e && e.message) || e).slice(0, 200) });
    }
  },
);

/* ============================================================
   엑셀 작업 링크 — /excel 페이지가 부른다(firebase.json rewrites /api/excel). 판단은 shared/excelJob.js.
     GET  ?c=&j=            대회 이름·상태만(회원 이름 없음)
     GET  ?c=&j=&file=template  앱이 넣어 둔 양식(.xlsx) 내려받기
     POST ?c=&j=  (본문 = .xlsx 파일 그대로)  읽어서 칸 값만 일감에 적는다 — 대회는 건드리지 않는다
   링크(일감 id)를 아는 사람만, 3시간. 저장은 앱에서 운영진이 미리 보기를 보고 누른다.
   ============================================================ */
exports.excelJob = onRequest({ ...REGION, maxInstances: 5, memory: '512MiB' }, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const fail = (status, message) => res.status(status).json({ ok: false, message });
  try {
    const X = await import('./shared/excelJob.js');
    const c = String(req.query.c || ''); const j = String(req.query.j || '');
    if (!X.validId(c) || !X.validId(j)) return fail(400, '링크 주소가 잘못되었습니다. 앱에서 새 링크를 만들어 주세요.');
    const ref = db.collection('clubs').doc(c).collection('importJobs').doc(j);
    const snap = await ref.get();
    const job = snap.exists ? snap.data() : null;
    const open = X.jobOpen(job);
    if (!open.ok) return fail(404, open.message);

    if (req.method === 'GET' && req.query.file === 'template') {
      const buf = Buffer.from(String(job.template || ''), 'base64');
      if (!buf.length) return fail(404, '양식이 없습니다. 앱에서 새 링크를 만들어 주세요.');
      res.set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.set('Content-Disposition', X.attachmentHeader(job.fileName));
      return res.status(200).send(buf);
    }
    if (req.method === 'GET') {
      return res.json({
        ok: true, name: String(job.tournamentName || ''), status: job.status || 'waiting',
        uploads: Number(job.uploads) || 0, expiresAt: Number(job.expiresAt) || 0, error: job.lastError || '',
      });
    }
    if (req.method !== 'POST') return fail(405, '지원하지 않는 요청입니다.');
    const body = req.rawBody;
    if (!body || !body.length) return fail(400, '파일이 비어 있습니다.');
    if (body.length > X.EXCEL_MAX_BYTES) return fail(413, '파일이 너무 큽니다(2MB까지). 양식 파일인지 확인해 주세요.');
    const { readXlsx, XlsxError } = await import('./shared/xlsxLite.js');
    let all;
    try {
      all = readXlsx(new Uint8Array(body.buffer, body.byteOffset, body.length));
    } catch (e) {
      const msg = e instanceof XlsxError ? e.message : '파일을 읽지 못했습니다. 받은 양식에 적어 .xlsx 로 저장해 올려 주세요.';
      await ref.update({ lastError: msg, lastErrorAt: Date.now() }).catch(() => {});
      return fail(400, msg);
    }
    const picked = X.pickImportSheets(all);
    if (picked.error) {
      await ref.update({ lastError: picked.error, lastErrorAt: Date.now() }).catch(() => {});
      return fail(400, picked.error);
    }
    await ref.update({
      status: 'uploaded', sheetsJson: picked.json, uploadedAt: Date.now(),
      uploads: FieldValue.increment(1), lastError: '',
      upName: (() => { try { return decodeURIComponent(String(req.get('x-file-name') || '')).slice(0, 80); } catch (e) { return ''; } })(),
    });
    return res.json({ ok: true, message: '올렸습니다. 앱으로 돌아가 미리 보기를 확인하고 [이대로 저장]을 누르세요.' });
  } catch (e) {
    logger.error('excelJob failed', e);
    return fail(500, '서버에서 처리하지 못했습니다. 잠시 뒤 다시 해 주세요.');
  }
});

/* 대회를 지우면 휴지통에 이름만 남긴다 — 앱 대회 목록의 [최근 지운 대회 · 되살리기](운영진).
   내용은 남기지 않는다(서버 백업에서 지운 그 분의 상태로 되살린다 — onRestoreJobCreated) */
exports.onTournamentDeleted = onDocumentDeleted(
  { ...REGION, document: 'clubs/{clubId}/tournaments/{tournamentId}' },
  async (event) => {
    const t = event.data?.data() || {};
    await db.collection('clubs').doc(event.params.clubId).collection('tournamentTrash').doc(event.params.tournamentId)
      .set({ name: String(t.name || '').slice(0, 80), date: String(t.date || ''), deletedAt: Date.now() })
      .catch((e) => logger.error('tournamentTrash failed', e));
  },
);

/* ============================================================
   카카오 · 네이버 로그인 — 로그인 결과를 Firebase 커스텀 토큰으로
   호스팅의 /auth/** 가 여기로 온다(firebase.json rewrites). 판단은 socialAuth.js.
   비밀값은 functions/.env(배포 workflow 가 GitHub Secrets 에서 씀) 로만 들어온다.
   ============================================================ */
/* 로그인 결과를 state 이름으로 잠깐 맡겨 두는 곳 — socialAuth.js 「결과 맡겨 두기」 참고.
   ⚠️ 앱(클라이언트)은 이 컬렉션을 직접 읽지 못한다(규칙에 없음 = 거부). 서버만 쓴다. */
const HANDOFF = 'authHandoff';
const handoffStore = {
  async put(state, data) {
    await db.collection(HANDOFF).doc(state).set(data);
    /* 꺼내 가지 않은 오래된 것 조금씩 치우기(앱이 로그인 창으로 바로 받은 경우 남는다) */
    const old = await db.collection(HANDOFF)
      .where('at', '<', Date.now() - socialAuthLib.HANDOFF_TTL_MS).limit(20).get();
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

/* 계정 삭제 때 카카오·네이버 연결을 끊으려고 잠깐 맡겨 두는 액세스 토큰 — socialAuth.js 「연결 끊기」.
   ⚠️ 이것도 규칙에 없다 = 앱은 못 읽는다. 한 번 꺼내면 지운다. */
const UNLINK = 'authUnlink';
const unlinkStore = {
  async put(uid, data) {
    await db.collection(UNLINK).doc(uid).set(data);
    const old = await db.collection(UNLINK)
      .where('at', '<', Date.now() - socialAuthLib.UNLINK_TTL_MS).limit(20).get();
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
    fetch,
    auth: getAuth(),
    env: process.env,
    handoff: handoffStore,
    unlinkStore,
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

/* ============================================================
   대회 [지금 찾기] — 앱 관리자가 누르면 매일 02시 작업을 지금 한 번 돌린다

   흐름: 앱이 openSyncRuns/{id} 를 status:'requested' 로 만든다(규칙: 앱 관리자만)
         → 여기서 running → done / failed / skipped 로 바꾼다. 앱은 그 문서를 지켜본다.
   찾는 코드는 src/lib/tournamentSearch.js 그대로(배포 때 functions/shared 로 복사됨).

   ⚠️ 키는 functions/.env 의 ANTHROPIC_API_KEY(배포 workflow 가 GitHub Secrets 에서 씀).
      없으면 이 요청만 failed 로 끝나고 다른 함수에는 영향이 없다.
   ⚠️ 한 번에 하나만. 10분 안에 돌고 있는 것이 있으면 새 요청은 skipped.
   ⚠️ 이벤트 함수는 최대 9분. 찾기가 그보다 길면 running 으로 남는데,
      앱은 15분 넘은 running 을 "시간 초과"로 보여 준다.
   ============================================================ */
const OPEN_SYNC_RUNS = 'openSyncRuns';
const OPEN_SYNC_BUSY_MS = 10 * 60 * 1000;

exports.onOpenSyncRequested = onDocumentCreated(
  { ...REGION, document: `${OPEN_SYNC_RUNS}/{runId}`, timeoutSeconds: 540, memory: '1GiB', maxInstances: 1 },
  async (event) => {
    const req = event.data?.data();
    const ref = event.data?.ref;
    if (!req || !ref || req.status !== 'requested') return;
    const set = (patch) => ref.update(patch).catch((e) => logger.error('openSync status', e));

    /* 규칙이 막지만 한 번 더 — 앱 관리자가 아니면 돌리지 않는다(돈이 드는 일) */
    const admin = req.by ? await db.collection('appAdmins').doc(req.by).get() : null;
    if (!admin?.exists) { await set({ status: 'failed', reason: '앱 관리자만 돌릴 수 있습니다.', doneAt: Date.now() }); return; }

    /* 한 필드만 걸어 조회한다(두 필드면 복합 색인이 필요하다) */
    const recent = await db.collection(OPEN_SYNC_RUNS)
      .where('startedAt', '>', Date.now() - OPEN_SYNC_BUSY_MS).get();
    if (recent.docs.some((d) => d.id !== ref.id && d.get('status') === 'running')) { await set({ status: 'skipped', reason: '이미 찾는 중입니다. 끝나면 목록에 반영됩니다.', doneAt: Date.now() }); return; }

    if (!process.env.ANTHROPIC_API_KEY) {
      await set({ status: 'failed', reason: '서버에 ANTHROPIC_API_KEY 가 없습니다. GitHub Secrets 에 넣고 배포(서버 함수 포함)를 다시 돌려 주세요.', doneAt: Date.now() });
      return;
    }

    await set({ status: 'running', stage: 'fetch', startedAt: Date.now() });
    try {
      const [{ default: Anthropic }, search, sync] = await Promise.all([
        import('@anthropic-ai/sdk'),
        import('./shared/tournamentSearch.js'),
        import('./shared/openSync.js'),
      ]);
      const client = new Anthropic(search.clientOptions(process.env));
      const r = await search.runTournamentSync({
        client, db, FieldValue,
        today: sync.seoulToday(),
        by: `manual:${req.by}`,
        log: (...a) => logger.info('[openSync]', ...a),
        onStage: (stage) => { set({ stage }); },
      });
      await set({
        status: 'done',
        stage: 'done',
        found: r.found.length,
        added: r.added,
        updated: r.updated,
        deleted: r.deletes.length,
        skippedCount: r.skipped.length,
        cost: Math.round((r.aiCost || 0) * 100) / 100,
        warn: r.aiError ? `AI 찾기 실패 — KATO 목록만 반영(${r.aiError})`.slice(0, 300) : '',
        names: r.upserts.slice(0, 20).map(({ data }) => String(data.name || '').slice(0, 60)),
        doneAt: Date.now(),
      });
    } catch (e) {
      logger.error('openSync failed', e);
      let reason = String(e?.message || e);
      try { reason = (await import('./shared/tournamentSearch.js')).explainApiError(e); } catch { /* 그대로 */ }
      await set({ status: 'failed', reason: reason.slice(0, 300), doneAt: Date.now() });
    }
  },
);
