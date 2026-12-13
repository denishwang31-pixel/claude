/* 여러 화면이 같이 쓰는 작은 조각 — 안내 띠, 약관 보기 창 */
import React from 'react';
import { View, Text, Pressable, ScrollView, Modal } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TERMS, PRIVACY } from '../lib/legalText';
import { C, S, R, F } from '../lib/theme';

export function Banner({ tone = 'info', text }) {
  const bg = tone === 'danger' ? C.dangerBg : C.infoBg;
  const fg = tone === 'danger' ? C.danger : C.info;
  return (
    <View style={{ backgroundColor: bg, borderRadius: R.md, padding: S.md, marginBottom: S.md }}>
      <Text style={{ color: fg, fontSize: 13.5, lineHeight: 20 }}>{text}</Text>
    </View>
  );
}

export function LegalModal({ which, onClose }) {
  const insets = useSafeAreaInsets();
  if (!which) return null;
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: C.surface, paddingTop: insets.top }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', padding: S.lg, borderBottomWidth: 1, borderBottomColor: C.border }}>
          <Text style={[F.h3, { flex: 1 }]}>{which === 'terms' ? '이용약관' : '개인정보처리방침'}</Text>
          <Pressable onPress={onClose} hitSlop={12}><Text style={{ color: C.green, fontWeight: '700', fontSize: 15 }}>닫기</Text></Pressable>
        </View>
        <ScrollView contentContainerStyle={{ padding: S.lg, paddingBottom: insets.bottom + 40 }}>
          <Text selectable style={{ fontSize: 13.5, color: C.text, lineHeight: 22 }}>{which === 'terms' ? TERMS : PRIVACY}</Text>
        </ScrollView>
      </View>
    </Modal>
  );
}

