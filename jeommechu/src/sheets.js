/* 아래에서 올라오는 시트들 */
import React, { useEffect, useRef, useState } from 'react';
import { Linking, Platform, Pressable, Share, Switch, Text, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';
import Constants from 'expo-constants';
import Slip from './components/Slip.js';
import { Btn, Chip, Display, Fine, Mono, Row, Sheet, useTheme } from './ui.js';
import { LOCS, MENU, PAYDAY_OPTIONS } from './data.js';
import { propReason } from './engine.js';
import { PRIVACY_TEXT, PRIVACY_URL } from './legal.js';

function Input(props) {
  const t = useTheme();
  return <TextInput placeholderTextColor={t.ink2} {...props}
    style={[{ minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: t.line, backgroundColor: t.paper, color: t.ink, paddingHorizontal: 12, fontSize: 15 }, props.style]} />;
}

/* ---------- 근무지 ---------- */
export function LocationSheet({ visible, loc, onPick, onClose }) {
  const [v, setV] = useState('');
  return (
    <Sheet visible={visible} title="어디서 일하세요?" onClose={onClose}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {LOCS.map((l) => <Chip key={l} label={l} on={l === loc} onPress={() => onPick(l)} style={{ minHeight: 42 }} />)}
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Input style={{ flex: 1 }} value={v} onChangeText={setV} maxLength={20} placeholder="다른 역·동네 직접 입력 (예: 문정역)" accessibilityLabel="다른 역이나 동네 직접 입력"
          onSubmitEditing={() => { if (v.trim()) { onPick(v.trim()); setV(''); } }} returnKeyType="done" />
        <Btn size="md" kind="yolk" title="적용" onPress={() => { if (v.trim()) { onPick(v.trim()); setV(''); } }} />
      </View>
      <Fine>지도 검색어에 쓰입니다. 위치 권한은 쓰지 않아요.</Fine>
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
        <Btn size="md" style={{ flex: 1 }} title="글로 보내기" onPress={() => Share.share({ message: text }).catch(() => {})} />
        <Btn size="md" style={{ flex: 1 }} title="문구 복사" onPress={async () => { await Clipboard.setStringAsync(text); toast('복사했습니다. 단톡방에 붙여넣으세요.'); }} />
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
          <Btn size="md" style={{ flex: 1 }} kind="yolk" title="리포트 보내기" onPress={() => Share.share({ message: report.text }).catch(() => {})} />
          <Btn size="md" style={{ flex: 1 }} title="복사" onPress={async () => { await Clipboard.setStringAsync(report.text); toast('리포트를 복사했습니다.'); }} />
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
export function SettingsSheet({ visible, prefs, teamOn, onClose, onPayday, onHaptics, onName, onDeleteAll }) {
  const t = useTheme();
  const [confirm, setConfirm] = useState(false);
  const [showPolicy, setShowPolicy] = useState(false);
  const [nick, setNick] = useState(prefs.name || '');
  useEffect(() => { if (visible) { setConfirm(false); setShowPolicy(false); setNick(prefs.name || ''); } }, [visible]);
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
      <View style={{ height: 1, backgroundColor: t.line }} />
      {/* 앱 안 글을 먼저 보여 준다 — 인터넷이 없거나 웹 주소가 죽어도 방침은 늘 읽힌다(심사관이 자주 확인). */}
      <Btn size="md" title={showPolicy ? '개인정보 처리방침 접기' : '개인정보 처리방침'} onPress={() => setShowPolicy(!showPolicy)} />
      {showPolicy ? <Text style={{ fontSize: 12, lineHeight: 19, color: t.ink2 }}>{PRIVACY_TEXT}</Text> : null}
      {showPolicy && PRIVACY_URL ? <Btn size="sm" title="웹에서 보기" onPress={() => Linking.openURL(PRIVACY_URL).catch(() => {})} /> : null}
      {confirm ? (
        <View style={{ gap: 8 }}>
          <Fine>{teamOn ? '이 휴대폰의 기록과 팀에 올린 내 표·제보·익명 계정을 모두 지웁니다. 되돌릴 수 없어요.' : '이 휴대폰에 저장된 처방 기록과 설정을 모두 지웁니다. 되돌릴 수 없어요.'}</Fine>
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
