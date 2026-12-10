import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Display, Fine, Mono, buzz, useTheme } from '../ui.js';
import { QUESTIONS } from '../data.js';

export default function Survey({ step, onPick }) {
  const t = useTheme();
  const q = QUESTIONS[step];
  return (
    <ScrollView contentContainerStyle={{ flexGrow: 1, padding: 16, gap: 18 }}>
      <View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
          <Mono style={{ color: t.ink }}>{`질문 ${step + 1} / 3`}</Mono>
          <Mono>{q.label}</Mono>
        </View>
        <View style={{ height: 8, borderRadius: 4, backgroundColor: t.line, overflow: 'hidden' }}>
          <View style={{ height: 8, width: `${((step + 1) / 3) * 100}%`, backgroundColor: t.yolk, borderRadius: 4 }} />
        </View>
      </View>
      <View style={{ flex: 1, justifyContent: 'center', gap: 16 }}>
        <View>
          <Display style={{ fontSize: 24, lineHeight: 31 }}>{q.title}</Display>
          <Fine style={{ marginTop: 4, fontSize: 13 }}>{q.desc}</Fine>
        </View>
        <View style={{ gap: 10 }}>
          {q.opts.map(([val, icon, text, sub]) => (
            <Pressable key={val} accessibilityRole="button" accessibilityLabel={`${text}, ${sub}`}
              onPress={() => { buzz('select'); onPick(q.key, val); }}
              style={({ pressed }) => ({
                flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, borderWidth: 1,
                borderColor: pressed ? t.yolk : t.line, backgroundColor: t.paper, transform: [{ scale: pressed ? 0.97 : 1 }],
              })}>
              <Text style={{ fontSize: 26 }}>{icon}</Text>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700', fontSize: 15, color: t.ink }}>{text}</Text>
                <Text style={{ fontSize: 12, color: t.ink2, marginTop: 1 }}>{sub}</Text>
              </View>
            </Pressable>
          ))}
        </View>
      </View>
      <Fine style={{ textAlign: 'center' }}>고르면 바로 다음으로 넘어갑니다.</Fine>
    </ScrollView>
  );
}
