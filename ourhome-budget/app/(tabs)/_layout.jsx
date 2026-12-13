/* 하단 탭 — 홈 · 내역 · 통계 · 예산 · 더보기 (Court 처럼 다섯 칸이 한계) */
import React from 'react';
import { Tabs } from 'expo-router';
import { Icon } from '../../src/components/Icon';
import { C } from '../../src/lib/theme';

const icon = (name) => ({ focused, color }) => <Icon name={focused ? `${name}Active` : name} size={22} color={color} />;

export default function TabsLayout() {
  return (
    <Tabs
      backBehavior="history"
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: C.green,
        tabBarInactiveTintColor: C.faint,
        tabBarStyle: { backgroundColor: C.surface, borderTopColor: C.border },
        tabBarLabelStyle: { fontSize: 10.5, fontWeight: '600' },
      }}>
      <Tabs.Screen name="index" options={{ title: '홈', tabBarIcon: icon('home') }} />
      <Tabs.Screen name="list" options={{ title: '내역', tabBarIcon: icon('list') }} />
      <Tabs.Screen name="stats" options={{ title: '통계', tabBarIcon: icon('stats') }} />
      <Tabs.Screen name="budget" options={{ title: '예산', tabBarIcon: icon('budget') }} />
      <Tabs.Screen name="more" options={{ title: '더보기', tabBarIcon: icon('more') }} />
    </Tabs>
  );
}
