/* 아래에서 올라오는 시트들 */
import React, { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, Switch, Text, TextInput, View } from 'react-native';
import { canOpen, copyText, openLink, shareText } from './links.js';
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';
import Constants from 'expo-constants';
import Slip from './components/Slip.js';
import { Btn, Chip, Display, Fine, Mono, Row, Sheet, useTheme } from './ui.js';
import { LOCS, MENU, MENUS, PAYDAY_OPTIONS } from './data.js';
import { propReason } from './engine.js';
import { LOCATION_SUMMARY, LOCATION_TERMS, LOCATION_TERMS_URL, PRIVACY_TEXT, PRIVACY_URL, TREND_SUMMARY } from './legal.js';

function Input(props) {
  const t = useTheme();
  return <TextInput placeholderTextColor={t.ink2} {...props}
    style={[{ minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: t.line, backgroundColor: t.paper, color: t.ink, paddingHorizontal: 12, fontSize: 15 }, props.style]} />;
}

/* ---------- 근무지 ----------
   gps: 위치 동의 → 휴대폰 권한 요청 → 허용되면 "내 위치" 모드. 거절하면 목록 그대로.
   ⚠️ 동의 화면을 먼저 보여 주고 나서 OS 권한을 묻는다(위치정보법: 약관 명시 + 동의). */
export function LocationSheet({ visible, loc, gpsOn, gpsAvailable, onPick, onGps, onClose }) {
  const t = useTheme();
  const [v, setV] = useState('');
  const [ask, setAsk] = useState(false);
  const [full, setFull] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (visible) { setAsk(false); setFull(false); setBusy(false); } }, [visible]);
  if (ask) {
    return (
      <Sheet visible={visible} title="내 위치로 근처 가게 찾기" onClose={onClose}>
        <Text style={{ fontSize: 13, lineHeight: 20, color: t.ink }}>{LOCATION_SUMMARY}</Text>
        <Btn size="sm" title={full ? '위치기반서비스 이용약관 접기' : '위치기반서비스 이용약관 전문 보기'} onPress={() => setFull(!full)} />
        {full ? <Text style={{ fontSize: 12, lineHeight: 19, color: t.ink2 }}>{LOCATION_TERMS}</Text> : null}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Btn size="md" style={{ flex: 1 }} title="취소" onPress={() => setAsk(false)} />
          <Btn size="md" kind="yolk" style={{ flex: 1 }} title={busy ? '확인 중…' : '동의하고 켜기'} disabled={busy}
            onPress={async () => { setBusy(true); await onGps(); setBusy(false); }} />
        </View>
        <Fine>동의하지 않아도 지역 목록으로 똑같이 쓸 수 있어요. 다음 화면에서 휴대폰이 위치 권한을 한 번 더 묻습니다.</Fine>
      </Sheet>
    );
  }
  return (
    <Sheet visible={visible} title="어디서 일하세요?" onClose={onClose}>
      {gpsAvailable ? (
        <Btn size="md" kind={gpsOn ? 'yolk' : 'line'} title={gpsOn ? '📍 내 위치 근처 (켜짐)' : '📍 내 위치 근처로 찾기'}
          onPress={() => (gpsOn ? onClose() : setAsk(true))} />
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {LOCS.map((l) => <Chip key={l} label={l} on={!gpsOn && l === loc} onPress={() => onPick(l)} style={{ minHeight: 42 }} />)}
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Input style={{ flex: 1 }} value={v} onChangeText={setV} maxLength={20} placeholder="다른 역·동네 직접 입력 (예: 문정역)" accessibilityLabel="다른 역이나 동네 직접 입력"
          onSubmitEditing={() => { if (v.trim()) { onPick(v.trim()); setV(''); } }} returnKeyType="done" />
        <Btn size="md" kind="yolk" title="적용" onPress={() => { if (v.trim()) { onPick(v.trim()); setV(''); } }} />
      </View>
      <Fine>{gpsAvailable ? '역을 고르면 그 역 근처로 찾아요. 내 위치는 켰을 때만, 찾을 때만 씁니다.' : '지도 검색어에 쓰입니다. 위치 권한은 쓰지 않아요.'}</Fine>
    </Sheet>
  );
}

/* ---------- 트렌드 통계 참여 (처음 한 번 묻고, 설정에서 바꾼다) ---------- */
export function TrendSheet({ visible, onAnswer }) {
  const t = useTheme();
  return (
    <Sheet visible={visible} title="점심 트렌드 만들기에 참여할래요?" onClose={() => onAnswer(false)}>
      <Text style={{ fontSize: 13, lineHeight: 20, color: t.ink }}>{TREND_SUMMARY}</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Btn size="md" style={{ flex: 1 }} title="참여 안 함" onPress={() => onAnswer(false)} />
        <Btn size="md" kind="yolk" style={{ flex: 1 }} title="익명으로 참여" onPress={() => onAnswer(true)} />
      </View>
      <Fine>설정에서 언제든 바꿀 수 있어요.</Fine>
    </Sheet>
  );
}

/* ---------- 단톡방에 쏘기 ---------- */
export function ShareSheet({ visible, r, text, onClose, toast }) {
  const card = useRef(null);
  const [busy, setBusy] = useState(false);
  const canImage = Platform.OS !== 'web';
  if (!r) return null;
  const shareImage = async () => {
    setBusy(true);
    try {
      const uri = await captureRef(card, { format: 'png', quality: 1, result: 'tmpfile' });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: '처방전 보내기' });
      } else toast('이 기기에서는 이미지 공유를 열 수 없어요.');
    } catch (e) {
      toast('이미지를 만들지 못했어요. 글로 보내기를 써주세요.');
    } finally { setBusy(false); }
  };
  return (
    <Sheet visible={visible} title="단톡방에 이렇게 갑니다" onClose={onClose}>
      <Slip ref={card} card f={r.f} menu={r.menu} reason={r.reason} reasonLabel={r.label} nodded={r.nodded} />
      {canImage ? <Btn kind="yolk" title={busy ? '이미지 만드는 중…' : '처방전 이미지로 보내기'} disabled={busy} onPress={shareImage} /> : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Btn size="md" style={{ flex: 1 }} title="글로 보내기" onPress={() => shareText(text)} />
        <Btn size="md" style={{ flex: 1 }} title="문구 복사" onPress={async () => { if (!(await copyText(text))) { toast('복사하지 못했어요.'); return; } toast('복사했습니다. 단톡방에 붙여넣으세요.'); }} />
      </View>
      <Fine>보내기를 누르면 휴대폰 공유 창이 열립니다. 카카오톡·슬랙을 고르면 됩니다.</Fine>
    </Sheet>
  );
}

/* ---------- 팀 투표 ---------- */
export function TeamSheet({ visible, onClose, available, team, name, props, myPicks, inviteCode, onSetName, onCreate, onJoin, onLeave, onVote, onUnpost, onAlt, onInvite }) {
  const t = useTheme();
  const [nick, setNick] = useState(name || '');
  const [code, setCode] = useState('');
  const [confirmLeave, setConfirmLeave] = useState(false);
  useEffect(() => { if (visible) { setNick(name || ''); setConfirmLeave(false); if (inviteCode) setCode(inviteCode); } }, [visible, inviteCode]);

  // 팀 기능이 꺼진 빌드에서는 시트 자체가 없다("곧 열립니다" 표시 = 심사 2.1 지적 대상).
  // ⚠️ 훅(useState 등) 뒤에서 돌려보낸다. available 은 빌드마다 고정이라 훅 순서가 바뀌지 않는다.
  if (!available) return null;

  let body;
  if (!team.code) {
    body = (
      <>
        <Fine style={{ fontSize: 13 }}>팀을 만들면 6자리 코드가 생깁니다. 코드를 받은 팀원끼리 오늘 점심 안건을 올리고 끄덕/반박으로 정합니다.</Fine>
        <Mono>내 닉네임 (팀원에게 보임)</Mono>
        <Input value={nick} onChangeText={setNick} maxLength={20} placeholder="예: 3년차 김대리" accessibilityLabel="닉네임" />
        <Btn kind="yolk" title="새 팀 만들기" disabled={team.busy} onPress={() => { if (!nick.trim()) return onSetName(''); onSetName(nick.trim()); onCreate(); }} />
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Input style={{ flex: 1, letterSpacing: 4, fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }) }} value={code} onChangeText={(s) => setCode(s.toUpperCase())} maxLength={6} autoCapitalize="characters" placeholder="코드 6자리" accessibilityLabel="팀 코드" />
          <Btn size="md" title="코드로 참가" disabled={team.busy} onPress={() => { if (!nick.trim()) return onSetName(''); onSetName(nick.trim()); onJoin(code); }} />
        </View>
      </>
    );
  } else {
    body = (
      <>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Mono>우리 팀 코드</Mono>
            <Text selectable style={{ fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }), fontSize: 24, letterSpacing: 4, color: t.ink, fontWeight: '700' }}>{team.code}</Text>
          </View>
          <Btn size="md" title="초대 보내기" onPress={onInvite} />
        </View>
        <Fine>
          {team.status === 'error' ? '팀 데이터에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.'
            : team.status === 'loading' ? '안건을 불러오는 중입니다.'
            : '끄덕이 많은 안건이 오늘 점심입니다. 반박한 사람은 대안을 굴려와야 합니다.'}
        </Fine>
        {team.status === 'on' && !props.length ? <Fine>오늘 올라온 안건이 없어요. 처방을 받고 끄덕한 뒤 "팀 투표에 올리기"를 누르면 첫 안건이 됩니다.</Fine> : null}
        {props.map((p, i) => {
          const m = MENU[p.prop.menu];
          const lead = i === 0 && p.nod > 0 && p.nod > p.nope;
          const mine = p.id === team.uid;
          const cur = myPicks[p.id];
          return (
            <View key={p.id} style={{ backgroundColor: t.paper, borderWidth: lead ? 2 : 1, borderColor: lead ? t.yolk : t.line, borderRadius: 14, padding: 12, gap: 6 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Fine>{mine ? '내 안건' : (p.name || '익명의 직장인')}</Fine>
                <Mono style={{ color: t.ink }}>{`끄덕 ${p.nod} · 반박 ${p.nope}`}</Mono>
              </View>
              <Text style={{ fontWeight: '700', color: t.ink }}>{`${m.emoji} ${m.title}${lead ? '  · 현재 1위' : ''}`}</Text>
              <Display style={{ fontSize: 17, lineHeight: 24 }}>{propReason(p.prop)}</Display>
              <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                {mine ? <Chip label="내 안건 내리기" onPress={onUnpost} /> : (
                  <>
                    <Chip label="끄덕끄덕" on={cur === 'nod'} onPress={() => onVote(p.id, 'nod')} />
                    <Chip label="반박" on={cur === 'nope'} onPress={() => onVote(p.id, 'nope')} />
                    {cur === 'nope' ? <Chip label="대안 굴리기" onPress={onAlt} /> : null}
                  </>
                )}
              </View>
            </View>
          );
        })}
        {confirmLeave ? (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn size="md" style={{ flex: 1 }} title="취소" onPress={() => setConfirmLeave(false)} />
            <Btn size="md" style={{ flex: 1 }} title="팀 나가기 (내 표·제보 삭제)" onPress={onLeave} />
          </View>
        ) : <Btn size="sm" title="팀 나가기" onPress={() => setConfirmLeave(true)} />}
      </>
    );
  }
  return <Sheet visible={visible} title="팀 투표" onClose={onClose}>{body}</Sheet>;
}

/* ---------- 주간 리포트 ---------- */
export function WeekSheet({ visible, report, onClose, toast }) {
  return (
    <Sheet visible={visible} title="주간 리포트" onClose={onClose}>
      <Mono>{report.range}</Mono>
      <Display style={{ fontSize: 21, lineHeight: 28 }}>{report.verdict}</Display>
      <View>{report.lines.map(([k, v]) => <Row key={k} label={k} value={v} />)}</View>
      {report.lines.length ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Btn size="md" style={{ flex: 1 }} kind="yolk" title="리포트 보내기" onPress={() => shareText(report.text)} />
          <Btn size="md" style={{ flex: 1 }} title="복사" onPress={async () => { if (!(await copyText(report.text))) { toast('복사하지 못했어요.'); return; } toast('리포트를 복사했습니다.'); }} />
        </View>
      ) : null}
      <Fine>끄덕한 처방만 셉니다. 이 휴대폰에만 저장되고 팀에 공유되지 않습니다.</Fine>
    </Sheet>
  );
}

/* ---------- 이유 성적표 ---------- */
export function ScoreSheet({ visible, rows, team, available, onClose }) {
  if (!available) return null; // 팀 기능이 꺼진 빌드에서는 그리지 않는다.
  return (
    <Sheet visible={visible} title="이유 성적표" onClose={onClose}>
      <Fine style={{ fontSize: 13 }}>기본 이유마다 팀원들의 끄덕과 억지 판정을 모읍니다. 억지가 더 많은 이유는 교체 후보입니다.</Fine>
      {!team.code ? <Fine>팀에 들어가면 팀원들의 판정이 여기에 쌓입니다.</Fine>
        : !rows.length ? <Fine>아직 모인 판정이 없어요. 처방전에서 끄덕이나 억지를 누르면 쌓입니다.</Fine>
        : <View>{rows.map((r) => <Row key={r.key} label={`${r.menu.emoji} ${r.text}`} value={`끄덕 ${r.nod} · 억지 ${r.nope}`} flag={r.nope > r.nod ? '교체 후보' : null} />)}</View>}
    </Sheet>
  );
}

/* ---------- 설정 ---------- */
export function SettingsSheet({ visible, prefs, teamOn, gpsAvailable, trendsAvailable, onClose, onPayday, onHaptics, onName, onGpsOff, onTrend, onDeleteAll }) {
  const t = useTheme();
  const [confirm, setConfirm] = useState(false);
  const [showPolicy, setShowPolicy] = useState(false);
  const [showTerms, setShowTerms] = useState(false);
  const [nick, setNick] = useState(prefs.name || '');
  useEffect(() => { if (visible) { setConfirm(false); setShowPolicy(false); setShowTerms(false); setNick(prefs.name || ''); } }, [visible]);
  const version = (Constants.expoConfig && Constants.expoConfig.version) || '';
  return (
    <Sheet visible={visible} title="설정" onClose={onClose}>
      {teamOn ? (
        <>
          <Mono>닉네임 (팀원에게 보임)</Mono>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Input style={{ flex: 1 }} value={nick} onChangeText={setNick} maxLength={20} placeholder="예: 3년차 김대리" accessibilityLabel="닉네임" />
            <Btn size="md" title="저장" onPress={() => onName(nick.trim())} />
          </View>
        </>
      ) : null}
      <Mono>월급날 (그날은 든든한 메뉴에 가산점)</Mono>
      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
        {PAYDAY_OPTIONS.map((d) => <Chip key={d} label={d ? `${d}일` : '안 씀'} on={prefs.payday === d} onPress={() => onPayday(d)} />)}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 }}>
        <Text style={{ color: t.ink, fontSize: 14 }}>진동</Text>
        <Switch value={!!prefs.haptics} onValueChange={onHaptics} trackColor={{ true: t.yolk, false: t.line }} thumbColor={t.paper} />
      </View>
      {gpsAvailable ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 }}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={{ color: t.ink, fontSize: 14 }}>내 위치로 근처 찾기</Text>
            <Fine>{prefs.locMode === 'gps' ? '켜짐 · 끄면 위치 동의도 철회됩니다' : '켜려면 상단의 근무지를 눌러 주세요'}</Fine>
          </View>
          <Switch value={prefs.locMode === 'gps'} disabled={prefs.locMode !== 'gps'} onValueChange={(on) => { if (!on) onGpsOff(); }}
            trackColor={{ true: t.yolk, false: t.line }} thumbColor={t.paper} accessibilityLabel="내 위치로 근처 찾기" />
        </View>
      ) : null}
      {trendsAvailable ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 }}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={{ color: t.ink, fontSize: 14 }}>점심 트렌드 통계 참여 (익명)</Text>
            <Fine>요일·날씨·지역별 점심 통계에 익명 기록을 보냅니다</Fine>
          </View>
          <Switch value={prefs.trend === true} onValueChange={onTrend}
            trackColor={{ true: t.yolk, false: t.line }} thumbColor={t.paper} accessibilityLabel="점심 트렌드 통계 참여" />
        </View>
      ) : null}
      <View style={{ height: 1, backgroundColor: t.line }} />
      {/* 앱 안 글을 먼저 보여 준다 — 인터넷이 없거나 웹 주소가 죽어도 방침은 늘 읽힌다(심사관이 자주 확인). */}
      <Btn size="md" title={showPolicy ? '개인정보 처리방침 접기' : '개인정보 처리방침'} onPress={() => setShowPolicy(!showPolicy)} />
      {showPolicy ? <Text style={{ fontSize: 12, lineHeight: 19, color: t.ink2 }}>{PRIVACY_TEXT}</Text> : null}
      {showPolicy && PRIVACY_URL && canOpen('legal') ? <Btn size="sm" title="웹에서 보기" onPress={() => openLink(PRIVACY_URL)} /> : null}
      {gpsAvailable ? <Btn size="md" title={showTerms ? '위치기반서비스 이용약관 접기' : '위치기반서비스 이용약관'} onPress={() => setShowTerms(!showTerms)} /> : null}
      {showTerms ? <Text style={{ fontSize: 12, lineHeight: 19, color: t.ink2 }}>{LOCATION_TERMS}</Text> : null}
      {showTerms && LOCATION_TERMS_URL && canOpen('legal') ? <Btn size="sm" title="웹에서 보기" onPress={() => openLink(LOCATION_TERMS_URL)} /> : null}
      {confirm ? (
        <View style={{ gap: 8 }}>
          <Fine>{teamOn ? '이 휴대폰의 기록과 팀에 올린 내 표·제보·익명 계정을 모두 지웁니다. 되돌릴 수 없어요.' : '이 휴대폰에 저장된 처방 기록과 설정, 서버의 익명 계정을 지웁니다. 이미 보낸 트렌드 기록은 누구 것인지 알 수 없어 남습니다. 되돌릴 수 없어요.'}</Fine>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn size="md" style={{ flex: 1 }} title="취소" onPress={() => setConfirm(false)} />
            <Btn size="md" style={{ flex: 1 }} title="모두 지우기" onPress={onDeleteAll} />
          </View>
        </View>
      ) : <Btn size="md" title="내 데이터 지우기" onPress={() => setConfirm(true)} />}
      <Fine style={{ textAlign: 'center' }}>{`점메추리알 ${version}`}</Fine>
    </Sheet>
  );
}

/* ---------- 어제 처방 먹었어요? (다음에 앱을 열 때 한 번) ---------- */
export function AteSheet({ visible, entry, onAnswer, onClose }) {
  const t = useTheme();
  const [step, setStep] = useState('ask'); // ask → (pick) → like
  const [eat, setEat] = useState(null);
  useEffect(() => { if (visible) { setStep('ask'); setEat(null); } }, [visible, entry && entry.d]);
  if (!entry || !MENU[entry.id]) return null;
  const m = MENU[entry.id];
  const [, mo, da] = entry.d.split('-').map(Number);
  const done = (ate, like, e) => onAnswer({ d: entry.d, ate, eat: e || null, like: !!like });
  const eaten = step === 'like' ? (eat ? MENU[eat] : m) : null;
  return (
    <Sheet visible={visible} title={`${mo}.${da} 처방, 드셨어요?`} onClose={onClose}>
      {step === 'ask' ? (
        <>
          <Display style={{ fontSize: 21, lineHeight: 28 }}>{`${m.emoji} ${m.title}`}</Display>
          <Btn kind="yolk" title="네, 먹었어요" onPress={() => setStep('like')} />
          <Btn title="다른 거 먹었어요" onPress={() => setStep('pick')} />
          <Btn size="md" title="기억 안 나요 · 건너뛰기" onPress={() => done('skip')} />
        </>
      ) : step === 'pick' ? (
        <>
          <Fine>무엇을 드셨나요?</Fine>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {MENUS.filter((x) => x.id !== m.id).map((x) => (
              <Chip key={x.id} label={`${x.emoji} ${x.title.split(' & ')[0]}`} onPress={() => { setEat(x.id); setStep('like'); }} />
            ))}
            <Chip label="목록에 없음" onPress={() => done('other', false, 'etc')} />
          </View>
        </>
      ) : (
        <>
          <Display style={{ fontSize: 21, lineHeight: 28 }}>{`${eaten.emoji} ${eaten.title}, 좋았어요?`}</Display>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn style={{ flex: 1 }} kind="yolk" title="좋았어요 👍" onPress={() => done(eat ? 'other' : 'yes', true, eat)} />
            <Btn style={{ flex: 1 }} title="그냥 그랬어요" onPress={() => done(eat ? 'other' : 'yes', false, eat)} />
          </View>
          <Fine style={{ color: t.ink2 }}>좋았던 메뉴는 [내 점심 기록]에서 한 번에 다시 처방받을 수 있어요.</Fine>
        </>
      )}
    </Sheet>
  );
}

/* ---------- 내 점심 기록 ---------- */
const ATE_LABEL = { yes: '먹음', other: '다른 거 먹음', skip: '모름' };
export function HistorySheet({ visible, diary, liked, onAgain, onLike, onShop, onClose }) {
  const t = useTheme();
  const L = (Array.isArray(diary) ? diary : []).filter((e) => e && MENU[e.id]).slice().reverse();
  return (
    <Sheet visible={visible} title="내 점심 기록" onClose={onClose}>
      {liked.length ? (
        <View style={{ gap: 6 }}>
          <Mono>좋았던 메뉴 · 눌러서 다시 처방</Mono>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {liked.slice(0, 8).map((id) => <Chip key={id} label={`${MENU[id].emoji} ${MENU[id].title.split(' & ')[0]} 다시`} onPress={() => onAgain(id)} />)}
          </View>
        </View>
      ) : <Fine>먹은 메뉴에 "좋았어요"를 남기면 여기서 한 번에 다시 처방받을 수 있어요.</Fine>}
      {L.length ? (
        <View style={{ gap: 6 }}>
          {L.slice(0, 30).map((e) => {
            const ateId = e.ate === 'yes' ? e.id : e.ate === 'other' && MENU[e.eat] ? e.eat : null;
            const [, mo, da] = e.d.split('-').map(Number);
            const main = ateId ? MENU[ateId] : MENU[e.id];
            return (
              <View key={e.d} style={{ borderWidth: 1, borderColor: t.line, backgroundColor: t.paper, borderRadius: 12, padding: 10, gap: 6 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Mono style={{ width: 38 }}>{`${mo}.${da}`}</Mono>
                  <Text style={{ flex: 1, fontWeight: '700', fontSize: 14, color: t.ink }} numberOfLines={1}>{`${main.emoji} ${main.title.split(' & ')[0]}`}</Text>
                  <Fine>{e.ate ? ATE_LABEL[e.ate] : '확인 전'}</Fine>
                </View>
                {e.ate === 'other' ? <Fine>{`처방은 ${MENU[e.id].title.split(' & ')[0]}${MENU[e.eat] ? '' : ' · 목록에 없는 메뉴를 드심'}`}</Fine> : null}
                {e.shop && e.shop.name ? <Fine>{`가게: ${e.shop.name}`}</Fine> : null}
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {ateId ? <Chip label={e.like ? '👍 좋았어요' : '좋았어요?'} on={!!e.like} onPress={() => onLike(e.d, !e.like)} /> : null}
                  <Chip label="다시 처방" onPress={() => onAgain(ateId || e.id)} />
                  {e.shop && e.shop.url && onShop ? <Chip label="그 가게 보기" onPress={() => onShop(e.shop.url)} /> : null}
                </View>
              </View>
            );
          })}
        </View>
      ) : <Fine>끄덕한 처방이 여기에 쌓여요.</Fine>}
      <Fine>이 휴대폰에만 저장됩니다. 설정의 [내 데이터 지우기]로 지울 수 있어요.</Fine>
    </Sheet>
  );
}
