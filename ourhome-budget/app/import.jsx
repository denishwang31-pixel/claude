/* 엑셀 올리기 — 카드사·은행·뱅크샐러드 .xlsx (excel.js). 파일은 휴대폰 안에서만 읽는다.
   미리 보기 → [N건 넣기]. 이미 있는 거래(같은 지문)는 건너뛴다(store.importTransactions). */
import React, { useState } from 'react';
import { View, Text, ScrollView, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { useApp, useBudget } from '../src/context/AppCtx';
import { ScreenHeader } from '../src/components/ScreenHeader';
import { Card, Btn } from '../src/components/ui';
import { parseTransactionBytes } from '../src/lib/excel';
import { base64ToBytes, XlsxError } from '../src/lib/xlsxLite';
import { importTransactions } from '../src/lib/store';
import { autoCategory, categoryLabel } from '../src/lib/categories';
import { won, signedWon } from '../src/lib/format';
import { C, S, F } from '../src/lib/theme';

const MAX_BYTES = 15 * 1024 * 1024;

export default function Import() {
  const router = useRouter();
  const { uid, householdId } = useApp();
  const { members } = useBudget();
  const [preview, setPreview] = useState(null);
  const [owner, setOwner] = useState(uid);
  const [busy, setBusy] = useState('');
  const [progress, setProgress] = useState('');
  const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)'));

  const pick = async () => {
    setBusy('pick');
    try {
      const Picker = await import('expo-document-picker');
      const res = await Picker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: false });
      const file = res?.canceled ? null : res?.assets?.[0];
      if (!file?.uri) return;
      if (file.size && file.size > MAX_BYTES) { Alert.alert('파일이 너무 큽니다', '15MB 까지 올릴 수 있습니다.'); return; }
      const FS = await import('expo-file-system/legacy');
      const bytes = base64ToBytes(await FS.readAsStringAsync(file.uri, { encoding: FS.EncodingType.Base64 }));
      const r = parseTransactionBytes(bytes);
      if (!r.rows.length) { Alert.alert('거래를 찾지 못했습니다', '날짜·내용·금액(또는 입금·출금) 열이 있는 엑셀인지 확인해 주세요.'); return; }
      setPreview({ ...r, fileName: file.name || '' });
    } catch (e) {
      Alert.alert('파일을 읽지 못했습니다', e instanceof XlsxError ? e.message : '엑셀(.xlsx) 파일인지 확인해 주세요.');
    } finally { setBusy(''); }
  };

  const run = async () => {
    setBusy('import'); setProgress('');
    try {
      const r = await importTransactions(householdId, uid, preview.rows, {
        owner, source: 'excel', onProgress: (d, t) => setProgress(`${d} / ${t}`),
      });
      Alert.alert('다 넣었습니다', `${r.inserted}건을 넣었고, 이미 있던 ${r.skipped}건은 건너뛰었습니다.`, [{ text: '확인', onPress: close }]);
    } catch (e) {
      Alert.alert('넣지 못했습니다', '인터넷 연결을 확인하고 다시 시도해 주세요. 이미 들어간 거래는 다시 올려도 겹치지 않습니다.');
    } finally { setBusy(''); }
  };

  const sum = preview ? preview.rows.reduce((s, r) => s + (r.amount < 0 ? -r.amount : 0), 0) : 0;
  const range = preview ? [preview.rows.map((r) => r.date).sort()[0], preview.rows.map((r) => r.date).sort().slice(-1)[0]] : [];

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScreenHeader title="엑셀 올리기" onBack={close} />
      <ScrollView contentContainerStyle={{ padding: S.lg, paddingBottom: 60, gap: S.md }}>
        <Card>
          <Text style={F.bodyBold}>이런 파일을 올릴 수 있어요</Text>
          <Text style={{ color: C.sub, marginTop: 6, lineHeight: 21 }}>
            · 카드사·은행 앱/홈페이지에서 내려받은 이용내역·거래내역 엑셀{'\n'}
            · 뱅크샐러드 「가계부 내역」 내보내기{'\n'}
            · 이 앱에서 내려받은 엑셀{'\n'}
            .xls(예전 형식)는 엑셀에서 「Excel 통합 문서(.xlsx)」로 저장해 올려 주세요. 파일은 휴대폰 안에서만 읽습니다.
          </Text>
        </Card>
        {!preview ? (
          <Btn full cta disabled={!!busy} onPress={pick}>{busy === 'pick' ? '읽는 중…' : '엑셀 파일 고르기'}</Btn>
        ) : (
          <>
            <Card>
              <Text style={F.h3}>{preview.fileName || '엑셀 파일'}</Text>
              <Text style={{ color: C.sub, marginTop: 4 }}>{preview.format} 형식 · {preview.rows.length}건 · {range[0]} ~ {range[1]}</Text>
              <Text style={{ color: C.sub, marginTop: 2 }}>지출 합계 {won(sum)}</Text>
              {preview.rows.slice(0, 6).map((r, i) => (
                <View key={i} style={{ flexDirection: 'row', paddingVertical: 6, borderTopWidth: i ? 1 : 0, borderTopColor: C.border, marginTop: i ? 0 : S.md }}>
                  <Text style={{ width: 82, color: C.sub, fontSize: 12.5 }}>{r.date}</Text>
                  <Text style={{ flex: 1, fontSize: 13 }} numberOfLines={1}>{r.content} <Text style={{ color: C.faint }}>{categoryLabel(autoCategory(r))}</Text></Text>
                  <Text style={{ fontSize: 13, fontWeight: '700' }}>{signedWon(r.amount)}</Text>
                </View>
              ))}
            </Card>
            {members.length > 1 && (
              <Card>
                <Text style={F.label}>누구의 내역인가요?</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                  {members.map((m) => <Btn key={m.uid} small tone={owner === m.uid ? 'soft' : 'ghost'} onPress={() => setOwner(m.uid)}>{m.name}</Btn>)}
                </View>
              </Card>
            )}
            <Btn full cta disabled={!!busy} onPress={run}>{busy === 'import' ? `넣는 중… ${progress}` : `${preview.rows.length}건 넣기`}</Btn>
            <Btn full tone="ghost" disabled={!!busy} onPress={() => setPreview(null)}>다른 파일 고르기</Btn>
          </>
        )}
      </ScrollView>
    </View>
  );
}
