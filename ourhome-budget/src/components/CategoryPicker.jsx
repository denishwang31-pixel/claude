/* 카테고리 고르기 — 아래에서 올라오는 창 (거래 고치기·분류 규칙) */
import React from 'react';
import { View, Text, ScrollView, Pressable, Modal } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { pickerGroups } from '../lib/categories';
import { C, S, F, R } from '../lib/theme';

export function CategoryPicker({ visible, l1, value, onPick, onClose }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' }} onPress={onClose} />
      <View style={{ maxHeight: '75%', backgroundColor: C.surface, borderTopLeftRadius: R.xl, borderTopRightRadius: R.xl, paddingBottom: insets.bottom + S.md }}>
        <Text style={{ ...F.h3, padding: S.lg }}>카테고리</Text>
        <ScrollView contentContainerStyle={{ paddingHorizontal: S.lg }}>
          {pickerGroups(l1).map((g) => (
            <View key={g.l2} style={{ marginBottom: S.md }}>
              <Text style={{ ...F.label, marginBottom: 6 }}>{g.l2}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {g.items.map((it) => (
                  <Pressable key={it.key} onPress={() => onPick(it.key)}
                    style={{ paddingHorizontal: 14, height: 36, borderRadius: R.pill, justifyContent: 'center', backgroundColor: value === it.key ? C.green : C.fill }}>
                    <Text style={{ fontWeight: '700', color: value === it.key ? '#fff' : C.text }}>{it.label}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ))}
        </ScrollView>
      </View>
    </Modal>
  );
}

