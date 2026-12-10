/* 이 기기에만 남는 기록. 서버로 가지 않는다. */
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'jmc.v1';
export const DEFAULTS = {
  loc: '광화문역',
  payday: 25,
  weather: null,     // { day, v }
  haptics: true,
  hist: [],          // 최근 끄덕한 메뉴 [{ id, t }] — 다음 추천에서 뒤로 미는 데 쓴다
  log: [],           // 주간 리포트용 [{ id, m, t }]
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
