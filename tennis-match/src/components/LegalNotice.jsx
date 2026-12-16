/* ============================================================
   약관·방침 변경 안내 카드 (약관 제3조 · 방침 9항: 시행 7일 전 앱 안 공지)

   글과 기간은 src/lib/legalText.js 의 LEGAL_NOTICE 한 곳에서 정한다.
   홈 맨 위와 [약관·개인정보] 화면 맨 위에 뜬다. [닫기]는 이 기기에서만 기억한다
   (공지 자체는 기간 동안 계속 유효하다 — [약관·개인정보]에서는 닫아도 늘 보인다).
   ============================================================ */
import React, { useEffect, useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { LEGAL_NOTICE, legalNoticeActive } from '../lib/legalText';
import { getJSON, setJSON } from '../lib/deviceStore';
import { C } from '../lib/theme';

const KEY = 'legalNotice.closed';

/**
 * @param onOpen     [자세히] — 약관 화면으로(없으면 버튼 없음)
 * @param closable   [닫기]를 둘지(홈 true · 약관 화면 false)
 */
export function LegalNotice({ onOpen, closable = true, style }) {
  const [closed, setClosed] = useState(closable);   // 읽기 전엔 안 띄운다 — 깜빡임 방지
  useEffect(() => {
    if (!closable) return;
    getJSON(KEY, null).then((id) => setClosed(id === LEGAL_NOTICE.id)).catch(() => setClosed(false));
  }, [closable]);
  if (!legalNoticeActive() || closed) return null;
  return (
    <View style={[{ backgroundColor: C.infoBg, borderRadius: 14, padding: 14, marginBottom: 12 }, style]}>
      <Text maxFontSizeMultiplier={1.3} style={{ fontSize: 15, fontWeight: '800', color: C.info }}>{LEGAL_NOTICE.title}</Text>
      <Text maxFontSizeMultiplier={1.3} style={{ marginTop: 6, fontSize: 13, fontWeight: '500', color: C.text, lineHeight: 20 }}>
        {LEGAL_NOTICE.body}
      </Text>
      {(!!onOpen || closable) && (
        <View style={{ flexDirection: 'row', gap: 16, marginTop: 4 }}>
          {!!onOpen && (
            <Pressable onPress={onOpen} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}>
              <Text style={{ fontSize: 14, fontWeight: '800', color: C.info }}>약관 보기 ›</Text>
            </Pressable>
          )}
          {closable && (
            <Pressable onPress={() => { setClosed(true); setJSON(KEY, LEGAL_NOTICE.id); }} accessibilityRole="button"
              style={{ minHeight: 44, justifyContent: 'center', marginLeft: 'auto' }}>
              <Text style={{ fontSize: 14, fontWeight: '700', color: C.sub }}>닫기</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}

export default LegalNotice;
