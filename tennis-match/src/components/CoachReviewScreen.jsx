/* ============================================================
   코치 승인 · 광고비 청구 — 앱 주인 전용

   돈의 방향: **코치가 앱에 낸다.** 상품은 「코치 탭 프로필 노출」 — 그 달
   코치 탭 맨 위 「광고」 칸에 프로필이 나간다(src/lib/coach.js). 원포인트 영상
   노출은 상품이 아니다(원포인트는 광고 0, 2026-12-16).

   광고 켜기와 청구를 한 화면에 둔 이유
     그 달 광고를 켜면 그 순간 청구할 근거가 생긴다. 두 화면으로 갈라 두면
     켜 놓고 청구를 잊는다 — 그건 그대로 받지 못한 돈이 된다.
     계약·금액·환불 조건은 코치와 앱 밖에서 맺는다. 앱에는 가격·결제가 없다.

   반려에 사유를 강제하는 이유
     사유 없이 반려하면 코치는 무엇을 고쳐야 할지 모른 채 같은 것을
     다시 낸다. 그 왕복이 몇 번 반복되면 코치가 떠난다.
   ============================================================ */
import React, { useState, useMemo, useEffect } from 'react';
import { View, Text, ScrollView, Pressable, Image, Linking } from 'react-native';
import {
  subCoaches, subCoachVideos, subCoachBillings,
  patchCoach, patchCoachVideo, saveCoachBilling,
} from '../lib/firestore';
import {
  COACH_STATUS, COACH_STATUS_LABEL, VIDEO_STATUS, VIDEO_STATUS_LABEL,
  statusTone, approvePatch, rejectPatch,
  billingMonth, billingId, billingAmountOk, billingTargets, billingDiff,
  publicCoaches, sortCoaches, isAdOn, adMonthsPatch, adOverflow, AD_SLOT_MAX,
  BILLING_MIN, BILLING_MAX, BILLING_STATUS, BILLING_STATUS_LABEL,
  videoThumb, lessonSlotText, sortLessonSlots,
} from '../lib/coach';
import { Label } from './pickers';
import { Card, SectionTitle, Chip, Btn, Field, EmptyState, Divider, StatCard } from './ui';
import { C, F } from '../lib/theme';

/* 반려 사유를 받는 작은 입력 — 목록 안에서 바로 쓴다 */
function RejectBox({ onCancel, onConfirm }) {
  const [why, setWhy] = useState('');
  return (
    <View style={{ marginTop: 8, backgroundColor: C.dangerBg, borderRadius: 8, padding: 10 }}>
      <Field placeholder="반려 사유 (코치에게 그대로 보입니다)" value={why} onChangeText={setWhy} />
      <View style={{ flexDirection: 'row', gap: 6 }}>
        <View style={{ flex: 1 }}>
          <Btn small full tone="outline" onPress={onCancel}>취소</Btn>
        </View>
        <View style={{ flex: 1 }}>
          <Btn small full tone="danger" disabled={!why.trim()}
            onPress={() => onConfirm(why.trim())}>반려</Btn>
        </View>
      </View>
    </View>
  );
}

export function CoachReviewScreen({ uid, flash }) {
  const [coaches, setCoaches] = useState([]);
  const [videos, setVideos] = useState([]);
  const [billings, setBillings] = useState([]);
  const [tab, setTab] = useState('queue');    // queue | billing
  const [rejecting, setRejecting] = useState(null);   // `${kind}:${id}`
  const [month, setMonth] = useState(billingMonth());
  const [amounts, setAmounts] = useState({});

  useEffect(() => subCoaches(setCoaches), []);
  useEffect(() => subCoachVideos(setVideos), []);
  useEffect(() => subCoachBillings(setBillings), []);

  const pendingCoaches = useMemo(
    () => coaches.filter((c) => c.status === COACH_STATUS.PENDING),
    [coaches],
  );
  const pendingVideos = useMemo(
    () => videos.filter((v) => v.status === VIDEO_STATUS.PENDING),
    [videos],
  );
  const nameOf = (id) => coaches.find((c) => c.id === id)?.name || id;

  const targets = useMemo(
    () => billingTargets(coaches, month),
    [coaches, month],
  );
  const diff = useMemo(
    () => billingDiff(targets, billings, month),
    [targets, billings, month],
  );
  const billingOf = (coachId) => billings.find((b) => b.id === billingId(coachId, month));

  /* 최근 6개월 — 지난달 미수금을 뒤늦게 받는 일이 흔하다 */
  const months = useMemo(() => {
    const out = [];
    const d = new Date();
    for (let i = 0; i < 6; i += 1) {
      out.push(billingMonth(new Date(d.getFullYear(), d.getMonth() - i, 1)));
    }
    return out;
  }, []);

  const okCoach = async (c) => {
    await patchCoach(c.id, approvePatch(uid));
    flash(`${c.name} 프로필을 승인했습니다`);
  };
  const noCoach = async (c, why) => {
    const p = rejectPatch(uid, why);
    if (!p) return;
    await patchCoach(c.id, p);
    setRejecting(null);
    flash(`${c.name} 프로필을 반려했습니다`);
  };
  const okVideo = async (v) => {
    await patchCoachVideo(v.id, approvePatch(uid));
    flash('영상을 승인했습니다 — 코치 상세 화면에 보입니다');
  };
  const noVideo = async (v, why) => {
    const p = rejectPatch(uid, why);
    if (!p) return;
    await patchCoachVideo(v.id, p);
    setRejecting(null);
    flash('영상을 반려했습니다');
  };

  const saveBilling = async (t, status) => {
    const key = billingId(t.coachId, month);
    const raw = amounts[t.coachId] ?? billingOf(t.coachId)?.amount ?? BILLING_MAX;
    /* 면제는 금액 검사를 하지 않는다 — 0원이 정상이기 때문 */
    if (status !== BILLING_STATUS.WAIVED && !billingAmountOk(raw)) {
      flash(`${BILLING_MIN.toLocaleString()}~${BILLING_MAX.toLocaleString()}원 사이로 넣어 주세요`);
      return;
    }
    await saveCoachBilling(key, {
      coachId: t.coachId,
      coachName: t.name,
      month,
      amount: status === BILLING_STATUS.WAIVED ? 0 : Number(raw),
      product: 'coach-tab-profile',   // 코치 탭 프로필 노출(2026-12-16 상품 정의)
      status,
      ...(status === BILLING_STATUS.PAID
        ? { paidAt: new Date().toISOString(), confirmedBy: uid } : {}),
    });
    flash({
      [BILLING_STATUS.BILLED]: '청구서를 만들었습니다',
      [BILLING_STATUS.PAID]: '입금 확인했습니다',
      [BILLING_STATUS.WAIVED]: '이 달은 면제로 두었습니다',
    }[status]);
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
      <View style={{ flexDirection: 'row', gap: 6, marginBottom: 12 }}>
        <Chip tone={tab === 'queue' ? 'green' : 'outline'} onPress={() => setTab('queue')}>
          승인 대기 {pendingCoaches.length + pendingVideos.length > 0
            ? `(${pendingCoaches.length + pendingVideos.length})` : ''}
        </Chip>
        <Chip tone={tab === 'billing' ? 'green' : 'outline'} onPress={() => setTab('billing')}>
          광고비 {diff.unpaid.length > 0 ? `(미수 ${diff.unpaid.length})` : ''}
        </Chip>
      </View>

      {tab === 'queue' ? (
        <View>
          <SectionTitle hint={`${pendingCoaches.length}명`}>프로필 승인 대기</SectionTitle>
          {pendingCoaches.length === 0 && (
            <Card><Text style={{ fontSize: 12, color: C.sub }}>대기 중인 프로필이 없습니다</Text></Card>
          )}
          {pendingCoaches.map((c) => (
            <Card key={c.id} style={{ marginTop: 8 }}>
              <Text style={F.bodyBold}>{c.name}</Text>
              <Text style={{ fontSize: 11, color: C.sub, marginTop: 2 }}>
                {c.regionText}{c.phone ? ` · ${c.phone}` : ''}
              </Text>
              {!!c.intro && (
                <Text style={{ fontSize: 12, color: C.text, marginTop: 6 }}>{c.intro}</Text>
              )}
              <Text style={{ fontSize: 12, color: C.text, marginTop: 8, lineHeight: 19 }}>
                {c.career}
              </Text>
              {(c.certs || []).length > 0 && (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 8 }}>
                  {c.certs.map((x) => <Chip key={x} tone="soft">{x}</Chip>)}
                </View>
              )}
              {(c.lessonSlots || []).length > 0 && (
                <Text style={{ fontSize: 11, color: C.sub, marginTop: 8 }}>
                  {sortLessonSlots(c.lessonSlots).map(lessonSlotText).join(' / ')}
                </Text>
              )}

              {rejecting === `coach:${c.id}` ? (
                <RejectBox onCancel={() => setRejecting(null)} onConfirm={(w) => noCoach(c, w)} />
              ) : (
                <View style={{ flexDirection: 'row', gap: 6, marginTop: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Btn small full tone="outline"
                      onPress={() => setRejecting(`coach:${c.id}`)}>반려</Btn>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Btn small full onPress={() => okCoach(c)}>승인</Btn>
                  </View>
                </View>
              )}
            </Card>
          ))}

          <SectionTitle hint={`${pendingVideos.length}편`}>영상 승인 대기</SectionTitle>
          {pendingVideos.length === 0 && (
            <Card><Text style={{ fontSize: 12, color: C.sub }}>대기 중인 영상이 없습니다</Text></Card>
          )}
          {pendingVideos.map((v) => (
            <Card key={v.id} style={{ marginTop: 8 }}>
              <Pressable onPress={() => Linking.openURL(v.url)}>
                {!!videoThumb(v.url) && (
                  <Image source={{ uri: videoThumb(v.url) }}
                    style={{ width: '100%', height: 150, borderRadius: 8, backgroundColor: C.fill }} />
                )}
                <Text style={[F.bodyBold, { marginTop: 8 }]}>{v.title}</Text>
                <Text style={{ fontSize: 11, color: C.sub, marginTop: 2 }}>
                  {v.coachName || nameOf(v.coachId)} · 눌러서 영상 확인
                </Text>
                {!!v.note && (
                  <Text style={{ fontSize: 12, color: C.text, marginTop: 6 }}>{v.note}</Text>
                )}
              </Pressable>

              {rejecting === `video:${v.id}` ? (
                <RejectBox onCancel={() => setRejecting(null)} onConfirm={(w) => noVideo(v, w)} />
              ) : (
                <View style={{ flexDirection: 'row', gap: 6, marginTop: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Btn small full tone="outline"
                      onPress={() => setRejecting(`video:${v.id}`)}>반려</Btn>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Btn small full onPress={() => okVideo(v)}>승인</Btn>
                  </View>
                </View>
              )}
            </Card>
          ))}
        </View>
      ) : (
        <View>
          <Label hint="지난달 미수금도 여기서 처리합니다">청구 월</Label>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {months.map((m) => (
              <Chip key={m} tone={month === m ? 'green' : 'outline'} onPress={() => setMonth(m)}>
                {m}
              </Chip>
            ))}
          </View>

          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
            <StatCard value={`${diff.billed.toLocaleString()}원`} label="청구" style={{ flex: 1 }}
              tone={diff.inSync ? 'default' : 'warn'} />
            <StatCard value={`${diff.collected.toLocaleString()}원`} label="입금" style={{ flex: 1 }}
              tone="green" />
            <StatCard value={`${diff.outstanding.toLocaleString()}원`} label="미수금" style={{ flex: 1 }}
              tone={diff.outstanding > 0 ? 'warn' : 'default'} />
          </View>

          {diff.missing.length > 0 && (
            <Card style={{ marginTop: 10, backgroundColor: C.warnBg }}>
              <Text style={{ fontSize: 12, color: C.warn, lineHeight: 18 }}>
                광고가 나갔는데 청구서를 안 만든 코치가 {diff.missing.length}명 있습니다:
                {' '}{diff.missing.map((t) => t.name).join(', ')}
                {'\n'}그대로 두면 받지 못한 돈이 됩니다.
              </Text>
            </Card>
          )}

          {diff.outOfRange.length > 0 && (
            <Card style={{ marginTop: 10, backgroundColor: C.warnBg }}>
              <Text style={{ fontSize: 12, color: C.warn, lineHeight: 18 }}>
                금액이 {BILLING_MIN.toLocaleString()}~{BILLING_MAX.toLocaleString()}원 범위를 벗어난 건이
                {' '}{diff.outOfRange.length}건 있습니다: {diff.outOfRange.map((b) => b.coachName).join(', ')}
              </Text>
            </Card>
          )}

          <SectionTitle hint={`코치 탭 맨 위 「광고」 칸 · 최대 ${AD_SLOT_MAX}명 · 지역이 맞을 때 보임`}>
            {month} 코치 탭 광고
          </SectionTitle>
          {adOverflow(coaches, month) > 0 && (
            <Card style={{ marginTop: 6, backgroundColor: C.warnBg }}>
              <Text style={{ fontSize: 12, color: C.warn, lineHeight: 18 }}>
                광고를 켠 코치가 칸({AD_SLOT_MAX}명)보다 {adOverflow(coaches, month)}명 많습니다. 같은 지역이면 이름순으로
                앞의 {AD_SLOT_MAX}명만 보입니다 — 노출되지 않는 코치에게 청구하지 않도록 조정해 주세요.
              </Text>
            </Card>
          )}
          {sortCoaches(publicCoaches(coaches)).map((c) => {
            const on = isAdOn(c, month);
            return (
              <Pressable key={c.id}
                onPress={async () => {
                  await patchCoach(c.id, adMonthsPatch(c, month, !on));
                  flash(on ? `${c.name} · ${month} 광고를 껐습니다` : `${c.name} · ${month} 광고를 켰습니다 — 청구 대상이 됩니다`);
                }}
                style={({ pressed }) => ({
                  marginTop: 6, minHeight: 48, borderRadius: 10, paddingHorizontal: 12,
                  flexDirection: 'row', alignItems: 'center', backgroundColor: on ? C.greenSoft : C.surface,
                  borderWidth: 1, borderColor: on ? C.green : C.border, opacity: pressed ? 0.8 : 1,
                })}>
                <Text style={[F.bodyBold, { flex: 1 }]}>{c.name}</Text>
                <Chip tone={on ? 'green' : 'outline'}>{on ? '광고 켜짐' : '광고 안 함'}</Chip>
              </Pressable>
            );
          })}

          <SectionTitle hint="그 달 코치 탭 광고 칸에 나간 코치만">
            {month} 청구 대상
          </SectionTitle>

          {targets.length === 0 ? (
            <EmptyState
              icon="🧾"
              title="청구할 건이 없습니다"
              body="위에서 그 달 광고를 켠 코치만 청구 대상이 됩니다. 광고가 안 나갔으면 받을 근거도 없습니다."
            />
          ) : targets.map((t) => {
            const b = billingOf(t.coachId);
            const val = String(amounts[t.coachId] ?? b?.amount ?? BILLING_MAX);
            const paid = b?.status === BILLING_STATUS.PAID;
            const waived = b?.status === BILLING_STATUS.WAIVED;
            return (
              <Card key={t.coachId} style={{ marginTop: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <View style={{ flex: 1 }}>
                    <Text style={F.bodyBold}>{t.name}</Text>
                    <Text style={{ fontSize: 11, color: C.sub, marginTop: 2 }}>
                      코치 탭 프로필 노출
                    </Text>
                  </View>
                  {b
                    ? (
                      <Chip tone={paid ? 'green' : waived ? 'soft' : 'warn'}>
                        {BILLING_STATUS_LABEL[b.status] || b.status}
                      </Chip>
                    )
                    : <Chip tone="outline">청구 전</Chip>}
                </View>

                <Divider style={{ marginVertical: 10 }} />

                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Field keyboardType="number-pad" suffix="원" value={val}
                      onChangeText={(v) => setAmounts({ ...amounts, [t.coachId]: v })} />
                  </View>
                  <Btn small tone="outline"
                    onPress={() => saveBilling(t, BILLING_STATUS.BILLED)}>청구</Btn>
                  <Btn small disabled={paid}
                    onPress={() => saveBilling(t, BILLING_STATUS.PAID)}>입금됨</Btn>
                </View>

                <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: 8 }}>
                  <Pressable onPress={() => saveBilling(t, BILLING_STATUS.WAIVED)}>
                    <Text style={{ fontSize: 11, color: C.faint }}>
                      {waived ? '면제 상태' : '이 달 면제 (무료 체험 등)'}
                    </Text>
                  </Pressable>
                </View>

                {!waived && !billingAmountOk(val) && (
                  <Text style={{ fontSize: 11, color: C.danger, marginTop: 6 }}>
                    {BILLING_MIN.toLocaleString()}~{BILLING_MAX.toLocaleString()}원 사이여야 합니다
                  </Text>
                )}
              </Card>
            );
          })}

          <Text style={{ fontSize: 11, color: C.faint, marginTop: 16, lineHeight: 18 }}>
            코치가 앱에 내는 광고비입니다(상품: 코치 탭 프로필 노출 · 원포인트와 무관).
            조건·환불은 코치와 맺는 별도 계약을 따릅니다. 지금은 청구서를 만들고 입금을
            손으로 확인하는 장부까지이며, 앱 안에는 광고 가격·구매·결제가 없습니다.
            {'\n'}코치는 이 화면을 볼 수 없습니다.
          </Text>
        </View>
      )}
    </ScrollView>
  );
}
