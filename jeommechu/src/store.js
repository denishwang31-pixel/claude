/* 이 기기에만 남는 기록. 서버로 가지 않는다. */
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'jmc.v1';
export const DEFAULTS = {
  loc: '광화문역',
  locMode: 'station', // 'station' 지역 목록 | 'gps' 내 위치 (위치 동의 + 권한이 있을 때만)
  locConsent: null,   // 위치기반서비스 약관 동의 { v, at } — 철회하면 null
  trend: null,        // 트렌드 통계 참여: null 아직 안 물어봄 | true | false
  // ⚠️ 좌표는 여기에 저장하지 않는다. 화면을 여는 동안 메모리에만 있다.
  payday: 25,
  weather: null,     // { day, v }
  haptics: true,
  hist: [],          // 최근 끄덕한 메뉴 [{ id, t }] — 다음 추천에서 뒤로 미는 데 쓴다
  log: [],           // 주간 리포트용 [{ id, m, t }]
  diary: [],         // 내 점심 기록 [{ d, id, ate, eat, like, shop? }] — engine.js diaryAdd
  nods: 0,
  name: '',          // 팀에서 보일 닉네임
  team: null,        // 팀 코드
  onboarded: false,
};

export async function loadPrefs() {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const v = raw ? JSON.parse(raw) : {};
    return { ...DEFAULTS, ...(v && typeof v === 'object' ? v : {}) };
  } catch (e) {
    return { ...DEFAULTS };
  }
}

let pending = Promise.resolve();
export function savePrefs(p) {
  // 쓰기를 줄 세운다. 빠르게 두 번 바뀌면 나중 것이 이긴다.
  pending = pending.then(() => AsyncStorage.setItem(KEY, JSON.stringify(p))).catch(() => {});
  return pending;
}

export async function clearPrefs() {
  try { await AsyncStorage.removeItem(KEY); } catch (e) { /* 없음 */ }
}
