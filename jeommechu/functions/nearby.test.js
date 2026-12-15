/* 근처 가게 중계 검사 — 카카오를 실제로 부르지 않고 가짜 fetch 로 확인한다. 실행: npm test --prefix functions */
const assert = require('node:assert/strict');
const { searchNearby, parseInput, trim } = require('./nearby');

let n = 0;
const test = async (name, fn) => { await fn(); n++; console.log('  ✓ ' + name); };
const fake = (status, body, seen) => async (url, opt) => {
  seen && seen.push({ url, opt });
  return { status, ok: status >= 200 && status < 300, json: async () => body };
};
const DOC = {
  id: '123', place_name: '광화문 순대국', category_name: '음식점 > 한식 > 국밥', distance: '230',
  road_address_name: '서울 종로구 세종대로 1', address_name: '서울 종로구 세종로 1', phone: '02-000-0000',
  place_url: 'http://place.map.kakao.com/123', x: '126.97', y: '37.57',
};

(async () => {
  await test('좌표는 소수 셋째 자리로 잘라서 보낸다 (약 100m)', async () => {
    const seen = [];
    await searchNearby({ kw: '순대국', at: { lat: 37.5710123, lng: 126.9768456 } }, { key: 'K', fetch: fake(200, { documents: [] }, seen) });
    const u = new URL(seen[0].url);
    assert.equal(u.searchParams.get('y'), '37.571');
    assert.equal(u.searchParams.get('x'), '126.977');
    assert.equal(u.searchParams.get('sort'), 'distance');
    assert.equal(u.searchParams.get('radius'), '800');
    assert.equal(u.searchParams.get('category_group_code'), 'FD6');
    assert.equal(seen[0].opt.headers.Authorization, 'KakaoAK K');
  });

  await test('좌표가 없으면 지역 이름을 붙여 정확도순으로 찾는다', async () => {
    const seen = [];
    await searchNearby({ kw: '카페', cat: 'CE7', area: '문정역' }, { key: 'K', fetch: fake(200, { documents: [] }, seen) });
    const u = new URL(seen[0].url);
    assert.equal(u.searchParams.get('query'), '문정역 카페');
    assert.equal(u.searchParams.get('x'), null);
    assert.equal(u.searchParams.get('category_group_code'), 'CE7');
  });

  await test('돌려주는 칸: 좌표(x,y)는 빼고 https 장소 링크만', async () => {
    const out = await searchNearby({ kw: '순대국', area: '광화문역' }, { key: 'K', fetch: fake(200, { documents: [DOC] }) });
    assert.deepEqual(out.places[0], { id: '123', name: '광화문 순대국', cat: '국밥', dist: 230, addr: '서울 종로구 세종대로 1', phone: '02-000-0000', url: 'https://place.map.kakao.com/123' });
    assert.equal('x' in out.places[0], false);
    assert.equal(trim({ ...DOC, place_url: 'https://evil.example/1' }).url, '');
  });

  await test('이상한 입력은 카카오를 부르기 전에 막는다', async () => {
    const seen = [];
    const call = (d) => searchNearby(d, { key: 'K', fetch: fake(200, { documents: [] }, seen) });
    await assert.rejects(call({ kw: '' , area: 'x' }), { code: 'invalid-argument' });
    await assert.rejects(call({ kw: 'a'.repeat(21), area: 'x' }), { code: 'invalid-argument' });
    await assert.rejects(call({ kw: '국밥', at: { lat: 0, lng: 0 } }), { code: 'invalid-argument' });
    await assert.rejects(call({ kw: '국밥' }), { code: 'invalid-argument' });
    assert.equal(seen.length, 0);
    assert.equal(parseInput({ kw: '국밥', cat: 'DROP', area: '역' }).cat, 'FD6');
  });

  await test('카카오 오류를 앱이 알아들을 코드로 바꾼다', async () => {
    await assert.rejects(searchNearby({ kw: '국밥', area: '역' }, { key: 'K', fetch: fake(429, {}) }), { code: 'resource-exhausted' });
    await assert.rejects(searchNearby({ kw: '국밥', area: '역' }, { key: 'K', fetch: fake(401, {}) }), { code: 'failed-precondition' });
    await assert.rejects(searchNearby({ kw: '국밥', area: '역' }, { key: '', fetch: fake(200, {}) }), { code: 'failed-precondition' });
    await assert.rejects(searchNearby({ kw: '국밥', area: '역' }, { key: 'K', fetch: async () => { throw new Error('net'); } }), { code: 'unavailable' });
  });

  await test('결과를 어디에도 남기지 않는다 (이 파일에 저장·캐시·로그 코드 없음)', async () => {
    const src = require('node:fs').readFileSync(require('node:path').join(__dirname, 'nearby.js'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert.ok(!/console\.|firestore|writeFile|new Map\(|cache/i.test(src));
  });

  console.log(`\n통과 ${n}개`);
})().catch((e) => { console.error(e); process.exit(1); });
