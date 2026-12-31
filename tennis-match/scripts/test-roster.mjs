/* 명단 붙여넣기 등록 검사 (src/lib/rosterImport.js, 2026-12-29) — 이름은 예시(실제 회원 아님) */
import { readFileSync } from 'node:fs';
import { parseRoster, planRoster, sameNameMember, duplicateNames } from '../src/lib/rosterImport.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; console.log('  ✗', m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} — 기대 ${JSON.stringify(b)}, 실제 ${JSON.stringify(a)}`);

console.log('[명단 읽기]');
const e = parseRoster('6시 남(3): 가나, 다라, AB(씨)\n6시 여(2): 마바, 가나\n\n이름만, 줄');
eq(e.map((x) => [x.name, x.gender]), [['가나', 'M'], ['다라', 'M'], ['AB(씨)', 'M'], ['마바', 'F'], ['이름만', ''], ['줄', '']], '성별·쉼표·괄호, 같은 이름은 한 번');

console.log('[계획 — 같은 닉네임은 코트장만 더하고, 비슷한 이름은 알리기만]');
const members = [
  { id: 'u1', name: '가나', venueIds: ['v0'] },              // 앱 가입자 · 다른 코트장
  { id: 'local:1', name: '마바', venueIds: ['v1'] },          // 이미 이 코트장
  { id: 'u2', name: '김다라' },                               // 비슷함(다라 ↔ 김다라)
  { id: 'd1', name: '줄', deleted: true, status: '탈퇴' },   // 나간 사람은 안 본다
  { id: 'x1', name: '쌍둥' }, { id: 'x2', name: '쌍둥' },    // 같은 닉네임 둘
];
const p = planRoster([...e, { name: '쌍둥', gender: 'M' }], members, 'v1');
eq(p.addVenue.map((m) => m.id), ['u1'], '같은 닉네임(앱 가입자 포함) → 코트장만 더함');
eq(p.already.map((m) => m.id), ['local:1'], '이미 그 코트장이면 아무것도 안 함');
eq(p.create.map((c) => c.name), ['다라', 'AB(씨)', '이름만', '줄'], '없는 이름은 새로(나간 사람과 이름 같아도 새로)');
eq(p.check, [{ name: '다라', like: ['김다라'] }], '비슷한 이름은 합치지 않고 확인 목록');
eq(p.dupNames.map((d) => d.name), ['쌍둥'], '같은 닉네임이 둘이면 건너뜀');
ok(p.create.find((c) => c.name === '이름만').genderGuessed === true, '성별 없는 줄은 남(?)으로 표시');
{
  /* 두 번째 코트장 명단 — 첫 번째에서 만든 사람이 다시 나오면 겸소속 */
  const after = [...members, { id: 'local:new', name: '다라', venueIds: ['v1'] }];
  const p2 = planRoster([{ name: '다라', gender: 'M' }], after, 'v2');
  eq([p2.addVenue.map((m) => m.id), p2.create.length], [['local:new'], 0], '다른 시간 명단에 또 있으면 기존 회원에 두 번째 코트장(겸소속)');
}

console.log('[연결]');
const src = readFileSync(new URL('../src/components/RosterImportSheet.jsx', import.meta.url), 'utf8');
ok(/assignVenuesBulk\(clubId, plan\.addVenue\.map\(\(m\) => m\.id\), \[venueId\], 'add'\)/.test(src), '기존 회원은 더하기만(기존 코트장 유지)');
ok(/addMember\(clubId, `local:\$\{rid\(\)\}`/.test(src), '새 사람은 오프라인 회원(나중에 앱 가입자와 합치기 가능)');
ok(/setRosterOpen\(true\)/.test(readFileSync(new URL('../src/components/MembersScreen.jsx', import.meta.url), 'utf8')), '회원 목록 [명단 붙여넣기]');

console.log('[한 명씩 추가 — 같은 이름 막기 (2026-12-31)]');
{
  const ms = [
    { id: 'local:1', name: '가나', venueIds: [] },
    { id: 'u2', name: '다라', nickname: '별명' },
    { id: 'local:3', name: '마바', status: '탈퇴' },
    { id: 'local:4', name: '사아', deleted: true },
    { id: 'local:5', name: '자차', status: '휴면' },
  ];
  eq(sameNameMember(ms, '가나')?.id, 'local:1', '같은 이름이 있으면 그 회원');
  eq(sameNameMember(ms, ' 가 나 ')?.id, 'local:1', '공백 차이도 같은 이름');
  eq(sameNameMember(ms, '별명')?.id, 'u2', '앱 회원의 닉네임과 같아도 막는다');
  eq(sameNameMember(ms, '자차')?.id, 'local:5', '휴면 회원도 같은 사람');
  eq(sameNameMember(ms, '마바'), null, '탈퇴한 회원 이름은 다시 쓸 수 있다');
  eq(sameNameMember(ms, '사아'), null, '삭제된 회원 이름도');
  eq(sameNameMember(ms, '새사람'), null, '없는 이름은 저장');
  eq(sameNameMember(ms, '  '), null, '빈 이름은 판단하지 않는다');
  const dup = duplicateNames([...ms, { id: 'local:9', name: '가나 ' }, { id: 'local:10', name: '마바' }]);
  eq(dup, [{ name: '가나', ids: ['local:1', 'local:9'], offline: 2 }], '이미 생긴 중복 — 탈퇴 회원과는 겹쳐도 안 센다');
  const ms2 = readFileSync(new URL('../src/components/MembersScreen.jsx', import.meta.url), 'utf8');
  ok(/const same = sameNameMember\(members, nm\.name\);\s*if \(same\) \{[\s\S]{0,300}return;/.test(ms2), '추가 버튼은 같은 이름이면 저장 전에 멈춘다');
  ok(/disabled=\{!nm\.name\.trim\(\) \|\| savingNew\}/.test(ms2), '저장 중 두 번 눌러도 한 번만');
}

console.log(`\n명단 등록 테스트: ${pass} 통과 / ${fail} 실패`);
if (fail) process.exit(1);
