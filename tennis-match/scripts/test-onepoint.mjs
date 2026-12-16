/* 원포인트 — 선반·검색·시작 시각 판단 검사 (src/lib/onepoint.js) */
import {
  CATEGORIES, parseYouTubeId, thumbUrl, videoIdOf, parseStartAt, formatStart, catOf, ms,
  buildShelves, searchVideos, highlightParts, addRecent, suggestionsFor, nextInCategory,
  checkDraft, tipDoc, levelLabel, categoryCounts, inCategory, a11yLabel, oembedUrl,
  canManage, canPin, canUpload, legacyMoves, CATEGORY_ICON,
  sourceLabel, ONEPOINT_NOTICE, detailNotice, takedownMailto, withMeta, isVertical, playerBox, visibleTo, canHide,
} from '../src/lib/onepoint.js';
import { contactEmail, TERMS } from '../src/lib/legalText.js';
import { readFileSync } from 'node:fs';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ✗', m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} — 기대 ${JSON.stringify(b)}, 실제 ${JSON.stringify(a)}`);

const ID = 'dQw4w9WgXcQ';
let seq = 0;
const V = (o = {}) => ({ id: `v${++seq}`, title: `영상${seq}`, category: '포핸드', url: `https://youtu.be/${ID}`, note: '', createdAt: seq * 1000, ...o });

console.log('[유튜브 주소]');
eq(parseYouTubeId(`https://youtu.be/${ID}`), ID, '단축 주소');
eq(parseYouTubeId(`https://www.youtube.com/watch?v=${ID}&t=42s`), ID, '일반 주소 + 시각');
eq(parseYouTubeId(`https://m.youtube.com/shorts/${ID}`), ID, '모바일 쇼츠');
eq(parseYouTubeId(`https://www.youtube.com/watch?feature=share&v=${ID}`), ID, 'v 가 뒤에 있어도');
eq(parseYouTubeId(`https://www.youtube.com/live/${ID}?si=x`), ID, '라이브');
eq(parseYouTubeId(`https://www.youtube-nocookie.com/embed/${ID}`), ID, 'nocookie 임베드');
eq(parseYouTubeId(`  https://youtu.be/${ID}  `), ID, '앞뒤 공백');
eq(parseYouTubeId('https://example.com/abc'), null, '유튜브가 아니면 null');
eq(parseYouTubeId('https://vimeo.com/12345678901'), null, '비메오');
eq(parseYouTubeId(''), null, '빈 값');
eq(parseYouTubeId(undefined), null, 'undefined');
eq(thumbUrl(ID), `https://i.ytimg.com/vi/${ID}/hqdefault.jpg`, '썸네일 주소');
eq(thumbUrl(null), null, '아이디 없으면 썸네일 없음');
eq(videoIdOf({ url: `https://youtu.be/${ID}` }), ID, '예전 영상은 주소에서 계산');
eq(videoIdOf({ videoId: 'AAAAAAAAAAA', url: `https://youtu.be/${ID}` }), 'AAAAAAAAAAA', '저장된 아이디 우선');
ok(oembedUrl('https://youtu.be/x?a=1&b=2').includes(encodeURIComponent('https://youtu.be/x?a=1&b=2')), 'oEmbed 주소는 인코딩');

console.log('[시작 시각]');
eq(parseStartAt(null, `https://www.youtube.com/watch?v=${ID}&t=42s`), 42, '?t=42s');
eq(parseStartAt(null, `https://youtu.be/${ID}?t=90`), 90, '?t=90');
eq(parseStartAt(null, `https://youtu.be/${ID}?t=1m30s`), 90, 't=1m30s');
eq(parseStartAt('3분부터 핵심'), 180, '3분부터');
eq(parseStartAt('1분 30초부터'), 90, '1분 30초부터');
eq(parseStartAt('2:05 참고'), 125, '2:05');
eq(parseStartAt('45초부터 보세요'), 45, '45초부터');
eq(parseStartAt('팔꿈치를 보세요'), null, '시각 없음');
eq(parseStartAt(''), null, '빈 메모');
eq(parseStartAt('3분부터', `https://youtu.be/${ID}?t=10`), 10, '주소의 시각이 우선');
eq(formatStart(180), '3:00부터 보기', '3:00 형식');
eq(formatStart(125), '2:05부터 보기', '2:05 형식');

console.log('[영역·시각]');
eq(catOf({ category: '서브' }), '서브', '아는 영역');
eq(catOf({ category: '레슨' }), '기타', '모르는 영역은 기타');
eq(catOf({}), '기타', '영역 없음은 기타');
eq(ms(null), Number.MAX_SAFE_INTEGER, '방금 올린 영상(서버 시각 없음)은 가장 새것');
eq(ms({ toMillis: () => 5 }), 5, 'Timestamp');
eq(ms({ seconds: 2 }), 2000, 'seconds 모양');
eq(ms(7), 7, '숫자');
eq(levelLabel('beginner'), '입문', '수준 이름');
eq(levelLabel('x'), '', '모르는 수준은 빈 칸');

console.log('[선반]');
eq(buildShelves([]).mode, 'empty', '0개 = 빈 상태');
{
  seq = 0;
  const one = buildShelves([V({ category: '백핸드' })]);
  eq(one.mode, 'shelves', '1개여도 선반(시안과 같은 화면)');
  eq(one.newest, [], '영역이 하나뿐이면 새로 올라온 영상 줄은 숨김(같은 줄 두 번)');
  eq(one.byCategory.map((x) => x.category), ['백핸드'], '영역 선반 하나');
  const two = buildShelves([V({ category: '백핸드' }), V({ category: '서브' })]);
  eq(two.newest.length, 2, '영역이 둘이면 새로 올라온 영상 줄이 생김');
}
{
  seq = 0;
  const vids = [
    V({ category: '포핸드', createdAt: 1 }),
    V({ category: '포핸드', createdAt: 9, pinned: false }),
    V({ category: '포핸드', createdAt: 2, pinned: true }),
    V({ category: '서브', createdAt: 5 }),
    V({ category: '레슨', createdAt: 4 }),          // 예전 영역 → 기타
    V({ category: '백핸드', createdAt: 8 }),
    V({ category: '백핸드', createdAt: null }),      // 방금 올림
  ];
  const s = buildShelves(vids, new Set(['v4']));
  eq(s.mode, 'shelves', '6개 이상 = 선반');
  eq(s.newest.length, 6, '새로 올라온 영상 6개');
  eq(s.newest[0].id, 'v7', '방금 올린 영상이 맨 앞');
  eq(s.saved.map((v) => v.id), ['v4'], '저장한 영상');
  eq(s.byCategory.map((x) => x.category), ['포핸드', '백핸드', '서브', '기타'], '영상 없는 영역은 선반째 숨김 · 영역 순서');
  eq(s.byCategory[0].items.map((v) => v.id), ['v3', 'v2', 'v1'], '선반 안: 추천 먼저, 그다음 최신');
  eq(s.byCategory[0].count, 3, '선반 개수');
  eq(s.byCategory[3].items.map((v) => v.id), ['v5'], '모르는 영역은 기타 선반에');
  eq(buildShelves(vids).saved, [], '저장 없으면 빈 선반');
  const many = Array.from({ length: 14 }, (_, i) => V({ category: '발리', createdAt: i }));
  const m = buildShelves(many).byCategory[0];
  eq([m.items.length, m.count], [10, 14], '선반에는 10개까지, 개수는 전체');
  eq(categoryCounts(vids).map((c) => `${c.category}${c.count}`), ['포핸드3', '백핸드2', '서브1', '기타1'], '영역별 개수');
  eq(inCategory(vids, '기타').length, 1, 'inCategory 도 기타 규칙');
}

console.log('[검색]');
{
  seq = 0;
  const vids = [
    V({ title: '한손 백핸드 슬라이스 기초', category: '백핸드', createdAt: 1 }),
    V({ title: '서브 토스', note: '슬라이스 서브 2분부터', category: '서브', createdAt: 2 }),
    V({ title: '스플릿 스텝 타이밍', category: '풋워크', createdAt: 3 }),
    V({ title: '포핸드 궤도', category: '포핸드', createdAt: 4 }),
    V({ title: 'Slice Approach', category: '발리', createdAt: 5 }),
  ];
  eq(searchVideos(vids, '슬라이스').map((v) => v.id), ['v1', 'v2'], '제목이 메모보다 앞');
  eq(searchVideos(vids, '스플릿스텝').map((v) => v.id), ['v3'], '띄어쓰기 무시');
  eq(searchVideos(vids, 'slice').map((v) => v.id), ['v5'], '대소문자 무시');
  eq(searchVideos(vids, '서브').map((v) => v.id), ['v2'], '제목·메모·영역 모두');
  eq(searchVideos(vids, '풋워크').map((v) => v.id), ['v3'], '영역 이름으로도');
  eq(searchVideos(vids, '   '), [], '빈 검색어는 결과 없음');
  eq(searchVideos(vids, '킥서브'), [], '없는 말');
  const tie = [V({ title: '토스 A', createdAt: 1 }), V({ title: '토스 B', createdAt: 2, pinned: true }), V({ title: '토스 C', createdAt: 3 })];
  eq(searchVideos(tie, '토스').map((v) => v.title), ['토스 B', '토스 C', '토스 A'], '같은 점수면 추천 → 최신');
}

console.log('[강조]');
eq(highlightParts('한손 백핸드 슬라이스 기초', '슬라이스'),
  [{ text: '한손 백핸드 ', hit: false }, { text: '슬라이스', hit: true }, { text: ' 기초', hit: false }], '가운데');
eq(highlightParts('Slice slice', 'SLICE').filter((p) => p.hit).length, 2, '대소문자 무시·여러 번');
eq(highlightParts('스플릿 스텝', '스플릿스텝'), [{ text: '스플릿 스텝', hit: false }], '띄어쓰기가 다르면 강조 없음');
eq(highlightParts('abc', ''), [{ text: 'abc', hit: false }], '빈 검색어');
eq(highlightParts('토스', '토스'), [{ text: '토스', hit: true }], '전체가 일치');

console.log('[최근 찾은 말·제안]');
eq(addRecent(['토스', '스핀'], '슬라이스'), ['슬라이스', '토스', '스핀'], '앞에 넣기');
eq(addRecent(['토스', '스핀'], '스 핀'), ['스 핀', '토스'], '겹치면 하나만(띄어쓰기 무시)');
eq(addRecent(['a', 'b', 'c', 'd', 'e'], 'f').length, 5, '5개까지');
eq(addRecent(['a'], '  '), ['a'], '빈 말은 안 넣음');
{
  seq = 0;
  const vids = [V({ category: '서브' }), V({ category: '서브' }), V({ category: '포핸드' })];
  eq(suggestionsFor('킥서브', vids, ['토스', '킥서브', '스핀', '발리', '로브']),
    [{ kind: 'category', category: '서브', count: 2 }, { kind: 'word', word: '토스' }, { kind: 'word', word: '스핀' }, { kind: 'word', word: '발리' }],
    '영역 먼저, 최근 말 3개(지금 검색어 빼고)');
  eq(suggestionsFor('발리 발리', vids, []), [], '영상 없는 영역은 제안 안 함');
}

console.log('[다음 영상]');
{
  seq = 0;
  const a = V({ category: '서브', createdAt: 3 });
  const b = V({ category: '서브', createdAt: 2 });
  const c = V({ category: '서브', createdAt: 1 });
  const d = V({ category: '발리', createdAt: 9 });
  const vids = [a, b, c, d];
  eq(nextInCategory(vids, a).next.id, b.id, '바로 다음');
  eq(nextInCategory(vids, c).next.id, a.id, '끝이면 처음으로');
  eq(nextInCategory(vids, a).others, 2, '같은 영역 다른 영상 수');
  eq(nextInCategory(vids, d).next, null, '혼자면 다음 없음');
  eq(nextInCategory(vids, null).next, null, '영상 없음');
}

console.log('[등록 검사]');
{
  seq = 0;
  const vids = [V({ category: '포핸드' })];
  const base = { url: 'https://youtu.be/AAAAAAAAAAA', title: '제목', category: '서브' };
  eq(checkDraft(base, vids).ok, true, '올바른 주소 + 영역');
  eq(checkDraft({ ...base, title: '  ' }, vids).ok, true, '제목은 안 적어도 된다(원본 제목을 씀)');
  eq(checkDraft({ ...base, category: '' }, vids).ok, false, '영역 없음');
  eq(checkDraft({ ...base, url: 'https://naver.com' }, vids).urlError, true, '주소 틀림');
  eq(checkDraft({ ...base, url: '' }, vids).urlError, false, '빈 주소는 오류 표시 안 함');
  const dup = checkDraft({ ...base, url: `https://www.youtube.com/watch?v=${ID}` }, vids);
  eq([dup.ok, dup.dup && dup.dup.id], [false, 'v1'], '같은 영상은 막음(주소 모양이 달라도)');
  eq(checkDraft({ ...base, url: `https://youtu.be/${ID}` }, vids, 'v1').ok, true, '수정 중인 자기 자신은 중복 아님');
  const d = tipDoc({ ...base, title: ' 제목 ', note: ' 3분부터 ', level: '', pinned: 0 }, 'AAAAAAAAAAA');
  eq(d, { category: '서브', url: 'https://youtu.be/AAAAAAAAAAA', note: '3분부터', videoId: 'AAAAAAAAAAA', pinned: false }, '빈 수준은 적지 않음 · 제목은 저장하지 않음');
  eq(tipDoc({ ...base, level: 'advanced' }, 'x').level, 'advanced', '수준 저장');
  eq(tipDoc({ ...base, level: 'pro' }, 'x').level, undefined, '모르는 수준은 버림');
}

console.log('[권한]');
{
  const mine = { createdBy: 'c1' };
  const other = { createdBy: 'boss' };
  eq(canManage(other, { me: 'boss', isAppAdmin: true }), true, '앱 운영자는 전부');
  eq(canManage(mine, { me: 'c1', isCoach: true }), false, '코치는 자기 영상도 못 건드림(2026-12-16 앱 관리자 전용)');
  eq(canManage(other, { me: 'c1', isCoach: true }), false, '코치는 남의 영상 못 건드림');
  eq(canManage(mine, { me: 'c1', isCoach: false }), false, '승인이 풀린 코치는 못 건드림');
  eq(canManage(mine, { me: null, isAppAdmin: true }), false, '로그인 없음');
  eq(canPin({ isAppAdmin: false }), false, '추천은 앱 운영자만');
  eq(canPin({ isAppAdmin: true }), true, '앱 운영자 추천');
  eq(canUpload({ isCoach: true }), false, '승인 코치도 등록 못 함(앱 관리자 전용)');
  eq(canUpload({}), false, '일반 회원·클럽 운영진은 등록 못 함');
}

console.log('[예전 클럽 영상 옮기기]');
{
  const cur = [{ url: `https://youtu.be/${ID}` }];
  const legacy = [
    { id: 't1', url: `https://www.youtube.com/watch?v=${ID}` },   // 이미 있음
    { id: 't2', url: 'https://youtu.be/BBBBBBBBBBB' },
    { id: 't3', url: 'https://youtu.be/BBBBBBBBBBB' },            // 같은 클럽 안 중복
    { id: 't4', url: 'https://naver.com' },                        // 유튜브 아님
  ];
  const m = legacyMoves(legacy, cur);
  eq(m.copy.map((x) => x.id), ['t2'], '없는 영상만 한 번 옮김');
  eq(m.drop.map((x) => x.id), ['t1', 't3', 't4'], '나머지는 지우기만');
}

console.log('[영역별로 보기 그림]');
{
  let glyphs = null;
  try { glyphs = JSON.parse(readFileSync(new URL('../node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Ionicons.json', import.meta.url), 'utf8')); } catch (e) { glyphs = null; }
  ok(!!glyphs, '아이콘 목록을 읽었다(npm ci 필요)');
  CATEGORIES.forEach((c) => ok(glyphs && CATEGORY_ICON[c] in glyphs, `${c} 그림 '${CATEGORY_ICON[c]}' 이(가) 실제로 있다 — 없으면 「?」로 나온다`));
}

console.log('[읽기 문구]');
eq(a11yLabel({ title: '토스', category: '서브', level: 'beginner' }, true), '토스, 서브, 입문, 봤어요', '제목, 영역, 수준, 봤어요');
eq(a11yLabel({ title: '토스', category: '서브' }, false), '토스, 서브', '없는 것은 빼고');
ok(CATEGORIES.length === 8 && CATEGORIES[CATEGORIES.length - 1] === '기타', '영역 8개, 기타가 끝');


console.log('[앱 사용자 전체가 본다 — 클럽 없어도]');
{
  const rd = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const rules = rd('firestore.rules');
  const block = rules.slice(rules.indexOf('match /onepoint/{videoId}'), rules.indexOf('match /onepointStates'));
  ok(/allow read: if signedIn\(\);/.test(block), '영상 읽기는 로그인만 하면 누구나(클럽 회원 조건 없음)');
  ok(/\n    match \/onepoint\/\{videoId\}/.test(rules), '영상은 클럽 아래가 아니라 최상위 컬렉션(들여쓰기 한 단)');
  const fs = rd('src/lib/firestore.js');
  ok(/export const subOnepoint = \(cb\) =>/.test(fs), '영상 구독은 clubId 를 받지 않는다');
  const scr = rd('src/components/onepoint/OnePointScreen.jsx');
  ok(/subOnepoint\(\(l\)/.test(scr), '화면은 클럽과 상관없이 영상을 구독한다');
  const layout = rd('app/_layout.jsx');
  ok(/!session\.clubId && !session\.skipped/.test(layout), '클럽 없이 「둘러보기」한 사람도 탭 화면에 들어온다');
}


console.log('[용품·코치는 앱 관리자에게만 — 출시 전 정리]');
{
  const rd = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const lv = rd('app/(tabs)/levelup.jsx');
  ok(/isAppAdmin \? LEVELUP_TABS : LEVELUP_TABS\.filter\(\(t\) => t\.key === 'tips'\)/.test(lv), '일반 사용자는 원포인트 칸만');
  ok(/options=\{tabs\}/.test(lv), '윗줄 칸 나누기도 걸러진 목록을 쓴다');
  ok(/tabs\.some\(\(t\) => t\.key === tabState\) \? tabState : 'tips'/.test(lv), '숨긴 칸에 머물러 있지 않는다');
  ok(/onGoCoach=\{isAppAdmin \?/.test(lv) && /onGoGear=\{isAppAdmin \?/.test(lv), '원포인트 안의 코치·용품 다리도 관리자만');
  const op = rd('src/components/onepoint/OnePointScreen.jsx');
  ok(!/onGoCoach\?\.\(\)/.test(op), '코치 줄은 다리가 있을 때만 그린다');
  ok((op.match(/\{!!onGoCoach && <CoachLine/g) || []).length === 2, '영역 목록 두 곳 모두');
  ok(/onGoCoach=\{onGoCoach \?/.test(op), '영상 재생 화면의 [코치 보기]도 숨긴다');
}

console.log('[저작권 표기 · 원본 정보 · 비공개 (2026-12-16)]');
{
  const rd = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  eq(sourceLabel('지스타테니스'), '출처: 지스타테니스 (YouTube)', '출처 표기 모양');
  eq(sourceLabel(''), '출처: YouTube', '채널명을 못 받았을 때');
  ok(ONEPOINT_NOTICE.includes('YouTube 공식 플레이어(API)') && ONEPOINT_NOTICE.includes('즉시 비공개 처리'), '첫 화면 고지 문구');
  eq(detailNotice('A채널'), '출처: A채널 (YouTube) · 본 영상은 YouTube 공식 플레이어로 제공되며, 모든 권리는 원저작자에게 있습니다.', '재생 화면 고지 문구');
  const mail = takedownMailto('a@b.c', { url: `https://youtu.be/${ID}` }, 'A채널');
  ok(mail.startsWith('mailto:a@b.c?subject=') && decodeURIComponent(mail).includes(ID), '게시 중단 요청 메일에 영상 아이디');
  eq(takedownMailto(null, { url: 'x' }), null, '연락처가 없으면 버튼 없음');
  ok(!!contactEmail(), '약관 문의 이메일을 읽는다');
  ok(/제8조의2 \(외부 콘텐츠의 연결\)/.test(TERMS) && /복제하거나\s+서버에 저장하지 않으며/.test(TERMS), '이용약관에 외부 콘텐츠 조항');

  const old = { id: 'o', title: '예전에 적은 제목', url: `https://youtu.be/${ID}`, category: '서브' };
  eq(withMeta(old, { title: '원본 제목', channel: 'A채널' }).title, '원본 제목', '원본 제목이 있으면 그것을 쓴다');
  eq(withMeta(old, null).title, '예전에 적은 제목', '원본을 못 받으면 예전 제목');
  eq(withMeta({ id: 'n', url: `https://youtu.be/${ID}` }, null).title, 'YouTube 영상', '둘 다 없으면 기본 글자');
  eq(withMeta(old, { title: 't', channel: 'A채널' }).channel, 'A채널', '채널명');

  eq(isVertical({ url: `https://youtube.com/shorts/${ID}` }, null), true, '쇼츠 주소는 세로');
  eq(isVertical({ url: `https://youtu.be/${ID}` }, { width: 113, height: 200 }), true, 'oEmbed 세로 크기');
  eq(isVertical({ url: `https://youtu.be/${ID}` }, { width: 200, height: 113 }), false, '가로 영상');
  eq(playerBox(390, 844, false), { width: 390, height: 219 }, '가로 16:9');
  const vb = playerBox(390, 844, true);
  ok(Math.abs(vb.width / vb.height - 9 / 16) < 0.01 && vb.width <= 390 && vb.height <= 844 * 0.62 + 1, '세로 9:16 · 화면 안에 들어감');

  const list = [{ id: 'a' }, { id: 'b', hidden: true }];
  eq(visibleTo(list, false).map((v) => v.id), ['a'], '회원에게 비공개 영상은 안 보인다');
  eq(visibleTo(list, true).map((v) => v.id), ['a', 'b'], '앱 관리자는 비공개도 본다(표시와 함께)');
  eq([canHide({ isAppAdmin: true }), canHide({ isAppAdmin: false, isCoach: true })], [true, false], '비공개 처리는 앱 관리자만');

  const pl = rd('src/components/onepoint/YouTubePlayer.jsx');
  ok(!/modestbranding/.test(pl.replace(/\/\*[\s\S]*?\*\//g, '')), '유튜브 로고를 줄이는 옵션을 쓰지 않는다');
  ok(/iframe_api/.test(pl), '공식 IFrame 플레이어');
  const pm = rd('src/components/onepoint/PlayerModal.jsx');
  ok(/유튜브에서 열기/.test(pm), '유튜브로 이동 버튼 유지');
  ok(/label=\{saved \? '저장됨' : '저장'\}/.test(pm) && !/🔖/.test(pm), '저장 버튼은 그림 + 글자');
  ok(/<SourceLine channel=\{v\.channel\}/.test(pm) && /게시 중단 요청/.test(pm), '재생 화면 출처·고지·게시 중단');
  ok(/allowRotation\(\)/.test(pm) && /lockPortrait\(\)/.test(pm), '재생 화면에서만 회전 허용');
  const parts = rd('src/components/onepoint/parts.jsx');
  ok((parts.match(/<SourceLine channel=\{v\.channel\} \/>/g) || []).length === 2, '카드·줄 모두 출처 표기');
  const fsrc = rd('src/lib/firestore.js');
  ok(/title: deleteField\(\)/.test(fsrc), '수정하면 예전에 적은 제목을 지운다');
  const ori = rd('src/lib/orientation.js');
  ok(/try \{[\s\S]*require\('expo-screen-orientation'\)[\s\S]*\} catch/.test(ori), '회전 모듈이 없는 예전 빌드에서도 죽지 않는다');
  const appj = JSON.parse(rd('app.json')).expo;
  ok(appj.orientation === 'default' && appj.plugins.some((p) => Array.isArray(p) && p[0] === 'expo-screen-orientation'), 'app.json 회전 허용 + 시작 시 세로');
}

console.log('[수익화 정리 — 원포인트 광고 0 · 코치 연결은 중립 한 줄 (2026-12-16)]');
{
  const rd = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const parts = rd('src/components/onepoint/parts.jsx');
  ok(/COACH_LINE_TEXT = '이 기술, 레슨으로 배우고 싶다면'/.test(parts) && /코치 찾기 ›/.test(parts), '코치 연결은 중립 한 줄');
  ok(!/v\.coachName/.test(parts), '카드·줄에 코치 이름(홍보) 없음');
  const pm = rd('src/components/onepoint/PlayerModal.jsx');
  ok(/onGoCoach\(null\)/.test(pm) && !/코치의 메모/.test(pm), '재생 화면은 특정 코치로 보내지 않는다');
  const scr = rd('src/components/onepoint/OnePointScreen.jsx');
  ok(/addOnepoint\(doc, me, null\)/.test(scr), '코치 표시 없이 올린다');
  const rules = rd('firestore.rules');
  const op = rules.slice(rules.indexOf('match /onepoint/{videoId}'), rules.indexOf('match /onepoint/{videoId}') + 2000);
  ok(!/isApprovedCoach\(\)/.test(op.slice(0, op.indexOf('/* 용품'))), '규칙: 원포인트에 코치 쓰기 권한 없음');
  const ads = rd('src/lib/ads.js');
  ok(/export const ADS_ENABLED = false;/.test(ads), '첫 출시는 배너를 끈다(플레이 「광고 포함: 아니요」)');
  ok(/AD_MARK = '광고'/.test(ads), "배너 표기는 한글 「광고」");
  ok(!/>AD</.test(rd('src/components/AdBanner.jsx')), "영문 'AD' 표기 없음");
}

console.log(`\n원포인트 테스트: ${pass} 통과 / ${fail} 실패`);
if (fail) process.exit(1);
