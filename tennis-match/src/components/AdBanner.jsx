/* 광고 배너 — 등록된 용품을 순환 노출. 누르면 판매처로 이동.

   옐로우홀처럼 목록 위에 얇게 얹히는 형태(strip)와, 카드형(card) 두 가지를 쓴다.
   이동 링크는 src/lib/ads.js 가 만든다 — 나중에 제휴 코드를 붙일 때
   이 파일은 손대지 않아도 된다. */
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Image, Pressable, AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { adsForSlot, openAd, logImpression, sellerName, AD_SLOTS, ADS_ENABLED, AD_MARK } from '../lib/ads';
import { C, R, SHADOW } from '../lib/theme';

/* 이번 실행에서 이미 집계한 광고 — 노출은 광고마다 실행당 한 번만 센다 */
const seenThisRun = new Set();

export function AdBanner({ ads, slot = AD_SLOTS.HOME, interval = 5000, variant = 'card', style }) {
  /* ADS_ENABLED 가 꺼져 있으면(첫 출시) 아무것도 그리지 않는다 — 노출 집계도 안 한다 */
  const list = ADS_ENABLED ? adsForSlot(ads, slot) : [];
  const [i, setI] = useState(0);
  const [focused, setFocused] = useState(true);
  const [active, setActive] = useState(AppState.currentState === 'active');

  /* ⚠️ 보고 있는 탭에서, 앱이 앞에 있을 때만 돈다.
     하단 탭(홈·일정·대진)은 다른 탭으로 가도 화면이 살아 있어서, 예전에는 세 탭의 배너가
     안 보이는 채로 5초마다 사진을 바꾸고 노출을 DB 에 써 댔다(분당 30건 넘게). 앱을 오래 켜 둘수록
     쌓이는 일이라 '열어 둔 시간이 길면 하얀 화면' 의심 대상이었다(2026-10-04 앱 주인). */
  useFocusEffect(useCallback(() => {
    setFocused(true);
    return () => setFocused(false);
  }, []));
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => setActive(st === 'active'));
    return () => sub?.remove?.();
  }, []);

  useEffect(() => {
    if (list.length < 2 || !focused || !active) return undefined;
    const t = setInterval(() => setI((v) => (v + 1) % list.length), interval);
    return () => clearInterval(t);
  }, [list.length, interval, focused, active]);

  const ad = list.length ? list[i % list.length] : null;

  useEffect(() => {
    if (!ad?.id || !focused || seenThisRun.has(ad.id)) return;
    seenThisRun.add(ad.id);
    logImpression(ad.id);
  }, [ad?.id, focused]);

  if (!ad) return null;
  const press = () => openAd(ad, slot);
  const seller = sellerName(ad.link);

  /* 얇은 띠 — 목록 맨 위에 얹는 형태 */
  if (variant === 'strip') {
    return (
      <Pressable onPress={press}
        style={({ pressed }) => ([{
          flexDirection: 'row', alignItems: 'center',
          backgroundColor: C.infoBg, borderRadius: R.md, overflow: 'hidden',
          opacity: pressed ? 0.85 : 1,
        }, style])}>
        {ad.image ? (
          <Image source={{ uri: ad.image }} style={{ width: 56, height: 56 }} resizeMode="cover" />
        ) : (
          <View style={{ width: 56, height: 56, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 20 }}>🎾</Text>
          </View>
        )}
        <View style={{ flex: 1, paddingHorizontal: 10, paddingVertical: 8 }}>
          <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: '700', color: C.text }}>{ad.title}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
            {!!ad.price && (
              <Text style={{ fontSize: 14, fontWeight: '700', color: C.info }}>
                {Number(ad.price).toLocaleString()}원
              </Text>
            )}
            {!!seller && <Text style={{ fontSize: 10, color: C.sub }}>{seller}</Text>}
          </View>
        </View>
        <View style={{ marginRight: 10, backgroundColor: C.ink, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 }}>
          <Text style={{ fontSize: 12, color: '#FFFFFF', fontWeight: '800' }}>{AD_MARK}</Text>
        </View>
      </Pressable>
    );
  }

  /* 카드형 — 홈 등에서 쓰는 기본 */
  return (
    <Pressable onPress={press}
      style={({ pressed }) => ([{
        borderRadius: R.lg, overflow: 'hidden', backgroundColor: C.surface,
        marginTop: 12, opacity: pressed ? 0.9 : 1,
      }, SHADOW.sm, style])}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {ad.image ? (
          <Image source={{ uri: ad.image }} style={{ width: 88, height: 88 }} resizeMode="cover" />
        ) : (
          <View style={{ width: 88, height: 88, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 26 }}>🎾</Text>
          </View>
        )}
        <View style={{ flex: 1, padding: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ backgroundColor: C.ink, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 }}>
              <Text style={{ fontSize: 12, color: '#FFFFFF', fontWeight: '800' }}>{AD_MARK}</Text>
            </View>
            {!!ad.category && <Text style={{ fontSize: 10, color: C.green2, fontWeight: '700' }}>{ad.category}</Text>}
          </View>
          <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: '800', marginTop: 4, color: C.text }}>{ad.title}</Text>
          {!!ad.desc && <Text numberOfLines={1} style={{ fontSize: 11, color: C.sub, marginTop: 2 }}>{ad.desc}</Text>}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 }}>
            {!!ad.price && (
              <Text style={{ fontSize: 14, fontWeight: '700', color: C.green }}>
                {Number(ad.price).toLocaleString()}원
              </Text>
            )}
            {!!ad.link && (
              <Text style={{ fontSize: 11, color: C.green2, fontWeight: '700' }}>
                {seller ? `${seller}에서 보기 →` : '보러가기 →'}
              </Text>
            )}
          </View>
        </View>
      </View>

      {list.length > 1 && (
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 4, paddingBottom: 8 }}>
          {list.map((_, idx) => (
            <View key={idx} style={{
              width: idx === i % list.length ? 14 : 5, height: 5, borderRadius: 3,
              backgroundColor: idx === i % list.length ? C.green : C.border,
            }} />
          ))}
        </View>
      )}
    </Pressable>
  );
}
