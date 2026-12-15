/* ============================================================
   색·글꼴·공용 부품
   ============================================================ */
import React, { createContext, useContext } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { IS_TOSS } from './target.js';
import { tossHaptic } from './toss';

export const LIGHT = {
  bg: '#F5F0E4', paper: '#FFFDF8', ink: '#2A1D13', ink2: '#766553', line: '#D9CDB6',
  yolk: '#FFC21A', yolkDeep: '#C98F00', yolkSoft: '#FFE9A6', yolkInk: '#2A1D13', red: '#CF3A1E',
  eggHi: '#FFFDF7', eggLo: '#DFC8A2', speck: '#5A3416', shadow: 'rgba(70,40,10,0.18)', scrim: 'rgba(20,12,6,0.55)', dark: false,
};
export const DARK = {
  bg: '#1D1610', paper: '#2A2119', ink: '#F5ECDD', ink2: '#B5A48E', line: '#46382B',
  yolk: '#FFC21A', yolkDeep: '#A87700', yolkSoft: '#5A4410', yolkInk: '#2A1D13', red: '#FF7256',
  eggHi: '#FFF8EA', eggLo: '#D6BB90', speck: '#5A3416', shadow: 'rgba(0,0,0,0.5)', scrim: 'rgba(0,0,0,0.6)', dark: true,
};
/* 처방전 이미지는 어느 테마에서 찍든 같은 종이색이어야 한다(단톡방에서 보는 사람은 내 테마와 무관). */
export const PAPER = LIGHT;

export const FONT = {
  display: 'Jua_400Regular',
  mono: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
};

export const ThemeCtx = createContext(LIGHT);
export const useTheme = () => useContext(ThemeCtx);

let hapticsOn = true;
export function setHaptics(v) { hapticsOn = v; }
export function buzz(kind = 'light') {
  if (!hapticsOn) return;
  if (IS_TOSS) { tossHaptic(kind); return; }
  if (Platform.OS === 'web') return;
  try {
    if (kind === 'success') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    else if (kind === 'heavy') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    else if (kind === 'select') Haptics.selectionAsync();
    else Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  } catch (e) { /* 진동 없는 기기 */ }
}

export function Mono({ style, children, ...p }) {
  const t = useTheme();
  return <Text {...p} style={[{ fontFamily: FONT.mono, fontSize: 11, letterSpacing: 0.6, color: t.ink2 }, style]}>{children}</Text>;
}

export function Display({ style, children, ...p }) {
  const t = useTheme();
  return <Text {...p} style={[{ fontFamily: FONT.display, color: t.ink }, style]}>{children}</Text>;
}

export function Body({ style, children, ...p }) {
  const t = useTheme();
  return <Text {...p} style={[{ fontSize: 14, color: t.ink, lineHeight: 21 }, style]}>{children}</Text>;
}

// kind: yolk(주 버튼) | line(보조) ; size: lg | md | sm
export function Btn({ kind = 'line', size = 'lg', title, sub, onPress, disabled, style, accessibilityLabel }) {
  const t = useTheme();
  const yolk = kind === 'yolk';
  const h = size === 'lg' ? 54 : size === 'md' ? 46 : 38;
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={accessibilityLabel || title}
      disabled={disabled}
      onPress={() => { buzz('select'); onPress && onPress(); }}
      style={({ pressed }) => [{
        minHeight: h, borderRadius: size === 'sm' ? 10 : 16, paddingHorizontal: 14, paddingVertical: 8,
        alignItems: 'center', justifyContent: 'center',
        backgroundColor: yolk ? t.yolk : t.paper,
        borderWidth: yolk ? 0 : 1, borderColor: t.line,
        borderBottomWidth: yolk ? 4 : 1, borderBottomColor: yolk ? t.yolkDeep : t.line,
        opacity: disabled ? 0.45 : 1, transform: [{ scale: pressed ? 0.97 : 1 }],
      }, style]}>
      <Text style={{ fontWeight: '700', fontSize: size === 'sm' ? 12 : size === 'md' ? 13 : 15, color: yolk ? t.yolkInk : t.ink, textAlign: 'center' }}>{title}</Text>
      {sub ? <Text style={{ fontSize: 12, color: yolk ? t.yolkInk : t.ink2, opacity: yolk ? 0.75 : 1, marginTop: 1, textAlign: 'center' }}>{sub}</Text> : null}
    </Pressable>
  );
}

export function Chip({ label, on, onPress, style }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: !!on }}
      onPress={() => { buzz('select'); onPress && onPress(); }}
      style={({ pressed }) => [{
        minHeight: 34, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, justifyContent: 'center',
        borderColor: on ? t.yolk : t.line, backgroundColor: on ? t.yolk : t.paper, transform: [{ scale: pressed ? 0.96 : 1 }],
      }, style]}>
      <Text style={{ fontSize: 12, fontWeight: '600', color: on ? t.yolkInk : t.ink }}>{label}</Text>
    </Pressable>
  );
}

export function Sheet({ visible, title, onClose, children }) {
  const t = useTheme();
  const ins = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: t.scrim, justifyContent: 'flex-end' }}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="닫기" />
        <View style={{ backgroundColor: t.bg, borderTopLeftRadius: 22, borderTopRightRadius: 22, maxHeight: '88%', paddingBottom: ins.bottom + 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingTop: 16, paddingBottom: 8 }}>
            <Display style={{ fontSize: 20 }}>{title}</Display>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="닫기"
              style={{ width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: t.line, backgroundColor: t.paper, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontSize: 16, color: t.ink }}>✕</Text>
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 8, gap: 12 }} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

export function Fine({ children, style }) {
  const t = useTheme();
  return <Text style={[{ fontSize: 12, color: t.ink2, lineHeight: 18 }, style]}>{children}</Text>;
}

export function Row({ label, value, flag }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderStyle: 'dashed', borderColor: t.line }}>
      <Text style={{ flex: 1, fontSize: 13, color: t.ink, lineHeight: 19 }}>
        {label}{flag ? <Text style={{ color: t.red, fontFamily: FONT.mono, fontSize: 10 }}>{`  ${flag}`}</Text> : null}
      </Text>
      <Text style={{ fontFamily: FONT.mono, fontSize: 12, color: t.ink, fontVariant: ['tabular-nums'] }}>{value}</Text>
    </View>
  );
}
