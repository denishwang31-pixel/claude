/* 엑셀로 내려받기 — 이 가계부의 전체 거래를 .xlsx 로 만들어 공유(메일·드라이브·카톡). 다시 올리면 그대로 읽힌다 */
import React, { useState } from 'react';
import { View, Text, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { useApp, useBudget } from '../src/context/AppCtx';
import { ScreenHeader } from '../src/components/ScreenHeader';
import { Card, Btn } from '../src/components/ui';
import { allTransactions } from '../src/lib/store';
import { buildExportXlsx } from '../src/lib/excel';
import { bytesToBase64 } from '../src/lib/xlsxLite';
import { effectiveCategory } from '../src/lib/categories';
import { today } from '../src/lib/dates';
import { C, S, F } from '../src/lib/theme';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export default function Export() {
  const router = useRouter();
  const { householdId } = useApp();
  const { rules, nameOf } = useBudget();
  const [busy, setBusy] = useState(false);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)'));

  const run = async () => {
    setBusy(true);
    try {
      const txs = await allTransactions(householdId);
      if (!txs.length) { Alert.alert('내보낼 거래가 없습니다'); return; }
      const bytes = buildExportXlsx(txs, (t) => effectiveCategory(t, rules), (uid) => nameOf(uid));
      const FS = await import('expo-file-system/legacy');
      const Sharing = await import('expo-sharing');
      const uri = `${FS.cacheDirectory}우리집가계부_${today()}.xlsx`;
      await FS.writeAsStringAsync(uri, bytesToBase64(bytes), { encoding: FS.EncodingType.Base64 });
      await Sharing.shareAsync(uri, { mimeType: XLSX_MIME, dialogTitle: '가계부 엑셀 보내기', UTI: 'org.openxmlformats.spreadsheetml.sheet' });
    } catch (e) {
      Alert.alert('만들지 못했습니다', '잠시 후 다시 시도해 주세요.');
    } finally { setBusy(false); }
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScreenHeader title="엑셀로 내려받기" onBack={close} />
      <View style={{ padding: S.lg, gap: S.md }}>
        <Card>
          <Text style={F.bodyBold}>전체 거래를 엑셀 파일 하나로</Text>
          <Text style={{ color: C.sub, marginTop: 6, lineHeight: 21 }}>날짜·내용·금액·카테고리·결제수단·메모·누가·집계 제외까지 들어갑니다. 이 파일을 다시 올리면 카테고리 그대로 돌아옵니다.</Text>
        </Card>
        <Btn full cta disabled={busy} onPress={run}>{busy ? '만드는 중…' : '엑셀 만들어 보내기'}</Btn>
      </View>
    </View>
  );
}
