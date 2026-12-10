/* 메추리알 캐릭터. mode: idle(둥실) | roll(또로록) | crack(깨짐) */
import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, Pressable, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, Path, RadialGradient, Rect, Stop, ClipPath, G } from 'react-native-svg';
import { useTheme } from '../ui.js';

const EGG = 'M68 4 C108 4 132 70 132 112 C132 150 104 172 68 172 C32 172 4 150 4 112 C4 70 28 4 68 4 Z';

// 점박이 위치는 매번 같게(씨앗 고정) — 탭할 때마다 무늬가 바뀌면 다른 알처럼 보인다.
// 얼굴 자리(눈썹~입)에는 점을 찍지 않는다 — 점이 눈처럼 보인다.
const onShell = (d) => !(d.x > 34 && d.x < 102 && d.y > 62 && d.y < 124);
function speckles() {
  let s = 7; const r = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  return Array.from({ length: 60 }, () => ({ x: 8 + r() * 120, y: 8 + r() * 160, r: 1.4 + r() * 2.6, o: 0.25 + r() * 0.35 })).filter(onShell);
}

export default function Egg({ mode = 'idle', onPress, size = 1, dizzy = false }) {
  const t = useTheme();
  const v = useRef(new Animated.Value(0)).current;
  const crack = useRef(new Animated.Value(0)).current;
  const dots = useMemo(speckles, []);

  useEffect(() => {
    v.stopAnimation(); v.setValue(0); crack.setValue(0);
    if (mode === 'crack') {
      Animated.timing(crack, { toValue: 1, duration: 280, easing: Easing.in(Easing.quad), useNativeDriver: true }).start();
      return;
    }
    const loop = Animated.loop(Animated.timing(v, {
      toValue: 1, duration: mode === 'roll' ? 850 : 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: true,
    }));
    loop.start();
    return () => loop.stop();
  }, [mode]);

  const roll = mode === 'roll';
  const rotate = v.interpolate({ inputRange: [0, 0.2, 0.4, 0.6, 0.8, 1], outputRange: roll ? ['0deg', '-28deg', '28deg', '-18deg', '15deg', '0deg'] : ['0deg', '-3deg', '0deg', '3deg', '0deg', '0deg'] });
  const translateX = v.interpolate({ inputRange: [0, 0.2, 0.4, 0.6, 0.8, 1], outputRange: roll ? [0, -24, 24, -14, 12, 0] : [0, 0, 0, 0, 0, 0] });
  const translateY = v.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: roll ? [0, 0, 0, 0, 0] : [0, -7, -3, -3, 0] });
  const scale = crack.interpolate({ inputRange: [0, 1], outputRange: [1, 1.25] });
  const opacity = crack.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });

  const W = 136 * size, H = 176 * size;
  const body = (
    <Animated.View style={{ width: W, height: H, transform: [{ translateX }, { translateY }, { rotate }, { scale }], opacity }}>
      <Svg width={W} height={H} viewBox="0 0 136 176">
        <Defs>
          <RadialGradient id="g" cx="35%" cy="28%" r="80%">
            <Stop offset="0" stopColor={t.eggHi} />
            <Stop offset="0.25" stopColor={t.eggHi} />
            <Stop offset="1" stopColor={t.eggLo} />
          </RadialGradient>
          <ClipPath id="c"><Path d={EGG} /></ClipPath>
        </Defs>
        <Path d={EGG} fill="url(#g)" stroke={t.eggLo} strokeWidth={2} />
        <G clipPath="url(#c)">
          {dots.map((d, i) => <Circle key={i} cx={d.x} cy={d.y} r={d.r} fill={t.speck} opacity={d.o} />)}
        </G>
        {/* 얼굴: 억울한 팔자 눈썹 */}
        {dizzy ? (
          <G stroke="#2A1D13" strokeWidth={3} strokeLinecap="round" fill="none">
            <Path d="M44 88 l12 12 M56 88 l-12 12 M80 88 l12 12 M92 88 l-12 12" />
            <Path d="M60 118 q8 -6 16 0" />
          </G>
        ) : (
          <G>
            <Rect x={41} y={72} width={15} height={4} rx={2} fill="#2A1D13" transform="rotate(-18 48 74)" />
            <Rect x={80} y={72} width={15} height={4} rx={2} fill="#2A1D13" transform="rotate(18 88 74)" />
            <Ellipse cx={50} cy={92} rx={5} ry={7} fill="#2A1D13" />
            <Ellipse cx={86} cy={92} rx={5} ry={7} fill="#2A1D13" />
            <Circle cx={52} cy={89} r={1.8} fill={t.eggHi} />
            <Circle cx={88} cy={89} r={1.8} fill={t.eggHi} />
            <Ellipse cx={68} cy={112} rx={5} ry={3} fill="#2A1D13" />
          </G>
        )}
      </Svg>
    </Animated.View>
  );

  return (
    <View style={{ alignItems: 'center', gap: 10 }}>
      {onPress ? <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="메추리알 건드리기">{body}</Pressable> : body}
      <View style={{ width: 110 * size, height: 12 * size, borderRadius: 60, backgroundColor: t.shadow, opacity: mode === 'crack' ? 0 : 1 }} />
    </View>
  );
}
