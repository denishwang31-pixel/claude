/* scripts/test-*.mjs 를 차례로 돌린다(보안 규칙 검사 test-rules 는 에뮬레이터가 필요해 따로: npm run test:rules) */
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const files = readdirSync(here).filter((f) => /^test-.*\.mjs$/.test(f) && f !== 'test-rules.mjs').sort();
let failed = 0;
for (const f of files) {
  /* src 의 .js 는 ESM 문법이지만 package.json 에 "type":"module" 이 없다(app.config.js·babel 등이 CommonJS).
     node 가 알아서 ESM 으로 다시 읽으며 경고를 내는데, 검사 결과와 무관해 끈다. */
  const r = spawnSync(process.execPath, ['--no-warnings', `${here}/${f}`], { stdio: 'inherit' });
  if (r.status !== 0) failed += 1;
}
if (failed) { console.error(`\n✗ ${failed}개 검사 파일 실패`); process.exit(1); }
console.log(`\n✓ 검사 파일 ${files.length}개 모두 통과`);
