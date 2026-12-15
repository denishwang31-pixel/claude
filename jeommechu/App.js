/* ============================================================
   점메추리알 — 앱 본체

   화면: 홈 → 문답(3) → 룰렛 → 처방전
   시트: 근무지 · 단톡방에 쏘기 · 팀 투표 · 주간 리포트 · 이유 성적표 · 설정

   기록이 어디에 남는가
     이 휴대폰(AsyncStorage)  근무지, 월급날, 날씨, 끄덕 기록, 주간 리포트, 동의 상태 — src/store.js
     메모리에만               현재 위치 좌표, 근처 가게 목록(카카오 조건: 저장 금지)
     서버(Firebase)           근처 가게 중계(functions/), 익명 트렌드 기록(동의 시), 팀(꺼짐) — src/cloud.js
   ============================================================ */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, BackHandler, Linking, Pressable, Text, View, useColorScheme } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts, Jua_400Regular } from '@expo-google-fonts/jua';

import Home from './src/screens/Home.js';
import Survey from './src/screens/Survey.js';
import Roll from './src/screens/Roll.js';
import Result from './src/screens/Result.js';
import { AteSheet, HistorySheet, LocationSheet, ScoreSheet, SettingsSheet, ShareSheet, TeamSheet, TrendSheet, WeekSheet } from './src/sheets.js';
import { FEATURES } from './src/features.js';
import { canOpen, openLink } from './src/links.js';
import { DARK, LIGHT, ThemeCtx, buzz, setHaptics } from './src/ui.js';
import { IS_TOSS, SOURCE } from './src/target.js';
import { tossOnBack } from './src/toss';
import { shareText as shareOut } from './src/links.js';
import { DEFAULTS, clearPrefs, loadPrefs, savePrefs } from './src/store.js';
import { LOC_COORDS, MENU, PAYDAY_OPTIONS } from './src/data.js';
import {
  cleanTeamCode, crowdReasons, ctxFrom, dayKey, makeTeamCode, normalizeMine, pick, proposals,
  reasonKind, reasonText, scoreRows, shareText, slipFields, trendArea, trendEntry, weekLog, weekReport,
  ateEntry, diaryAdd, diaryLiked, diaryMark, diaryPending,
} from './src/engine.js';
import * as Team from './src/team.js';
import * as Cloud from './src/cloud.js';
import { askPermission, currentCoords } from './src/location.js';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function App() {
  const scheme = useColorScheme();
  const theme = scheme === 'dark' ? DARK : LIGHT;
  const [fontsLoaded] = useFonts({ Jua_400Regular });
  const [prefs, setPrefs] = useState(null);

  useEffect(() => { loadPrefs().then((p) => { setPrefs(p); setHaptics(p.haptics); }); }, []);
  useEffect(() => { if (fontsLoaded && prefs) SplashScreen.hideAsync().catch(() => {}); }, [fontsLoaded, prefs]);
  if (!fontsLoaded || !prefs) return null;

  return (
    <SafeAreaProvider>
      <ThemeCtx.Provider value={theme}>
        <StatusBar style={theme.dark ? 'light' : 'dark'} />
        <Main initialPrefs={prefs} />
      </ThemeCtx.Provider>
    </SafeAreaProvider>
  );
}

function Main({ initialPrefs }) {
  const t = React.useContext(ThemeCtx);
  const [prefs, setPrefsState] = useState(initialPrefs);
  const setPrefs = useCallback((fn) => setPrefsState((p) => { const n = typeof fn === 'function' ? fn(p) : fn; savePrefs(n); return n; }), []);

  const [screen, setScreen] = useState('home');
  const [step, setStep] = useState(0);
  const [ans, setAnsState] = useState({ mental: null, stomach: null, companion: null });
  const ansRef = useRef(ans);
  const setAns = (a) => { ansRef.current = a; setAnsState(a); };
  const [rollKey, setRollKey] = useState(0);
  const seen = useRef([]);
  const [res, setRes] = useState(null); // { menu, alt, custom, nodded, posted, issuedAt }
  const [sheet, setSheet] = useState(null);
  const [inviteCode, setInviteCode] = useState('');

  /* ---------- 토스트 ---------- */
  const [toastMsg, setToastMsg] = useState('');
  const toastA = useRef(new Animated.Value(0)).current;
  const toastT = useRef(null);
  const toast = useCallback((msg) => {
    setToastMsg(msg);
    Animated.timing(toastA, { toValue: 1, duration: 180, useNativeDriver: true }).start();
    clearTimeout(toastT.current);
    toastT.current = setTimeout(() => Animated.timing(toastA, { toValue: 0, duration: 220, useNativeDriver: true }).start(), 2200);
  }, []);

  /* ---------- 오늘 상황 ---------- */
  const now = new Date();
  const cx = ctxFrom({ weather: prefs.weather, payday: prefs.payday, now });

  /* ---------- 내 위치 (메모리에만) ----------
     처방전을 열 때 "내 위치" 모드면 좌표를 한 번 얻는다. 5분 안이면 다시 묻지 않는다.
     ⚠️ 좌표는 prefs 에 넣지 않는다 — 저장하지 않기로 약속했다(처리방침·위치 약관). */
  const gpsOn = Cloud.gpsAvailable && prefs.locMode === 'gps';
  const [here, setHere] = useState({ coords: null, at: 0, locating: false, note: '' });
  useEffect(() => {
    if (screen !== 'result' || !gpsOn) return undefined;
    if (here.coords && Date.now() - here.at < 5 * 60 * 1000) return undefined;
    let alive = true;
    setHere((h) => ({ ...h, locating: true, note: '' }));
    currentCoords().then((r) => {
      if (!alive) return;
      if (r.coords) { setHere({ coords: r.coords, at: Date.now(), locating: false, note: '' }); return; }
      if (r.error === 'denied') {
        // 휴대폰 설정에서 권한을 뺐다 → 동의도 끄고 지역 목록으로.
        setPrefs((p) => ({ ...p, locMode: 'station', locConsent: null }));
        setHere({ coords: null, at: 0, locating: false, note: '' });
        toast('위치 권한이 꺼져 있어 지역 목록으로 찾아요.');
        return;
      }
      setHere({ coords: null, at: 0, locating: false, note: r.error === 'off' ? `휴대폰 위치 서비스가 꺼져 있어 ${prefs.loc} 근처로 찾아요.` : `위치를 못 찾아 ${prefs.loc} 근처로 찾아요.` });
    });
    return () => { alive = false; };
  }, [screen, gpsOn, res && res.menu.id]);
  const hereView = { gps: gpsOn && !!here.coords, coords: gpsOn ? here.coords : null, locating: gpsOn && here.locating, note: gpsOn ? here.note : '' };

  const turnGpsOn = async () => {
    const ok = await askPermission();
    if (!ok) { toast('위치 권한이 없어 지역 목록으로 찾아요. 휴대폰 설정에서 바꿀 수 있어요.'); setSheet(null); return; }
    setPrefs((p) => ({ ...p, locMode: 'gps', locConsent: { v: 1, at: Date.now() } }));
    setSheet(null); toast('이제 내 위치 근처로 찾아요.');
  };
  const turnGpsOff = () => {
    setPrefs((p) => ({ ...p, locMode: 'station', locConsent: null }));
    setHere({ coords: null, at: 0, locating: false, note: '' });
    toast(`위치 사용을 껐어요. ${prefs.loc} 근처로 찾아요.`);
  };

  /* ---------- 트렌드 기록 (동의했을 때만, 익명) ---------- */
  //   src: 스토어 앱 / 토스 미니앱 — 같은 서버에 모이고 이 칸으로 나눠 본다(src/target.js).
  const logTrend = (act, via) => {
    if (!Cloud.trendsAvailable || prefs.trend !== true || !res || !SOURCE) return;
    const area = trendArea({ loc: prefs.loc, coords: hereView.gps ? here.coords : null, stations: LOC_COORDS });
    Cloud.logLunch(trendEntry({ ans: ansRef.current, cx, menu: res.menu, act, via, area, src: SOURCE, now: new Date() }));
  };

  /* ---------- 내 점심 기록 (이 휴대폰에만) ---------- */
  const [ateLater, setAteLater] = useState(false); // 이번에 닫았으면 앱을 다시 열 때까지 묻지 않는다
  const pendingAte = diaryPending(prefs.diary, now);
  const liked = diaryLiked(prefs.diary);
  const answerAte = ({ d, ate, eat, like }) => {
    const e = (prefs.diary || []).find((x) => x && x.d === d);
    setPrefs((p) => ({ ...p, diary: diaryMark(p.diary, d, { ate, eat, like }) }));
    if (e && Cloud.trendsAvailable && prefs.trend === true && SOURCE) {
      Cloud.logLunch(ateEntry({ e: { ...e, ate, eat, like }, src: SOURCE, area: trendArea({ loc: prefs.loc, stations: LOC_COORDS }) }));
    }
    toast(ate === 'skip' ? '알겠어요. 다음 처방부터 다시 물어볼게요.' : like ? '좋았던 메뉴로 남겼어요.' : '기록했어요.');
  };
  const again = (id) => {
    if (!MENU[id]) return;
    buzz('select');
    setAns({ mental: 'random', stomach: 'random', companion: 'random' });
    seen.current = [id];
    setRes({ menu: MENU[id], alt: false, custom: null, nodded: false, posted: false, issuedAt: new Date(), again: true });
    setSheet(null); setScreen('result');
  };
  // 처방전에서 가게로 넘어갈 때: 트렌드 기록(동의자만) + (켜져 있으면) 내 기록에 가게 남기기
  const onGo = (via, place) => {
    logTrend('go', via);
    if (FEATURES.shopMemory && res && res.nodded && place && place.name) {
      const shop = { name: String(place.name).slice(0, 40), url: place.url || null };
      setPrefs((p) => ({ ...p, diary: diaryMark(p.diary, dayKey(new Date()), { shop }) }));
    }
  };

  /* ---------- 팀 ---------- */
  const [team, setTeam] = useState({ code: prefs.team, uid: null, people: {}, status: prefs.team ? 'loading' : 'idle', busy: false });
  const writeQ = useRef(Promise.resolve());
  const teamRef = useRef(team);
  teamRef.current = team;

  useEffect(() => {
    if (!Team.teamAvailable || !team.code) return;
    let un = () => {}, alive = true;
    setTeam((s) => ({ ...s, status: 'loading' }));
    Team.ensureUser().then((uid) => {
      if (!alive) return;
      setTeam((s) => ({ ...s, uid }));
      un = Team.watchPeople(team.code,
        (people) => setTeam((s) => ({ ...s, people, status: 'on' })),
        () => setTeam((s) => ({ ...s, status: 'error' })));
    }).catch(() => alive && setTeam((s) => ({ ...s, status: 'error' })));
    return () => { alive = false; un(); };
  }, [team.code]);

  const saveMine = useCallback((mutate, okMsg, quiet) => {
    if (!Team.teamAvailable || !team.code || !team.uid || team.status !== 'on') {
      if (!quiet && Team.teamAvailable) toast(team.code ? '팀 데이터에 연결 중이에요. 잠시 뒤 다시 눌러주세요.' : '먼저 팀 투표에서 팀을 만들거나 참가하세요.');
      return;
    }
    const { code, uid } = team;
    const name = prefs.name;
    writeQ.current = writeQ.current.then(async () => {
      // 줄 선 쓰기마다 그 순간의 최신 내 문서에서 시작한다(앞선 쓰기가 반영된 상태).
      const next = normalizeMine(teamRef.current.people[uid], dayKey(new Date()));
      next.name = name || next.name || '';
      mutate(next);
      teamRef.current = { ...teamRef.current, people: { ...teamRef.current.people, [uid]: next } };
      setTeam((s) => ({ ...s, people: { ...s.people, [uid]: next } }));
      await Team.saveMine(code, uid, next);
      if (okMsg) toast(okMsg);
    }).catch(() => { if (!quiet) toast('저장하지 못했어요. 인터넷 연결을 확인해 주세요.'); });
  }, [team.code, team.uid, team.status, prefs.name]);

  const today = dayKey(now);
  const mine = team.uid ? normalizeMine(team.people[team.uid], today) : null;
  const props = useMemo(() => proposals(team.people, today), [team.people, today]);
  const rows = useMemo(() => scoreRows(team.people), [team.people]);

  /* ---------- 초대 링크 jeommechu://team/ABC123 ---------- */
  useEffect(() => {
    const handle = (url) => {
      const m = url && String(url).match(/team\/([A-Za-z0-9]{6})/);
      const code = m && cleanTeamCode(m[1]);
      // 팀 기능이 꺼진 빌드에서는 초대 링크를 무시한다(열 화면이 없다).
      if (code && Team.teamAvailable) { setInviteCode(code); setSheet('team'); }
    };
    Linking.getInitialURL().then(handle).catch(() => {});
    const sub = Linking.addEventListener('url', (e) => handle(e.url));
    return () => sub.remove();
  }, []);

  /* ---------- 흐름 ---------- */
  const startSurvey = () => { seen.current = []; setAns({ mental: null, stomach: null, companion: null }); setStep(0); setScreen('survey'); };
  const quick = () => { seen.current = []; setAns({ mental: 'random', stomach: 'random', companion: 'random' }); roll(); };
  const roll = () => { setRollKey((k) => k + 1); setScreen('roll'); };
  const onPick = (key, val) => {
    setAns({ ...ansRef.current, [key]: val });
    if (step < 2) setStep(step + 1); else roll();
  };
  const finishRoll = () => {
    const recentIds = (prefs.hist || []).filter((h) => Date.now() - h.t < 36 * 3600 * 1000).map((h) => h.id);
    const { menu, resetSeen } = pick({ ans: ansRef.current, cx, seen: seen.current, recentIds, currentId: res && res.menu.id });
    seen.current = resetSeen ? [menu.id] : [...seen.current, menu.id];
    setRes({ menu, alt: false, custom: null, nodded: false, posted: false, issuedAt: new Date() });
    setScreen('result');
  };

  const back = useCallback(() => {
    if (screen === 'survey' && step > 0) { setStep(step - 1); return true; }
    if (screen !== 'home') { setScreen('home'); return true; }
    return false;
  }, [screen, step]);
  useEffect(() => {
    // 토스 미니앱: 토스 내비게이션 바의 뒤로가기. 홈에서 누르면 미니앱을 닫는다(앱인토스 검수: 모든 화면에서 나갈 수 있어야 함).
    if (IS_TOSS) return tossOnBack(() => (sheet ? (setSheet(null), true) : back()));
    const sub = BackHandler.addEventListener('hardwareBackPress', back);
    return () => sub.remove();
  }, [back, sheet]);

  /* ---------- 처방전 ---------- */
  const view = res ? (() => {
    const args = { menu: res.menu, ans, alt: res.alt, custom: res.custom, cx };
    const reason = reasonText(args);
    return {
      ...res, reason, kind: reasonKind(args),
      f: slipFields({ menu: res.menu, ans, cx, now: res.issuedAt }),
      label: res.custom ? '사유 (제보)' : res.alt ? '사유 (재심)' : '사유',
      nopeLabel: res.custom ? '기본 이유로' : (res.alt || ans.mental === 'random') ? '그래도 억지임' : '억지임, 이유 다시',
    };
  })() : null;

  const judge = (v) => {
    if (!view || !view.kind) return;
    const key = `${view.menu.id}:${view.kind}`;
    saveMine((d) => { d.rv[key] = v; }, null, true);
  };
  const nod = () => {
    buzz('success');
    judge('nod');
    logTrend('nod');
    setRes((r) => ({ ...r, nodded: true }));
    setPrefs((p) => ({
      ...p, nods: (p.nods || 0) + 1,
      hist: [...(p.hist || []), { id: res.menu.id, t: Date.now() }].slice(-7),
      log: [...(p.log || []), { id: res.menu.id, m: ans.mental, t: Date.now() }].slice(-60),
      diary: diaryAdd(p.diary, { id: res.menu.id, now: new Date() }),
    }));
    toast('납득 완료. 이제 팀원들만 설득하면 됩니다.');
  };
  const nope = () => {
    if (res.custom) { setRes((r) => ({ ...r, custom: null })); return; }
    judge('nope');
    logTrend('nope');
    if (!res.alt && ans.mental !== 'random') { setRes((r) => ({ ...r, alt: true })); toast('이유를 다시 써왔습니다.'); }
    else roll();
  };
  const post = () => {
    const prop = { menu: view.menu.id, kind: view.kind || 'any', t: Date.now() };
    if (view.custom) prop.text = view.custom;
    saveMine((d) => { d.prop = prop; }, '팀 투표에 올렸습니다.');
    setRes((r) => ({ ...r, posted: true }));
  };
  const crowd = view && team.status === 'on'
    ? crowdReasons(team.people, view.menu.id).map((c) => ({ ...c, mine: !!(mine && mine.rnods[c.id]) }))
    : [];
  const report = (text) => {
    const s = String(text || '').trim().slice(0, 60);
    if (s.length < 4) { toast('이유를 조금만 더 길게 써주세요.'); return false; }
    const menu = view.menu.id;
    saveMine((d) => { d.reasons = [...d.reasons, { id: `${team.uid}_${Date.now().toString(36)}`, menu, text: s, t: Date.now() }].slice(-12); }, '이유를 제보했습니다.');
    return true;
  };

  /* ---------- 팀 시트 동작 ---------- */
  const needName = () => { toast('팀원에게 보일 닉네임을 먼저 적어주세요.'); };
  const createTeam = async () => {
    setTeam((s) => ({ ...s, busy: true }));
    try {
      for (let i = 0; i < 4; i++) {
        const code = makeTeamCode();
        const r = await Team.createTeam(code);
        if (r.ok) { setPrefs((p) => ({ ...p, team: code })); setTeam((s) => ({ ...s, code, people: {}, busy: false })); toast('팀을 만들었어요. 초대 보내기로 팀원을 부르세요.'); return; }
      }
      throw new Error('taken');
    } catch (e) {
      setTeam((s) => ({ ...s, busy: false })); toast('팀을 만들지 못했어요. 인터넷 연결을 확인해 주세요.');
    }
  };
  const joinTeam = async (input) => {
    const code = cleanTeamCode(input);
    if (!code) { toast('코드 6자리를 확인해 주세요.'); return; }
    setTeam((s) => ({ ...s, busy: true }));
    try {
      if (!(await Team.teamExists(code))) { setTeam((s) => ({ ...s, busy: false })); toast('그런 팀 코드가 없어요.'); return; }
      setPrefs((p) => ({ ...p, team: code })); setTeam((s) => ({ ...s, code, people: {}, busy: false })); setInviteCode('');
      toast('팀에 들어왔어요.');
    } catch (e) { setTeam((s) => ({ ...s, busy: false })); toast('참가하지 못했어요. 인터넷 연결을 확인해 주세요.'); }
  };
  const leaveTeam = async () => {
    try { if (team.uid) await Team.leaveTeam(team.code, team.uid); } catch (e) { /* 오프라인이면 문서만 남는다 */ }
    setPrefs((p) => ({ ...p, team: null })); setTeam({ code: null, uid: null, people: {}, status: 'idle', busy: false });
    toast('팀에서 나왔습니다.');
  };
  const invite = () => shareOut(`점메추리알 우리 팀 코드: ${team.code}\n앱에서 [팀 투표 → 코드로 참가]에 넣으세요.${IS_TOSS ? '' : `\njeommechu://team/${team.code}`}`);

  const deleteAll = async () => {
    try { await Team.deleteAccount(team.code); } catch (e) { /* 팀 기능 꺼짐 */ }
    await clearPrefs();
    setHere({ coords: null, at: 0, locating: false, note: '' });
    setPrefs({ ...DEFAULTS }); setTeam({ code: null, uid: null, people: {}, status: 'idle', busy: false });
    setSheet(null); setScreen('home'); toast('모두 지웠습니다.');
  };

  /* ⚠️ 팀 기능이 꺼져 있으면(firebaseConfig 없음) 팀 관련 버튼·안내를 아예 그리지 않는다.
     "곧 열림" 같은 표시가 남아 있으면 심사 지침 2.1(미완성 기능)로 지적될 수 있다. */
  const teamOn = !!Team.teamAvailable;
  const teamLabel = !team.code ? '팀 만들기' : team.status !== 'on' ? '연결 중' : props.length ? `안건 ${props.length}개` : '안건 없음';
  const scoreLabel = !team.code ? '팀 전용' : `판정 ${rows.reduce((n, r) => n + r.nod + r.nope, 0)}건`;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={['top', 'left', 'right', 'bottom']}>
      {/* 상단 바 */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderStyle: 'dashed', borderColor: t.line }}>
        {screen !== 'home' && !IS_TOSS ? <IconBtn label="뒤로" glyph="‹" onPress={back} big /> : null}
        <Pressable onPress={() => setSheet('loc')} accessibilityRole="button" accessibilityLabel="근무 지역 바꾸기"
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, borderColor: t.line, backgroundColor: t.paper, flexShrink: 1 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.red }} />
          <Text numberOfLines={1} style={{ fontWeight: '700', fontSize: 13, color: t.ink }}>{gpsOn ? '📍 내 위치 근처' : `${prefs.loc} 근처`}</Text>
        </Pressable>
        <View style={{ flex: 1 }} />
        {screen !== 'home' ? <IconBtn label="홈으로" glyph="⌂" onPress={() => setScreen('home')} /> : null}
        <IconBtn label="설정" glyph="⚙" onPress={() => setSheet('settings')} />
      </View>

      <View style={{ flex: 1 }}>
        {screen === 'home' && (
          <Home prefs={prefs} cx={cx} weekCount={weekLog(prefs.log, now).length} teamOn={teamOn} teamLabel={teamLabel} scoreLabel={scoreLabel}
            onStart={startSurvey} onQuick={quick} onTeam={() => setSheet('team')} onWeek={() => setSheet('week')} onHistory={() => setSheet('history')} likedCount={liked.length} onScore={() => setSheet('score')}
            onWeather={(v) => setPrefs((p) => ({ ...p, weather: v ? { day: today, v } : null }))}
            onPayday={() => setPrefs((p) => ({ ...p, payday: PAYDAY_OPTIONS[(PAYDAY_OPTIONS.indexOf(p.payday) + 1) % PAYDAY_OPTIONS.length] }))} />
        )}
        {screen === 'survey' && <Survey step={step} onPick={onPick} />}
        {screen === 'roll' && <Roll key={rollKey} loc={prefs.loc} onDone={finishRoll} />}
        {screen === 'result' && view && (
          <Result r={view} loc={prefs.loc} team={team} teamOn={teamOn} crowd={crowd} canPost={teamOn && !!team.code}
            nearbyOn={Cloud.nearbyAvailable} here={hereView} toast={toast} onGo={onGo}
            onNod={nod} onNope={nope} onReroll={() => { logTrend('reroll'); roll(); }} onShare={() => setSheet('share')} onPost={post}
            onUseReason={(text) => setRes((r) => ({ ...r, custom: text }))} onReport={report}
            onToggleReasonNod={(id) => saveMine((d) => { if (d.rnods[id]) delete d.rnods[id]; else d.rnods[id] = 1; })}
            onDeleteReason={(id) => saveMine((d) => { d.reasons = d.reasons.filter((x) => x.id !== id); delete d.rnods[id]; }, '제보를 지웠습니다.')} />
        )}
      </View>

      <LocationSheet visible={sheet === 'loc'} loc={prefs.loc} gpsOn={gpsOn} gpsAvailable={Cloud.gpsAvailable} onClose={() => setSheet(null)}
        onGps={turnGpsOn}
        onPick={(l) => {
          // 역을 고르면 그 역 기준으로 바뀐다. 내 위치를 쓰던 중이면 위치 동의도 함께 끈다(다시 켜면 다시 묻는다).
          setPrefs((p) => ({ ...p, loc: l, locMode: 'station', locConsent: null }));
          setHere({ coords: null, at: 0, locating: false, note: '' });
          setSheet(null); toast(`근무지를 ${l}(으)로 바꿨습니다.`);
        }} />
      <AteSheet visible={!!pendingAte && !ateLater && screen === 'home' && !sheet && !(Cloud.trendsAvailable && prefs.trend == null)}
        entry={pendingAte} onClose={() => setAteLater(true)} onAnswer={answerAte} />
      <HistorySheet visible={sheet === 'history'} diary={prefs.diary} liked={liked} onClose={() => setSheet(null)} onAgain={again}
        onLike={(d, v) => setPrefs((p) => ({ ...p, diary: diaryMark(p.diary, d, { like: v }) }))}
        onShop={FEATURES.shopMemory && canOpen('place') ? (url) => openLink(url) : null} />
      <TrendSheet visible={Cloud.trendsAvailable && prefs.trend == null && screen === 'home' && !sheet}
        onAnswer={(v) => { setPrefs((p) => ({ ...p, trend: v })); toast(v ? '고마워요. 익명으로만 보냅니다.' : '알겠어요. 설정에서 언제든 바꿀 수 있어요.'); }} />
      <ShareSheet visible={sheet === 'share'} r={view} text={view ? shareText({ menu: view.menu, ans, reason: view.reason }) : ''} onClose={() => setSheet(null)} toast={toast} />
      <TeamSheet visible={sheet === 'team'} onClose={() => setSheet(null)} available={Team.teamAvailable} team={team} name={prefs.name}
        props={props} myPicks={mine ? mine.picks : {}} inviteCode={inviteCode}
        onSetName={(n) => { if (!n) return needName(); setPrefs((p) => ({ ...p, name: n })); }}
        onCreate={createTeam} onJoin={joinTeam} onLeave={leaveTeam} onInvite={invite}
        onVote={(id, v) => { buzz(v === 'nod' ? 'success' : 'light'); saveMine((d) => { if (d.picks[id] === v) delete d.picks[id]; else d.picks[id] = v; }); }}
        onUnpost={() => saveMine((d) => { d.prop = null; }, '안건을 내렸습니다.')}
        onAlt={() => { setSheet(null); quick(); }} />
      <WeekSheet visible={sheet === 'week'} report={weekReport(prefs.log, now)} onClose={() => setSheet(null)} toast={toast} />
      <ScoreSheet visible={sheet === 'score'} rows={rows} team={team} available={Team.teamAvailable} onClose={() => setSheet(null)} />
      <SettingsSheet visible={sheet === 'settings'} prefs={prefs} teamOn={teamOn} onClose={() => setSheet(null)}
        gpsAvailable={Cloud.gpsAvailable} trendsAvailable={Cloud.trendsAvailable}
        onGpsOff={turnGpsOff} onTrend={(v) => setPrefs((p) => ({ ...p, trend: v }))}
        onPayday={(d) => setPrefs((p) => ({ ...p, payday: d }))}
        onHaptics={(v) => { setHaptics(v); setPrefs((p) => ({ ...p, haptics: v })); }}
        onName={(n) => { setPrefs((p) => ({ ...p, name: n })); if (team.code) saveMine((d) => { d.name = n; }, '닉네임을 바꿨습니다.'); else toast('닉네임을 저장했습니다.'); }}
        onDeleteAll={deleteAll} />

      <Animated.View pointerEvents="none" style={{
        position: 'absolute', top: 70, alignSelf: 'center', maxWidth: '86%', opacity: toastA,
        transform: [{ translateY: toastA.interpolate({ inputRange: [0, 1], outputRange: [-8, 0] }) }],
        backgroundColor: t.ink, borderRadius: 22, paddingHorizontal: 16, paddingVertical: 10,
      }}>
        <Text style={{ color: t.bg, fontWeight: '600', fontSize: 13, textAlign: 'center' }} accessibilityLiveRegion="polite">{toastMsg}</Text>
      </Animated.View>
    </SafeAreaView>
  );
}

function IconBtn({ label, glyph, onPress, big }) {
  const t = React.useContext(ThemeCtx);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={6}
      style={{ width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: t.line, backgroundColor: t.paper, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontSize: big ? 24 : 17, lineHeight: big ? 26 : 20, color: t.ink, marginTop: big ? -2 : 0 }}>{glyph}</Text>
    </Pressable>
  );
}
