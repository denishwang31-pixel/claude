/* 하단 탭 네비게이션 + 푸시 토큰 등록(PHASE 3)
   탭: 홈 · 일정 · 대진 · 레벨업 · 더보기 (랭킹은 더보기 안으로)

   ⚠️ 다섯 개가 한계다. 여섯 개(용품·원포인트가 따로)였을 때 휴대폰에서
      글자가 좁아졌다. 용품·원포인트·코치는 「레벨업」 한 칸 안에서
      나뉜다(app/(tabs)/levelup.jsx). 탭을 더 늘리고 싶어지면, 늘리기 전에
      기존 칸 안에 넣을 수 있는지부터 본다.
   탭 아이콘은 이모지가 아니라 Ionicons 벡터 — 선택 시 채워진 형태로 바뀐다. */
import React, { useEffect } from 'react';
import { Linking } from 'react-native';
import { Tabs, useRouter } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { useApp } from '../_layout';
import { registerPushToken } from '../../src/lib/notifications';
import { PayFollowUp } from '../../src/components/PayFollowUp';
import { Icon } from '../../src/components/Icon';
import { C } from '../../src/lib/theme';

const icon = (name) => ({ focused, color }) => (
  <Icon name={focused ? `${name}Active` : name} size={22} color={color} />
);

export default function TabsLayout() {
  const { clubId, me } = useApp() || {};

  // 로그인+클럽 확정 후 1회 푸시 토큰 등록
  useEffect(() => {
    if (clubId && me) registerPushToken(clubId, me);
  }, [clubId, me]);

  /* 알림을 누르면 그 일이 있는 곳으로(2026-12-24)
     · 코트 예약 오픈 — 예약 페이지 주소가 있으면 그 페이지(예약은 대신 하지 않는다)
     · 모임·대기 승격 — 일정 화면 */
  const router = useRouter();
  useEffect(() => {
    let sub;
    try {
      sub = Notifications.addNotificationResponseReceivedListener((res) => {
        const data = res?.notification?.request?.content?.data || {};
        if (data.type === 'bookingOpen' && /^https?:\/\//i.test(String(data.url || ''))) {
          Linking.openURL(String(data.url)).catch(() => {});
          return;
        }
        if (data.meetingId && ['meeting', 'waitPromoted', 'rsvpAsk', 'canceled'].includes(data.type)) {
          router.push({ pathname: '/(tabs)/schedule', params: { meetingId: String(data.meetingId) } });
        }
      });
    } catch (e) { sub = null; }
    return () => { try { sub?.remove?.(); } catch (e) { /* 무시 */ } };
  }, [router]);

  return (
    <>
    {/* 송금 뒤 납부 신고 — 「송금하셨나요?」 팝업 · 공유로 바로 신고(src/components/PayFollowUp.jsx) */}
    <PayFollowUp clubId={clubId} me={me} />
    <Tabs
      /* 안드로이드 뒤로가기: 마지막에 있던 탭으로 되돌아간다. */
      backBehavior="history"
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: C.green,
        tabBarInactiveTintColor: C.faint,
        tabBarStyle: { backgroundColor: C.surface, borderTopColor: C.border },
        tabBarLabelStyle: { fontSize: 10.5, fontWeight: '600' },
      }}>
      <Tabs.Screen name="index" options={{ title: '홈', tabBarIcon: icon('home') }} />
      <Tabs.Screen name="schedule" options={{ title: '일정', tabBarIcon: icon('schedule') }} />
      <Tabs.Screen name="match" options={{ title: '대진', tabBarIcon: icon('match') }} />
      <Tabs.Screen name="levelup" options={{ title: '레벨업', tabBarIcon: icon('levelup') }} />
      <Tabs.Screen name="more" options={{ title: '더보기', tabBarIcon: icon('more') }} />
      {/* 랭킹은 더보기 메뉴에서 진입 (하단 탭 과밀 방지) */}
      <Tabs.Screen name="rank" options={{ href: null }} />
    </Tabs>
    </>
  );
}
