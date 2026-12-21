/* 임포트 검증 — "그 파일이 정말 그걸 내보내는가"

   왜 필요한가
     결산 화면이 열자마자 앱이 죽었다. 원인은 Field 를 pickers 에서
     가져온 것이었는데 pickers 에는 Field 가 없다. 그러면 Field 가
     undefined 가 되고, <Field> 를 그리는 순간 React 가 던진다.

     이런 실수는 번들러가 안 잡는다. expo export 는 성공하고, 그 화면을
     실제로 열어야만 터진다. 그래서 여기서 정적으로 검사한다.

   검사 대상은 프로젝트 안의 상대경로 임포트만. node_modules 는 건드리지 않는다. */
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, dirname, resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** 경로 구분자를 슬래시로 통일 — Windows 와 리눅스에서 같은 결과를 내기 위해 */
const slash = (p) => String(p).split('\\').join('/');
const SRC_DIRS = ['src', 'app'];
const EXTS = ['.js', '.jsx', '.mjs'];

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ✗', m); } };

/** 폴더를 훑어 소스 파일 목록을 만든다 */
function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (EXTS.includes(extname(p))) out.push(p);
  }
  return out;
}

/** 상대경로 임포트를 실제 파일로 해석 */
function resolveModule(fromFile, spec) {
  const base = resolve(dirname(fromFile), spec);
  const candidates = [
    base,
    ...EXTS.map((e) => base + e),
    ...EXTS.map((e) => join(base, `index${e}`)),
  ];
  return candidates.find((c) => existsSync(c) && statSync(c).isFile()) || null;
}

/** 그 파일이 내보내는 이름들 */
function exportsOf(file) {
  const src = readFileSync(file, 'utf8');
  const names = new Set();

  // export const A / export async function A / export function* A / export class A
  const DECL = /^\s*export\s+(?:async\s+)?(?:const|let|var|function\s*\*?|class)\s+([A-Za-z_$][\w$]*)/gm;
  for (const m of src.matchAll(DECL)) names.add(m[1]);
  // export { A, B as C }
  for (const m of src.matchAll(/^\s*export\s*\{([^}]*)\}/gm)) {
    m[1].split(',').forEach((part) => {
      const t = part.trim();
      if (!t) return;
      const as = t.split(/\s+as\s+/);
      names.add((as[1] || as[0]).trim());
    });
  }
  // export default
  if (/^\s*export\s+default/m.test(src)) names.add('default');
  // export * from './x' — 재수출은 추적하지 않고 통과시킨다
  const hasStar = /^\s*export\s+\*\s+from/m.test(src);

  return { names, hasStar };
}

/** 그 파일이 가져오는 이름들 (상대경로만) */
function importsOf(file) {
  const src = readFileSync(file, 'utf8');
  const out = [];
  for (const m of src.matchAll(/import\s+([^;]*?)\s+from\s+['"](\.[^'"]+)['"]/g)) {
    const clause = m[1].trim();
    const spec = m[2];
    const named = [];
    let hasDefault = false;

    const braces = clause.match(/\{([^}]*)\}/);
    if (braces) {
      braces[1].split(',').forEach((part) => {
        const t = part.trim();
        if (!t) return;
        named.push(t.split(/\s+as\s+/)[0].trim());
      });
    }
    const beforeBrace = clause.split('{')[0].replace(/,$/, '').trim();
    if (beforeBrace && !beforeBrace.startsWith('*')) hasDefault = true;

    out.push({ spec, named, hasDefault });
  }
  return out;
}

const files = SRC_DIRS.flatMap((d) => walk(join(ROOT, d)));
console.log(`[소스 ${files.length}개 검사]`);

let checked = 0;
for (const file of files) {
  const rel = slash(file.slice(ROOT.length + 1));
  for (const imp of importsOf(file)) {
    const target = resolveModule(file, imp.spec);
    ok(!!target, `${rel}: '${imp.spec}' 를 찾을 수 없습니다`);
    if (!target) continue;

    const { names, hasStar } = exportsOf(target);
    const trel = target.slice(ROOT.length + 1);

    if (imp.hasDefault) {
      ok(names.has('default'), `${rel}: '${imp.spec}' 에 default export 가 없습니다`);
    }
    for (const n of imp.named) {
      checked += 1;
      ok(names.has(n) || hasStar,
        `${rel}: '${n}' 은(는) ${trel} 에 없습니다 — 화면을 열면 앱이 죽습니다`);
    }
  }
}

console.log(`[이름 ${checked}개 대조]`);

/* ---- 두 번째 검사: 임포트하지 않고 쓰는 이름 ----

   normalizeRoundMinutes 를 쓰면서 import 를 빠뜨린 적이 있다. 그러면
   그 화면을 열 때 "... is not defined" 로 죽는다. 첫 번째 검사는
   "가져온 것이 있는가"만 봤지 "쓰는 것을 가져왔는가"는 못 봤다.

   src/lib 이 내보내는 이름들을 모아 두고, 각 파일에서 그 이름을
   쓰는데 어디서도 안 가져왔으면 잡는다. */
const libNames = new Map();   // 이름 → 그 이름을 내보내는 파일
for (const f of walk(join(ROOT, 'src/lib'))) {
  for (const n of exportsOf(f).names) {
    if (n !== 'default' && !libNames.has(n)) libNames.set(n, f.slice(ROOT.length + 1));
  }
}

let scanned = 0;
for (const file of files) {
  /* 라이브러리끼리는 건너뛴다.
     ⚠️ 예전에는 '/src/lib/' 를 그대로 찾았는데, Windows 의 경로 구분자는
     역슬래시라서 이 조건이 영영 거짓이었다. 그래서 리눅스에서는 통과하고
     Windows 에서만 헛경보가 났다 — 라이브러리 파일이 자기 자신이 아닌
     다른 라이브러리의 이름을 쓰는 것처럼 보였기 때문이다.
     경로는 항상 슬래시로 맞춰 놓고 비교한다.

     이 건너뛰기를 없애면 안 된다. 실제로 걸린 예:
       firestore.js 의 subFee(clubId, monthKey, cb) 에서 monthKey 는
       그냥 매개변수 이름인데, scheduleView.js 가 같은 이름의 함수를
       내보내고 있어서 "import 를 빠뜨렸다"로 보인다. 남남이다. */
  if (slash(file).includes('/src/lib/')) continue;
  const rel = slash(file.slice(ROOT.length + 1));
  const raw = readFileSync(file, 'utf8');
  /* 주석과 문자열은 실제 사용이 아니다 — 지우고 본다 */
  const src = raw
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ')
    .replace(/'(?:[^'\\\n]|\\.)*'/g, "''")
    .replace(/"(?:[^"\\\n]|\\.)*"/g, '""');

  /* 이 파일이 이미 알고 있는 이름들 — 가져왔거나, 여기서 선언했거나 */
  const known = knownNamesOf(raw, src);

  for (const [name, from] of libNames) {
    if (known.has(name)) continue;
    // 식별자 단독으로 쓰였는지 (점 뒤에 붙은 속성명은 제외)
    const used = new RegExp(`(^|[^.\\w$])${name}\\s*[(<,);.\\]}]`).test(src);
    if (!used) continue;
    scanned += 1;
    ok(false, `${rel}: '${name}' 를 쓰는데 import 가 없습니다 (${from}) — 화면을 열면 앱이 죽습니다`);
  }
}
console.log('[가져오지 않고 쓰는 이름 검사]');

/* 파일이 이미 아는 이름들을 모은다 — 가져왔거나, 여기서 선언했거나.
   두 검사가 같은 판단을 써야 한다. 따로 두면 한쪽만 고쳐져서
   어긋난다. */
function knownNamesOf(raw, src) {
  const known = new Set();
  for (const m of raw.matchAll(/import\s+([^;]*?)\s+from\s+['"][^'"]+['"]/g)) {
    const braces = m[1].match(/\{([^}]*)\}/);
    if (braces) {
      braces[1].split(',').forEach((part) => {
        const t = part.trim();
        if (t) known.add(t.split(/\s+as\s+/).pop().trim());
      });
    }
    const head = m[1].split('{')[0].replace(/,$/, '').trim();
    if (head) known.add(head.replace(/^\*\s+as\s+/, ''));
  }
  for (const m of src.matchAll(/(?:const|let|var|function\s*\*?|class)\s+([A-Za-z_$][\w$]*)/g)) {
    known.add(m[1]);
  }
  /* 객체 구조분해 — const { a, b } = ... , 함수 파라미터 ({ a, b }) 포함 */
  for (const m of src.matchAll(/\{([^{}]*)\}\s*(?:=[^=>]|=>|\))/g)) {
    m[1].split(',').forEach((part) => {
      const t = part.split(':').pop().split('=')[0].trim().replace(/^\.\.\./, '');
      if (/^[A-Za-z_$][\w$]*$/.test(t)) known.add(t);
    });
  }
  /* 배열 구조분해 — const [a, setA] = useState(...) */
  for (const m of src.matchAll(/(?:const|let|var)\s*\[([^\]]*)\]\s*=/g)) {
    m[1].split(',').forEach((part) => {
      const t = part.split('=')[0].trim().replace(/^\.\.\./, '');
      if (/^[A-Za-z_$][\w$]*$/.test(t)) known.add(t);
    });
  }
  return known;
}

/* ============================================================
   JSX 로 쓰는데 어디서도 안 가져온 컴포넌트

   ⚠️ 이것 때문에 대진 탭이 열리자마자 앱이 꺼졌다. match.jsx 가
      <Icon ... /> 을 쓰는데 Icon 을 import 하지 않았다. 문법은 멀쩡해서
      번들도 되고, 위의 검사도 못 잡았다 — 위 검사는 src/lib 이 내보내는
      이름만 보는데 Icon 은 src/components 에 있기 때문이다.

      게다가 그 줄은 관리자에게만, 그것도 아직 결과가 없는 내 경기가
      있을 때만 그려진다. 조건이 맞는 사람만 앱이 꺼진다.

   그래서 조건을 뒤집는다. "무엇을 가져왔나"가 아니라 **"쓰는 것을
   전부 아는가"** 를 본다. 대문자로 시작하는 JSX 태그는 반드시
   컴포넌트이고, 컴포넌트는 반드시 가져오거나 이 파일에서 선언해야 한다.
   예외가 없는 규칙이라 헛경보가 안 난다.
   ============================================================ */
let jsxChecked = 0;
for (const file of files) {
  const rel = slash(file.slice(ROOT.length + 1));
  const raw = readFileSync(file, 'utf8');
  const src = raw
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ')
    .replace(/'(?:[^'\\\n]|\\.)*'/g, "''")
    .replace(/"(?:[^"\\\n]|\\.)*"/g, '""');
  const known = knownNamesOf(raw, src);

  /* 대문자로 시작하는 여는 태그만. <View>, </View>, <> 는 해당 없다.
     <Foo.Bar> 는 Foo 만 있으면 된다 — 뒤는 속성이다. */
  const seen = new Set();
  for (const m of src.matchAll(/<([A-Z][\w$]*)(?:\.[\w$]+)*[\s/>]/g)) seen.add(m[1]);
  for (const name of seen) {
    if (known.has(name)) continue;
    jsxChecked += 1;
    ok(false, `${rel}: <${name}> 을 쓰는데 어디서도 가져오지 않았습니다 — 그 화면을 열면 앱이 꺼집니다`);
  }
}
console.log('[JSX 로 쓰는 컴포넌트를 다 가져왔는지 검사]');

/* ============================================================
   선언 전에 쓰는 값 — 화면이 열리자마자 죽는다

   const 는 선언 줄보다 먼저 읽으면 예외를 던진다(TDZ). 화면 그리는
   중에 그런 일이 생기면 그 탭은 열리는 즉시 앱이 죽는다.

   실제로 겪었다: drawDiff 의 useMemo 가 matches 를 읽는데, matches 는
   그보다 100줄 아래 "화면" 구역에서 선언돼 있었다. 번들 빌드도,
   임포트 검사도 이걸 못 잡는다 — 문법은 멀쩡하기 때문이다.

   여기서는 훅의 의존성 배열만 본다. 의존성 배열은 화면을 그릴 때마다
   반드시 평가되므로, 거기 적힌 이름이 아직 선언되지 않았다면 100%
   버그다. (콜백 "안"에서 쓰는 것은 나중에 실행되므로 정상일 수 있어
   건드리지 않는다 — 헛경보를 만들지 않기 위해서다)
   ============================================================ */
/* 주석과 문자열 속 글자는 코드가 아니다. 지워야 괄호 세기가 맞는다.
   줄 번호는 그대로 세야 하므로 줄바꿈만 남기고 공백으로 바꾼다. */
function blankNonCode(raw) {
  const out = raw.split('');
  let i = 0;
  const blank = (from, to) => {
    for (let k = from; k < to && k < out.length; k += 1) {
      if (out[k] !== '\n') out[k] = ' ';
    }
  };
  while (i < raw.length) {
    const c = raw[i];
    const next = raw[i + 1];
    if (c === '/' && next === '*') {
      const end = raw.indexOf('*/', i + 2);
      const stop = end === -1 ? raw.length : end + 2;
      blank(i, stop); i = stop; continue;
    }
    if (c === '/' && next === '/') {
      let end = raw.indexOf('\n', i);
      if (end === -1) end = raw.length;
      blank(i, end); i = end; continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      let k = i + 1;
      while (k < raw.length) {
        if (raw[k] === '\\') { k += 2; continue; }
        if (raw[k] === c) break;
        k += 1;
      }
      blank(i, k + 1); i = k + 1; continue;
    }
    i += 1;
  }
  return out.join('');
}

console.log('[클럽에 들어간 뒤 세션을 갱신하는지 검사]');
/* ============================================================
   ⚠️ 이것 때문에 클럽을 만든 사람이 갇혔다.

   라우팅 가드(_layout.jsx)는 session.clubId 를 보고 "클럽이 없으면
   온보딩으로" 되돌린다. session 은 로그인 상태가 바뀔 때만 새로 읽는다.
   그래서 클럽에 들어간 뒤 router.replace('/(tabs)') 만 하면, 가드가
   여전히 clubId=null 을 보고 **온보딩으로 도로 보낸다**.

   화면은 그대로인 것처럼 보이고, 온보딩이 스택의 유일한 화면이라
   뒤로가기를 누르면 앱이 꺼진다. 나갈 길이 아예 없다.

   linkUserToClub 을 부른 곳은 반드시 switchClub 도 불러야 한다.
   ============================================================ */
{
  const rel = 'app/onboarding.jsx';
  const src = readFileSync(resolve(ROOT, rel), 'utf8');
  const links = (src.match(/(?:linkUserToClub|moveToClub)\(/g) || []).length;   // 2026-12-21: moveToClub = linkUserToClub + 이전 클럽 정리
  const switches = (src.match(/switchClub\(/g) || []).length;
  ok(links > 0, `${rel}: 클럽에 넣는 곳이 있다 (${links}곳)`);
  ok(switches >= links,
    `${rel}: 클럽에 넣은 뒤 switchClub 을 부른다 (넣기 ${links}곳 / 갱신 ${switches}곳)`
    + ' — 빠지면 온보딩에 갇혀 뒤로가기로 앱이 꺼집니다');
  ok(/const \{ switchClub[ ,}]/.test(src) && /= useApp\(\)/.test(src),
    `${rel}: switchClub 을 앱 상태에서 가져온다`);
  /* 「나중에」도 같은 함정 — 둘러보기로 바꾸지 않으면 가드가 온보딩으로 되돌린다(2026-10-02) */
  ok(/markSkipped \} = useApp\(\)/.test(src) && /markSkipped\?\.\(\)/.test(src),
    `${rel}: 클럽 없이 가입하면 markSkipped 로 앱 상태를 바꾼다`);
}

console.log('[선언 전에 쓰는 값 검사]');
for (const file of files) {
  const rel = slash(file.slice(ROOT.length + 1));
  const src = blankNonCode(readFileSync(file, 'utf8'));
  const lineOf = (idx) => src.slice(0, idx).split('\n').length; // 1부터

  /* 한 파일 안에 컴포넌트가 여럿이면 같은 이름이 서로 다른 것을 뜻한다.
     (MatchList 의 매개변수 items 와 ClubMatchScreen 의 상태 items 는 남남)
     그래서 이름을 파일 단위로 모으면 헛경보가 난다. 맨 바깥 함수마다
     구역을 나누고, 같은 구역 안에서만 선언/사용을 견준다. */
  const lineStart = [0];
  for (let k = 0; k < src.length; k += 1) if (src[k] === '\n') lineStart.push(k + 1);
  const spans = [];
  lineStart.forEach((s) => {
    if (!/^(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\b|const\s+[A-Za-z_$][\w$]*\s*=)/
      .test(src.slice(s, s + 80))) return;
    const brace = src.indexOf('{', s);
    if (brace === -1) return;
    let d = 0;
    for (let k = brace; k < src.length; k += 1) {
      if (src[k] === '{') d += 1;
      else if (src[k] === '}') {
        d -= 1;
        if (d === 0) { spans.push([s, k]); return; }
      }
    }
  });
  const spanOf = (idx) => spans.find(([s, e]) => idx >= s && idx <= e) || null;

  /* 중괄호 깊이 — 어느 위치가 "함수 본문 바로 그 자리"인지 알기 위해서다.
     안쪽 함수(gen 안의 const matches 같은 것)는 다른 변수이므로 섞으면
     진짜 문제를 가린다. 그래서 본문 첫 단계에 있는 것만 센다. */
  const depth = new Int32Array(src.length + 1);
  let dcur = 0;
  for (let k = 0; k < src.length; k += 1) {
    depth[k] = dcur;
    if (src[k] === '{') dcur += 1;
    else if (src[k] === '}') dcur -= 1;
  }
  depth[src.length] = dcur;
  const bodyDepth = new Map();   // 구역 시작 → 본문 첫 단계 깊이
  spans.forEach(([s]) => {
    const brace = src.indexOf('{', s);
    if (brace !== -1) bodyDepth.set(s, depth[brace] + 1);
  });

  /* 구역별로: const/let 으로 선언된 이름 → 선언된 줄 번호.
     const x = ... 뿐 아니라 const { a } = ... / const [a, b] = ... 도 본다. */
  const declOf = new Map();      // 구역 시작 위치 → Map(이름 → 줄)
  src.split('\n').forEach((line, i) => {
    const m = /^\s*(?:const|let)\s+(?:([A-Za-z_$][\w$]*)|[[{]([^\]}]*)[\]}])\s*=/.exec(line);
    if (!m) return;
    const span = spanOf(lineStart[i]);
    if (!span) return;                         // 모듈 맨 바깥 선언은 대상이 아니다
    const at = lineStart[i] + (line.length - line.trimStart().length);
    if (depth[at] !== bodyDepth.get(span[0])) return;   // 안쪽 함수의 지역 변수
    const key = span[0];
    if (!declOf.has(key)) declOf.set(key, new Map());
    const map = declOf.get(key);
    const names = m[1] ? [m[1]] : m[2].split(',').map((s) => {
      const t = s.trim();
      return /([A-Za-z_$][\w$]*)\s*$/.exec(t.split(':').pop().split('=')[0])?.[1];
    });
    names.filter(Boolean).forEach((n) => { if (!map.has(n)) map.set(n, i + 1); });
  });

  /* 훅 호출을 찾아 괄호를 세어 끝을 잡고, 그 안 맨 뒤의 [ ... ] 를
     의존성 배열로 본다. 배열이 어느 줄에 적혔든 상관없이 잡힌다. */
  const hook = /\buse(?:Memo|Callback|Effect|LayoutEffect)\s*\(/g;
  let h;
  while ((h = hook.exec(src)) !== null) {
    const start = h.index;
    const open = h.index + h[0].length - 1;
    let bal = 0;
    let end = -1;
    const tops = [];            // 인자 단계에 바로 놓인 [ ... ] 들
    let arrOpen = -1;
    for (let k = open; k < src.length; k += 1) {
      const c = src[k];
      if (c === '(' || c === '{') bal += 1;
      else if (c === ')' || c === '}') {
        bal -= 1;
        if (bal === 0) { end = k; break; }
      } else if (c === '[') {
        if (bal === 1 && arrOpen === -1) arrOpen = k;
        bal += 1;
      } else if (c === ']') {
        bal -= 1;
        if (bal === 1 && arrOpen !== -1) { tops.push([arrOpen, k]); arrOpen = -1; }
      }
    }
    if (end === -1 || !tops.length) continue;   // 못 닫았으면 조용히 넘어간다
    const [a, b] = tops[tops.length - 1];
    if (b > end) continue;
    const span = spanOf(start);
    if (!span) continue;
    if (depth[start] !== bodyDepth.get(span[0])) continue;  // 안쪽 함수 속 훅은 대상 아님
    const declLine = declOf.get(span[0]);
    if (!declLine) continue;
    const hookLine = lineOf(start);

    /* 의존성 배열을 최상위 쉼표로 끊고, 각 조각의 첫 이름만 본다.
       meeting?.matches 면 meeting 이 읽히는 이름이다. */
    const inner = src.slice(a + 1, b);
    let d = 0;
    let buf = '';
    const parts = [];
    for (const c of inner) {
      if ('([{'.includes(c)) d += 1;
      else if (')]}'.includes(c)) d -= 1;
      if (c === ',' && d === 0) { parts.push(buf); buf = ''; continue; }
      buf += c;
    }
    parts.push(buf);

    parts.forEach((partRaw) => {
      const name = /^([A-Za-z_$][\w$]*)/.exec(partRaw.trim())?.[1];
      if (!name || !declLine.has(name)) return;   // 이 파일 밖에서 온 이름
      scanned += 1;
      ok(declLine.get(name) < hookLine,
        `${rel}:${hookLine} — '${name}' 을 선언(${declLine.get(name)}줄)보다 먼저 씁니다. `
        + '화면을 열면 그 자리에서 앱이 죽습니다');
    });
  }
}

/* ============================================================
   app.json 이 가리키는 파일이 실제로 있는가

   왜 필요한가
     `googleServicesFile` 처럼 app.json 이 파일 경로를 가리키는 항목은,
     그 파일이 없으면 **빌드가 깨진다.** 그런데 그 사실을 EAS 서버에서
     20분 기다린 끝에 알게 된다. 여기서 1초 만에 잡는다.

     실제로 위험한 조합이 있었다: FCM 을 붙이려고 app.json 에 줄만 먼저
     넣고 google-services.json 은 나중에 받으려던 순간이다.
   ============================================================ */
console.log('[app.json 이 가리키는 파일 검사]');
{
  const appJson = JSON.parse(readFileSync(join(ROOT, 'app.json'), 'utf8'));
  const e = appJson.expo || {};
  const paths = [
    ['icon', e.icon],
    ['splash.image', e.splash?.image],
    ['android.googleServicesFile', e.android?.googleServicesFile],
    ['android.adaptiveIcon.foregroundImage', e.android?.adaptiveIcon?.foregroundImage],
    ['ios.googleServicesFile', e.ios?.googleServicesFile],
    ['web.favicon', e.web?.favicon],
  ].filter(([, v]) => typeof v === 'string' && v.startsWith('.'));

  for (const [key, rel] of paths) {
    scanned += 1;
    ok(existsSync(resolve(ROOT, rel)),
      `app.json 의 ${key} 가 '${rel}' 를 가리키는데 그 파일이 없습니다 — 빌드가 깨집니다`);
  }
}

/* ============================================================
   비밀 키가 저장소 안에 있는가

   왜 이름이 아니라 내용을 보나
     서비스 계정 키(.gitignore 로 막아 둔 것)는 이름을 아무렇게나 바꿔서
     넣을 수 있다. `key.json`, `firebase.json` 처럼 두면 이름 규칙은
     그대로 통과한다. 그러면 커밋되고, 한 번 올라간 비밀은 지워도
     기록에 남는다.

     이 키 하나로 Firestore 전체를 읽고 쓸 수 있다. 보안 규칙도 우회한다.
     그래서 이름이 아니라 파일 안의 표식으로 찾는다.
   ============================================================ */
/* ---------------- 아이콘 이름이 실제로 있는가 ----------------
   Icon 은 표(MAP)에 없는 이름을 Ionicons 에 그대로 넘긴다. 그 이름이
   Ionicons 에도 없으면 **에러 없이 「?」 상자**가 그려진다. 실제로 홈의
   「입금 대사」가 그렇게 「?」로 나오고 있었는데, 아무 검사에도 안
   걸렸다 — 앱은 멀쩡히 돌고 화면만 이상하다.

   그래서 앱이 아이콘 이름으로 쓰는 값을 모아 전부 대조한다.
     · <Icon name="..."> 로 적힌 이름
     · 하단 탭의 icon('x') — x 와 xActive 둘 다
     · 홈 타일(MANAGE·QUICK)의 첫 칸, 더보기 메뉴 줄의 둘째 칸
   (값이 계산되는 자리는 이렇게 자리를 알고 있는 것만 본다.) */
console.log('[아이콘 이름이 실제로 있는지 검사]');
{
  const glyphPath = join(ROOT, 'node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Ionicons.json');
  let glyphs = null;
  try { glyphs = JSON.parse(readFileSync(glyphPath, 'utf8')); } catch (e) { glyphs = null; }
  if (!glyphs) {
    /* ⚠️ 목록을 못 읽었다고 조용히 통과시키지 않는다. 검사가 안 돈 것을
          통과로 보이게 하면, 그게 이 검사를 만든 이유와 똑같은 사고다. */
    ok(false, `아이콘 목록을 읽지 못했습니다(${glyphPath}) — npm ci 를 먼저 하세요`);
  } else {
    const iconSrc = readFileSync(join(ROOT, 'src/components/Icon.jsx'), 'utf8');
    const mapBody = iconSrc.slice(iconSrc.indexOf('const MAP = {'), iconSrc.indexOf('};', iconSrc.indexOf('const MAP = {')));
    const MAPKEYS = new Map([...mapBody.matchAll(/^\s*([A-Za-z]+):\s*'([^']+)'/gm)].map((m) => [m[1], m[2]]));
    const resolves = (n) => (MAPKEYS.has(n) ? MAPKEYS.get(n) in glyphs : n in glyphs);

    MAPKEYS.forEach((g, k) => ok(g in glyphs, `아이콘 표 ${k} → '${g}' 은(는) Ionicons 에 없습니다 — 「?」로 나옵니다`));

    const used = [];                       // [이름, 어디서]
    const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
    for (const file of [...walk(join(ROOT, 'app')), ...walk(join(ROOT, 'src'))]) {
      const rel = file.slice(ROOT.length + 1);
      const src = readFileSync(file, 'utf8');
      for (const m of src.matchAll(/<Icon\s+name=(?:"([^"]+)"|\{'([^']+)'\})/g)) used.push([m[1] || m[2], rel]);
    }
    const tabs = read('app/(tabs)/_layout.jsx');
    for (const m of tabs.matchAll(/icon\('([a-zA-Z]+)'\)/g)) {
      used.push([m[1], '하단 탭'], [`${m[1]}Active`, '하단 탭(선택됨)']);
    }
    const home = read('app/(tabs)/index.jsx');
    for (const name of ['MANAGE', 'QUICK']) {
      const at = home.indexOf(`const ${name} = [`);
      const body = home.slice(at, home.indexOf('];', at));
      for (const m of body.matchAll(/\[\s*'([a-z]+)'/g)) used.push([m[1], `홈 ${name}`]);
    }
    const more = read('app/(tabs)/more.jsx');
    for (const m of more.matchAll(/\[\s*'[a-z]+',\s*'([a-zA-Z-]+)',\s*SCREEN\./g)) used.push([m[1], '더보기 메뉴']);

    ok(used.length > 20, `모은 아이콘 이름이 너무 적습니다(${used.length}) — 모으는 방식이 깨졌을 수 있습니다`);
    for (const [n, where] of used) {
      ok(resolves(n), `${where}: 아이콘 '${n}' 이(가) 없습니다 — 화면에 「?」로 나옵니다`);
    }
  }
}

console.log('[비밀 키가 섞여 들어갔는지 검사]');
{
  const SKIP = new Set(['node_modules', '.git', '.expo', 'dist', 'android', 'ios']);
  const suspects = [];
  const sweep = (dir) => {
    for (const name of readdirSync(dir)) {
      if (SKIP.has(name)) continue;
      const full = join(dir, name);
      if (statSync(full).isDirectory()) { sweep(full); continue; }
      if (extname(full) !== '.json') continue;
      let body;
      try { body = readFileSync(full, 'utf8'); } catch (e) { continue; }
      /* 구글 서비스 계정 키의 확실한 표식 두 가지 */
      if (body.includes('"type"') && body.includes('service_account')) {
        suspects.push(slash(full.slice(ROOT.length + 1)));
      } else if (body.includes('-----BEGIN PRIVATE KEY-----')) {
        suspects.push(slash(full.slice(ROOT.length + 1)));
      }
    }
  };
  sweep(ROOT);

  scanned += 1;
  ok(suspects.length === 0,
    `서비스 계정 키로 보이는 파일이 저장소 안에 있습니다: ${suspects.join(', ')}\n`
    + '      이 키 하나로 Firestore 전체를 읽고 쓸 수 있습니다(보안 규칙도 우회).\n'
    + '      커밋하지 말고 프로젝트 밖으로 옮기세요. 이미 커밋했다면 키를 폐기하고 새로 발급하세요.');
}

console.log('[Expo SDK 54 — 업그레이드 때 바뀐 것들이 되돌아가지 않게]');
{
  /* Play 스토어는 2026-08-31 부터 새 앱에 Android 16(API 36) 대상을 요구한다 → SDK 54(2026-10-02 올림) */
  const pkg = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8'));
  ok(/^~?54\./.test(pkg.dependencies.expo), 'expo 는 SDK 54 (API 36 대상)');
  for (const f of ['src/lib/authStorage.js', 'src/lib/deviceStore.js']) {
    const src = readFileSync(resolve(ROOT, f), 'utf8');
    ok(/import\('expo-file-system\/legacy'\)/.test(src) && !/import\('expo-file-system'\)/.test(src),
      `${f}: expo-file-system/legacy 를 쓴다 — 새 API 에는 documentDirectory 가 없어 로그인이 조용히 안 남는다`);
  }
  const metro = readFileSync(resolve(ROOT, 'metro.config.js'), 'utf8');
  ok(/unstable_enablePackageExports = false/.test(metro), 'metro: package exports 끔 — Firebase JS SDK 가 두 벌로 들어오지 않게');
  const babel = readFileSync(resolve(ROOT, 'babel.config.js'), 'utf8');
  ok(!/reanimated\/plugin/.test(babel.replace(/\/\*[\s\S]*?\*\//g, '')), 'babel: worklets 플러그인은 preset 이 붙인다(두 번 붙이지 않는다)');
  for (const dep of ['@expo/vector-icons', 'expo-file-system', 'expo-font', 'react-native-worklets']) {
    ok(!!pkg.dependencies[dep], `${dep} 를 직접 의존성으로 둔다(SDK 54 는 expo 가 대신 깔아 주지 않거나 버전이 갈린다)`);
  }
  const appj = JSON.parse(readFileSync(resolve(ROOT, 'app.json'), 'utf8')).expo;
  ok(appj.version !== '0.3.0' && appj.runtimeVersion?.policy === 'appVersion',
    'SDK 54 코드는 0.3.0(SDK 51) 앱에 OTA 로 나가면 안 된다 — 버전(=runtimeVersion)을 올려 둔다');
}

console.log('[화면 오류를 잡아 기록한다 — 하얀 화면 대신 안내]');
{
  const { crashPayload } = await import('../src/lib/crashReport.js');
  const p = crashPayload({ message: 'x'.repeat(500) + ' denis.hwang31@gmail.com', stack: 'at A\n'.repeat(1000) }, { uid: 'u1', where: 'boundary', path: '/(tabs)/more', app: { version: '1.0.0' } });
  ok(p.message.length <= 400 && p.stack.length <= 2000, '문구·스택은 규칙의 길이 안으로 자른다');
  const q = crashPayload({ message: 'fail for denis.hwang31@gmail.com' });
  ok(!q.message.includes('denis.hwang31@') && q.message.includes('de***@gmail.com'), '이메일은 가린다');
  ok(Object.keys(p).sort().join() === 'app,message,path,stack,uid,where', '규칙이 허용하는 칸만(at 은 보낼 때 붙임)');
  const lay = readFileSync(resolve(ROOT, 'app/_layout.jsx'), 'utf8');
  ok(/export function ErrorBoundary\(\{ error, retry \}\)/.test(lay) && /reportCrash\(error/.test(lay), '루트에 ErrorBoundary — 오류를 기록하고 [다시 시도]를 준다');
  ok(/installCrashHandler\(\)/.test(lay), '화면 밖 치명적 오류도 기록');
  const rules = readFileSync(resolve(ROOT, 'firestore.rules'), 'utf8');
  ok(/match \/clientErrors\/\{id\}/.test(rules) && /request\.resource\.data\.uid == request\.auth\.uid/.test(rules), '규칙: 자기 uid 로만 남긴다');
}

console.log(`\n임포트 검증: ${pass} 통과 / ${fail} 실패`);
if (fail) process.exit(1);
