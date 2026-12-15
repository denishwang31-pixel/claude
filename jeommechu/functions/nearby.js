/* ============================================================
   근처 가게 찾기 — 카카오 로컬 API(키워드 장소 검색) 중계

   왜 서버를 거치나
     카카오 로컬 API 는 REST 키로만 부를 수 있다. 앱 안에 넣으면 누구나 꺼내
     우리 쿼터를 쓸 수 있다. 그래서 키는 이 함수에만 있고, 앱은 함수를 부른다.

   ⚠️ 카카오 이용 조건: "실시간 호출만, 결과 저장·캐싱 금지"
     이 파일은 결과를 어디에도 남기지 않는다. 메모리 캐시도 두지 않는다.
     로그(console.*)에도 좌표·검색어·결과를 찍지 않는다 — 로그도 저장이다.
     앱도 결과를 화면 상태로만 들고 있다(AsyncStorage 에 쓰지 않음).

   위치 정보 다루기
     · 좌표는 앱에서 소수 셋째 자리(약 100m)로 반올림해 온다. 여기서도 한 번 더 자른다.
     · 좌표를 저장하지 않는다. 위치정보법이 요구하는 "이용·제공 사실 확인자료"는
       index.js 가 좌표 없이(누가·언제·무엇에) 따로 남긴다.

   이 파일은 순수 함수다(fetch 를 밖에서 받는다) → nearby.test.js 로 검사한다.
   ============================================================ */

const KAKAO_URL = 'https://dapi.kakao.com/v2/local/search/keyword.json';
const CATS = { FD6: '음식점', CE7: '카페' };
const RADIUS = 800; // m. 점심시간에 걸어갈 만한 거리(도보 10분 남짓)

class NearbyError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

const round3 = (n) => Math.round(n * 1000) / 1000;

/* 앱이 보낸 값을 믿지 않고 하나씩 확인한다. 통과한 것만 카카오로 간다. */
function parseInput(data) {
  const d = data && typeof data === 'object' ? data : {};
  const kw = typeof d.kw === 'string' ? d.kw.trim() : '';
  if (!kw || kw.length > 20) throw new NearbyError('invalid-argument', '검색어가 비었거나 너무 깁니다.');
  const cat = d.cat === 'CE7' ? 'CE7' : 'FD6';
  let at = null;
  if (d.at && typeof d.at === 'object') {
    const lat = Number(d.at.lat), lng = Number(d.at.lng);
    // 대한민국 언저리만 받는다. 엉뚱한 값으로 쿼터를 태우지 못하게.
    if (!(lat >= 33 && lat <= 39 && lng >= 124 && lng <= 132)) throw new NearbyError('invalid-argument', '좌표가 국내 범위가 아닙니다.');
    at = { lat: round3(lat), lng: round3(lng) };
  }
  const area = !at && typeof d.area === 'string' ? d.area.trim().slice(0, 20) : '';
  if (!at && !area) throw new NearbyError('invalid-argument', '위치(좌표 또는 지역 이름)가 필요합니다.');
  return { kw, cat, at, area };
}

/* 카카오 응답에서 화면에 필요한 칸만 골라 돌려준다. 좌표(x, y)는 돌려주지 않는다 —
   앱이 쓰지 않고, 저장될 빌미도 만들지 않기 위해. */
function trim(doc) {
  const cat = String(doc.category_name || '').split('>').map((s) => s.trim()).filter(Boolean);
  return {
    id: String(doc.id || ''),
    name: String(doc.place_name || ''),
    cat: cat.length ? cat[cat.length - 1] : '',
    dist: doc.distance ? Number(doc.distance) : null,
    addr: String(doc.road_address_name || doc.address_name || ''),
    phone: String(doc.phone || ''),
    url: /^https?:\/\/place\.map\.kakao\.com\//.test(String(doc.place_url || '')) ? String(doc.place_url).replace(/^http:/, 'https:') : '',
  };
}

async function searchNearby(data, { key, fetch }) {
  if (!key) throw new NearbyError('failed-precondition', '서버에 카카오 키가 없습니다.');
  const q = parseInput(data);
  const p = new URLSearchParams({ category_group_code: q.cat, size: '10', page: '1' });
  if (q.at) {
    p.set('query', q.kw);
    p.set('x', String(q.at.lng));
    p.set('y', String(q.at.lat));
    p.set('radius', String(RADIUS));
    p.set('sort', 'distance');
  } else {
    // 좌표가 없으면 "문정역 순대국"처럼 지역 이름을 붙여 찾는다(정확도순).
    p.set('query', `${q.area} ${q.kw}`);
    p.set('sort', 'accuracy');
  }
  let res;
  try {
    res = await fetch(`${KAKAO_URL}?${p}`, { headers: { Authorization: `KakaoAK ${key}` } });
  } catch (e) {
    throw new NearbyError('unavailable', '카카오에 연결하지 못했습니다.');
  }
  if (res.status === 429) throw new NearbyError('resource-exhausted', '오늘 검색 한도를 다 썼습니다.');
  if (res.status === 401 || res.status === 403) throw new NearbyError('failed-precondition', '카카오 키 또는 카카오맵 사용 설정을 확인해야 합니다.');
  if (!res.ok) throw new NearbyError('unavailable', `카카오 응답 오류 (${res.status})`);
  const body = await res.json();
  const places = (Array.isArray(body.documents) ? body.documents : []).map(trim).filter((x) => x.id && x.name);
  return { places, by: q.at ? 'distance' : 'area', cat: CATS[q.cat], usedLocation: !!q.at };
}

module.exports = { searchNearby, parseInput, trim, NearbyError, RADIUS };
