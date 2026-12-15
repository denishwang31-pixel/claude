import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import Egg from '../components/Egg.js';
import { Btn, Chip, Display, Fine, Mono, buzz, useTheme } from '../ui.js';
import { DAYS_EN, MENU, SPEECH, WEATHER } from '../data.js';

export default function Home({ prefs, cx, weekCount, teamOn, teamLabel, scoreLabel, likedCount, onStart, onQuick, onTeam, onWeek, onHistory, onScore, onWeather, onPayday }) {
  const t = useTheme();
  const [rolling, setRolling] = useState(false);
  const [speech, setSpeech] = useState('팀장 때문인가요, 고객사 때문인가요?');
  const now = new Date();
  const recent = (prefs.hist || []).slice(-3).reverse().map((h) => MENU[h.id]).filter(Boolean).map((m) => m.title.split(' & ')[0]);

  return (
    <ScrollView contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 16, paddingVertical: 16, gap: 14 }}>
      <View>
        <Mono>{`${DAYS_EN[now.getDay()]} · ${cx.pay ? '월급날 · ' : ''}점심 처방 접수 중`}</Mono>
        <Display style={{ fontSize: 30, lineHeight: 38, marginTop: 6 }}>
          {'오늘 점심,\n'}
          <Text style={{ backgroundColor: t.yolk, color: t.yolkInk }}> 이유 </Text>
          {'까지 정해줄게'}
        </Display>
        <Fine style={{ marginTop: 6, fontSize: 13 }}>질문 3개면 메뉴와 반박 불가 사유가 처방전으로 나옵니다.</Fine>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginTop: 10 }}>
          {WEATHER.map(([k, label]) => <Chip key={k} label={label} on={cx.w === k} onPress={() => onWeather(cx.w === k ? null : k)} />)}
          <Chip label={prefs.payday ? `월급날 ${prefs.payday}일` : '월급날 끔'} onPress={onPayday} />
        </ScrollView>
      </View>

      <View style={{ flex: 1, minHeight: 280, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
        <Egg mode={rolling ? 'roll' : 'idle'} onPress={() => {
          buzz();
          setRolling(true); setTimeout(() => setRolling(false), 850);
          setSpeech(SPEECH[Math.floor(Math.random() * SPEECH.length)]);
        }} />
        <View style={{ backgroundColor: t.paper, borderWidth: 1, borderColor: t.line, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 8, maxWidth: 300 }}>
          <Text style={{ fontWeight: '600', fontSize: 13, color: t.ink, textAlign: 'center' }}>{speech}</Text>
        </View>
      </View>

      <View style={{ gap: 10 }}>
        <Btn kind="yolk" title="감정 맞춤 처방 받기" sub="직장인 3문 3답 · 30초" onPress={onStart} />
        <Btn title="아 다 귀찮다, 묻지마 또로록" sub="질문 없이 1초 컷" onPress={onQuick} />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {teamOn ? <Btn size="md" style={{ flex: 1 }} title="팀 투표" sub={teamLabel} onPress={onTeam} /> : null}
          <Btn size="md" style={{ flex: 1 }} title="주간 리포트" sub={`이번 주 ${weekCount}회`} onPress={onWeek} />
          <Btn size="md" style={{ flex: 1 }} title="내 점심 기록" sub={likedCount ? `좋았어요 ${likedCount}` : '먹은 것·좋았던 것'} onPress={onHistory} />
          {teamOn ? <Btn size="md" style={{ flex: 1 }} title="이유 성적표" sub={scoreLabel} onPress={onScore} /> : null}
        </View>
        <Fine style={{ textAlign: 'center' }}>
          {recent.length ? `최근 처방: ${recent.join(' · ')}  (끄덕 ${prefs.nods || 0}회)` : '아직 받은 처방이 없어요.'}
        </Fine>
      </View>
    </ScrollView>
  );
}
