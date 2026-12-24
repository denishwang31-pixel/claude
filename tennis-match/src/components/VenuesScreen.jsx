/* 코트장 관리 — 클럽이 여러 곳을 운영할 때
   코트장별 면수 · 운영시간 · 타임 길이 · 리드(담당자) 지정 */
import React, { useState, useEffect } from 'react';
import { View, Text, Pressable } from 'react-native';
import {
  addVenue, updateVenue, deleteVenue, publishClubDirectory,
  saveVenueFee, saveVenueNotify,
} from '../lib/firestore';
import { feeScopeOf, FEE_SCOPE } from '../lib/scope';
import { NotifyPrefs, VenueFeeOverride, VenueOverrideBadges } from './ScopeControls';
import { roundsFromSettings, toMinutes, DEFAULT_SETTINGS } from '../lib/schedule';
import { normalizeRoundMinutes, roundMinutesLabel } from '../lib/constants';
import { RoundMinutesPicker } from './RoundMinutesPicker';
import {
  normalizeCourtNames, courtNameProblems, defaultCourtName,
} from '../lib/courtNames';
import { Card, SectionTitle, Chip, Btn, Field } from './ui';
import {
  MODES as BOOKING_MODES, LEADS as BOOKING_LEADS, leadLabel as bookingLeadLabel, normalizeBooking, describeBooking,
} from '../lib/bookingOpen';
import { C } from '../lib/theme';

const blankVenue = (settings) => ({
  name: '',
  courts: String(settings?.courts ?? 2),
  courtNames: [],
  startTime: settings?.startTime ?? '10:00',
  endTime: settings?.endTime ?? '13:00',
  roundMinutes: settings?.roundMinutes ?? 40,
  leadId: null,
  addr: '',
});

function VenueForm({ draft, setDraft, members, onSubmit, submitLabel, onCancel }) {
  const rounds = roundsFromSettings(draft);
  const timeOk = toMinutes(draft.startTime) != null && toMinutes(draft.endTime) != null;
  return (
    <Card>
      <Text style={{ fontSize: 11, color: C.sub, marginBottom: 4 }}>코트장 이름</Text>
      <Field placeholder="예: 올림픽공원 테니스장" value={draft.name} onChangeText={(v) => setDraft({ ...draft, name: v })} />

      <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 11, color: C.sub, marginBottom: 4 }}>면수</Text>
          <Field keyboardType="number-pad" value={String(draft.courts)} onChangeText={(v) => setDraft({ ...draft, courts: v })} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 11, color: C.sub, marginBottom: 4 }}>시작</Text>
          <Field placeholder="10:00" value={draft.startTime} onChangeText={(v) => setDraft({ ...draft, startTime: v })} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 11, color: C.sub, marginBottom: 4 }}>종료</Text>
          <Field placeholder="13:00" value={draft.endTime} onChangeText={(v) => setDraft({ ...draft, endTime: v })} />
        </View>
      </View>

      {/* 코트 이름.

          ⚠️ 코트를 1·2·3 으로만 부르면 현장과 표가 다른 말을 한다.
             실제 코트장은 A·B·C 이거나, 9·10·11 처럼 그 코트장 전체
             번호 중 우리가 빌린 것만 떼어 쓴다. 코트에 서 있는 사람이
             표에 적힌 "2번 코트"를 찾아 헤매면 표를 안 보게 된다.
             비워 두면 예전처럼 1·2·3 이다. */}
      <Text style={{ fontSize: 11, color: C.sub, marginTop: 10, marginBottom: 4 }}>
        코트 이름 <Text style={{ color: C.faint }}>(비우면 1·2·3 — 예: A·B·C 또는 9·10·11)</Text>
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {normalizeCourtNames(draft.courtNames, draft.courts).map((nm, i) => (
          <View key={`court-${i}`} style={{ width: 72 }}>
            <Field
              placeholder={defaultCourtName(i + 1)}
              value={nm}
              maxLength={8}
              onChangeText={(v) => {
                const next = normalizeCourtNames(draft.courtNames, draft.courts);
                next[i] = v;
                setDraft({ ...draft, courtNames: next });
              }} />
          </View>
        ))}
      </View>
      {courtNameProblems(draft.courtNames, draft.courts).map((msg) => (
        <Text key={msg} style={{ fontSize: 11.5, color: C.danger, marginTop: 5 }}>{msg}</Text>
      ))}

      <Text style={{ fontSize: 11, color: C.sub, marginTop: 8, marginBottom: 4 }}>한 타임 길이</Text>
      <RoundMinutesPicker
        value={draft.roundMinutes}
        onChange={(v) => setDraft({ ...draft, roundMinutes: v })}
      />

      <Text style={{ fontSize: 11, color: C.sub, marginTop: 10, marginBottom: 4 }}>
        대표 담당자 <Text style={{ color: C.faint }}>(이 코트장 연락 담당 · 선택)</Text>
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        <Chip tone={!draft.leadId ? 'green' : 'outline'} onPress={() => setDraft({ ...draft, leadId: null })}>미지정</Chip>
        {members.map((m) => (
          <Chip key={m.id} tone={draft.leadId === m.id ? 'green' : 'outline'}
            onPress={() => setDraft({ ...draft, leadId: m.id })}>{m.name}</Chip>
        ))}
      </View>

      <View style={{ marginTop: 8 }}>
        <Text style={{ fontSize: 11, color: C.sub, marginBottom: 4 }}>주소 (선택)</Text>
        <Field placeholder="서울 송파구 올림픽로 424" value={draft.addr || ''} onChangeText={(v) => setDraft({ ...draft, addr: v })} />
      </View>

      {/* 코트 예약 오픈 알림(2026-12-24, src/lib/bookingOpen.js) — 오픈 전에 운영진·담당에게 알림.
          예약을 대신 하지는 않는다. 예약 페이지 주소를 넣으면 알림을 눌렀을 때 그 페이지가 열린다. */}
      <Text style={{ fontSize: 11, color: C.sub, marginTop: 12, marginBottom: 4 }}>
        예약 오픈 알림 <Text style={{ color: C.faint }}>(공공 코트 예약이 열리는 때 · 선택)</Text>
      </Text>
      {(() => {
        const b = draft.bookingOpen || {};
        const setB = (patch) => setDraft({ ...draft, bookingOpen: { time: '10:00', lead: 30, day: 1, daysBefore: 7, ...b, ...patch } });
        return (
          <View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              <Chip tone={!b.mode ? 'green' : 'outline'} onPress={() => setDraft({ ...draft, bookingOpen: null })}>알림 없음</Chip>
              {BOOKING_MODES.map((m) => (
                <Chip key={m.key} tone={b.mode === m.key ? 'green' : 'outline'} onPress={() => setB({ mode: m.key })}>{m.label}</Chip>
              ))}
            </View>
            {!!b.mode && (
              <>
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 11, color: C.sub, marginBottom: 4 }}>{b.mode === 'monthly' ? '매월 며칠' : '이용일 며칠 전'}</Text>
                    <Field keyboardType="number-pad" suffix={b.mode === 'monthly' ? '일' : '일 전'}
                      value={String(b.mode === 'monthly' ? (b.day ?? 1) : (b.daysBefore ?? 7))}
                      onChangeText={(t) => setB(b.mode === 'monthly' ? { day: t.replace(/[^0-9]/g, '') } : { daysBefore: t.replace(/[^0-9]/g, '') })} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 11, color: C.sub, marginBottom: 4 }}>오픈 시각</Text>
                    <Field placeholder="10:00" value={b.time || ''} onChangeText={(t) => setB({ time: t })} />
                  </View>
                </View>
                <Text style={{ fontSize: 11, color: C.sub, marginTop: 8, marginBottom: 4 }}>미리 알림</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {BOOKING_LEADS.map((l) => (
                    <Chip key={l} tone={Number(b.lead ?? 30) === l ? 'green' : 'outline'} onPress={() => setB({ lead: l })}>{bookingLeadLabel(l)}</Chip>
                  ))}
                </View>
                <Text style={{ fontSize: 11, color: C.sub, marginTop: 8, marginBottom: 4 }}>예약 페이지 주소 (선택)</Text>
                <Field placeholder="https://" autoCapitalize="none" keyboardType="url" value={b.url || ''} onChangeText={(t) => setB({ url: t })} />
                <Text style={{ fontSize: 11, color: normalizeBooking(b) ? C.green2 : C.danger, marginTop: 6, lineHeight: 16 }}>
                  {normalizeBooking(b)
                    ? `→ ${describeBooking(b)}${b.mode === 'before' ? ' (이 코트장의 테니스 모임 날짜로 계산)' : ''}`
                    : '오픈 시각을 10:00 처럼 적어 주세요'}
                </Text>
              </>
            )}
          </View>
        );
      })()}

      {timeOk && (
        <Text style={{ fontSize: 11, color: C.green2, marginTop: 8 }}>
          → {draft.startTime}~{draft.endTime} · {draft.courts}면 · {rounds}타임 (한 타임 최대 {(Number(draft.courts) || 0) * 4}명)
        </Text>
      )}

      <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
        <Btn disabled={!draft.name || !timeOk} onPress={onSubmit}>{submitLabel}</Btn>
        {onCancel && <Btn tone="ghost" onPress={onCancel}>취소</Btn>}
      </View>
    </Card>
  );
}

export function Venues({ clubId, club, venues, members, isAdmin, flash }) {
  const settings = { ...DEFAULT_SETTINGS, ...(club?.settings || {}) };
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState(blankVenue(settings));
  const [editId, setEditId] = useState(null);
  const [editDraft, setEditDraft] = useState(null);
  /* 어느 코트장의 "따로 정하기"를 펼쳐 두었나 */
  const [tuning, setTuning] = useState(null);
  const [feeDraft, setFeeDraft] = useState({ feeAmount: '', feeDueDay: '', feeAccount: '' });
  const feeByVenue = feeScopeOf(club) === FEE_SCOPE.VENUE;

  /* 펼칠 때마다 그 코트장의 현재 값을 담는다.
     ⚠️ 빈 문자열은 "안 정함"이다 — 0 으로 채우면 회비 0원인 코트장이
        되어 버린다(scope.resolve 참고). */
  useEffect(() => {
    const v = venues.find((x) => x.id === tuning);
    const txt = (n) => (n === undefined || n === null || n === '' ? '' : String(n));
    setFeeDraft({
      feeAmount: txt(v?.feeAmount),
      feeDueDay: txt(v?.feeDueDay),
      feeAccount: v?.feeAccount || '',
    });
  }, [tuning]);

  /* 빈칸은 저장하지 않고 지운다. 그래야 다시 전체 설정을 따라간다.
     (지우기와 0 저장을 나누는 일은 saveVenueFee 안에서 한다) */
  const saveFee = async (v) => {
    try {
      await saveVenueFee(clubId, v.id, feeDraft);
      flash(`${v.name} 회비 설정을 저장했습니다`);
    } catch (e) { flash('저장하지 못했습니다'); }
  };

  const nameOf = (id) => members.find((m) => m.id === id)?.name;

  /* 코트장이 바뀌면 공개 목록에도 반영한다.
     코트 검색 화면이 "이 코트를 쓰는 클럽"을 이 값으로 찾기 때문이다.
     여기서 안 밀어 주면 코트장을 등록해도 코트 검색에는 영영 안 나온다.
     이름과 주소만 나가고 리드·시간표는 클럽 안에 남는다. */
  const syncDirectory = (next) => {
    if (!clubId || !club?.name) return;
    publishClubDirectory(clubId, {
      name: club.name,
      region: club.region || '',
      memberCount: members.length,
      searchable: club.searchable !== false,
      image: club.image || '',
      hasPassword: !!club.joinPassword,
      venues: next,
    }).catch(() => {});
  };

  const normalize = (d) => {
    const courts = Math.max(1, Math.min(20, Number(d.courts) || 1));
    return {
    name: d.name.trim(),
    courts,
    /* ⚠️ 면수에 맞춰 잘라서 저장한다. 면수를 줄였는데 이름이 남아
       있으면, 나중에 다시 늘릴 때 고친 적 없는 이름이 되살아난다. */
    courtNames: normalizeCourtNames(d.courtNames, courts),
    startTime: d.startTime,
    endTime: d.endTime,
    roundMinutes: normalizeRoundMinutes(d.roundMinutes),
    leadId: d.leadId || null,
    addr: (d.addr || '').trim(),
    bookingOpen: normalizeBooking(d.bookingOpen),   // 예약 오픈 알림(없으면 null)
    };
  };

  return (
    <View>
      <Card>
        <Text style={{ fontSize: 12, color: C.sub, lineHeight: 18 }}>
          클럽이 여러 코트장을 운영하면 여기에 등록하세요. 코트장마다
          <Text style={{ fontWeight: '700' }}> 면수·운영시간·대표 담당자</Text>를 따로 관리합니다.
          모임을 등록할 때 코트장을 고르면 그 값이 자동으로 채워집니다.
        </Text>
      </Card>

      <SectionTitle>등록된 코트장 ({venues.length})</SectionTitle>
      {venues.map((v) => {
        const editing = editId === v.id;
        if (editing) {
          return (
            <View key={v.id} style={{ marginBottom: 8 }}>
              <VenueForm
                draft={editDraft} setDraft={setEditDraft} members={members}
                submitLabel="저장"
                onSubmit={() => {
                  const n = normalize(editDraft);
                  updateVenue(clubId, v.id, n);
                  syncDirectory(venues.map((x) => (x.id === v.id ? { ...x, ...n } : x)));
                  setEditId(null);
                  flash('코트장 수정됨');
                }}
                onCancel={() => setEditId(null)}
              />
            </View>
          );
        }
        return (
          <Card key={v.id} style={{ marginBottom: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, fontWeight: '800' }}>{v.name}</Text>
                <Text style={{ fontSize: 12, color: C.sub, marginTop: 3 }}>
                  {v.startTime}~{v.endTime} · {v.courts}면 · {roundMinutesLabel(v.roundMinutes)}/타임 → {roundsFromSettings(v)}타임
                </Text>
                {v.addr ? <Text style={{ fontSize: 11, color: C.faint, marginTop: 2 }}>{v.addr}</Text> : null}
                <View style={{ flexDirection: 'row', gap: 6, marginTop: 6 }}>
                  <Chip tone={v.leadId ? 'lime' : 'outline'}>
                    담당: {nameOf(v.leadId) || '미지정'}
                  </Chip>
                </View>
                <VenueOverrideBadges club={club} venue={v} />
                {!!describeBooking(v.bookingOpen) && (
                  <Text style={{ fontSize: 11.5, color: C.info, marginTop: 6, fontWeight: '700' }}>
                    {`📣 예약 ${describeBooking(v.bookingOpen)}`}
                  </Text>
                )}
              </View>
              {isAdmin && (
                <View style={{ gap: 6 }}>
                  <Btn small tone="ghost" onPress={() => { setEditId(v.id); setEditDraft({ ...v, courts: String(v.courts), courtNames: normalizeCourtNames(v.courtNames, v.courts) }); }}>수정</Btn>
                  <Pressable onPress={() => {
                    deleteVenue(clubId, v.id);
                    syncDirectory(venues.filter((x) => x.id !== v.id));
                    flash('삭제됨');
                  }}>
                    <Text style={{ fontSize: 11, color: C.danger, textAlign: 'center' }}>삭제</Text>
                  </Pressable>
                </View>
              )}
            </View>

            {/* 이 코트장만 다르게 — 회비·알림.
               접어 두는 이유: 대부분의 코트장은 전체 설정을 그대로 쓴다.
               항상 펼쳐 두면 "여기도 뭔가 정해야 하나" 싶어진다. */}
            {isAdmin && (
              <Pressable onPress={() => setTuning(tuning === v.id ? null : v.id)}
                style={{
                  marginTop: 10, paddingTop: 10,
                  borderTopWidth: 1, borderTopColor: C.border,
                  flexDirection: 'row', alignItems: 'center',
                }}>
                <Text style={{ flex: 1, fontSize: 12, color: C.sub, fontWeight: '700' }}>
                  이 코트장만 다르게 (회비 · 알림)
                </Text>
                <Text style={{ fontSize: 12, color: C.faint }}>
                  {tuning === v.id ? '접기' : '펼치기'}
                </Text>
              </Pressable>
            )}

            {isAdmin && tuning === v.id && (
              <View style={{ marginTop: 10 }}>
                {feeByVenue ? (
                  <>
                    <VenueFeeOverride club={club} draft={feeDraft} setDraft={setFeeDraft} />
                    <View style={{ marginTop: 10 }}>
                      <Btn small onPress={() => saveFee(v)}>회비 저장</Btn>
                    </View>
                  </>
                ) : (
                  <Text style={{ fontSize: 11.5, color: C.sub, lineHeight: 18 }}>
                    지금은 회비를 <Text style={{ fontWeight: '700' }}>클럽 하나로</Text> 걷고 있어서
                    코트장별 금액을 쓰지 않습니다. 나누려면 [설정] → [회비 청구 단위]에서
                    "코트장마다"를 고르세요.
                  </Text>
                )}

                <SectionTitle>알림</SectionTitle>
                <NotifyPrefs
                  club={club} venue={v}
                  onChange={async (key, value) => {
                    try {
                      await saveVenueNotify(clubId, v.id, key, value);
                      flash(value === null ? '전체 설정을 따릅니다'
                        : value ? '켰습니다' : '껐습니다');
                    } catch (e) { flash('바꾸지 못했습니다'); }
                  }}
                />
              </View>
            )}
          </Card>
        );
      })}
      {venues.length === 0 && (
        <Card><Text style={{ fontSize: 12, color: C.sub }}>
          등록된 코트장이 없습니다. 한 곳만 쓰는 클럽은 등록하지 않아도 됩니다
          (클럽 설정의 기본 코트/시간이 사용됩니다).
        </Text></Card>
      )}

      {isAdmin && (
        adding ? (
          <View style={{ marginTop: 12 }}>
            <SectionTitle>새 코트장</SectionTitle>
            <VenueForm
              draft={draft} setDraft={setDraft} members={members}
              submitLabel="추가"
              onSubmit={() => {
                const n = normalize(draft);
                addVenue(clubId, n);
                syncDirectory([...venues, n]);
                setDraft(blankVenue(settings)); setAdding(false); flash('코트장 추가됨');
              }}
              onCancel={() => setAdding(false)}
            />
          </View>
        ) : (
          <View style={{ marginTop: 12 }}>
            <Btn full onPress={() => { setDraft(blankVenue(settings)); setAdding(true); }}>+ 코트장 추가</Btn>
          </View>
        )
      )}
    </View>
  );
}
