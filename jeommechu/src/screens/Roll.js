import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import Egg from '../components/Egg.js';
import { Display, Mono, buzz } from '../ui.js';
import { TICKER } from '../data.js';

/* 1.5초 굴리고 0.28초 깨진 뒤 onDone. 시간은 원본 프로토타입과 같다. */
export default function Roll({ loc, onDone }) {
  const lines = TICKER(loc);
  const [i, setI] = useState(0);
  const [mode, setMode] = useState('roll');
  useEffect(() => {
    buzz();
    const iv = setInterval(() => { setI((n) => Math.min(n + 1, lines.length - 1)); buzz('select'); }, 420);
    const t1 = setTimeout(() => { setMode('crack'); buzz('heavy'); }, 1500);
    const t2 = setTimeout(onDone, 1780);
    return () => { clearInterval(iv); clearTimeout(t1); clearTimeout(t2); };
  }, []);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 24, padding: 16 }}>
      <Egg mode={mode} dizzy />
      <View style={{ alignItems: 'center', gap: 6 }}>
        <Mono>또로록 굴러가는 중</Mono>
        <Display style={{ fontSize: 20, textAlign: 'center', minHeight: 54 }} accessibilityLiveRegion="polite">{lines[i]}</Display>
      </View>
    </View>
  );
}
