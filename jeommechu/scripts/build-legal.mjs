/* 개인정보 처리방침 웹 페이지 만들기
   src/legal.js 의 PRIVACY_TEXT 한 곳만 고치고, 이걸 돌리면 legal/privacy.html 이 따라온다.
   스토어(플레이 콘솔·앱스토어)는 "웹 주소"를 요구하므로, 이 파일을 어딘가 올려야 한다.
   가장 쉬운 길: GitHub Pages, Firebase Hosting, 노션 공개 페이지(내용만 복사).

   ⚠️ 앱 안의 글과 웹의 글이 다르면 심사에서 걸릴 수 있다. 그래서 손으로 쓰지 않고 만든다.
   실행: npm run legal */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PRIVACY_TEXT, LOCATION_TERMS } from '../src/legal.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function page(text) {
const [title, ...rest] = text.split('\n');
const body = rest
  .join('\n')
  .trim()
  .split(/\n\s*\n/)
  .map((block) => {
    const lines = block.split('\n');
    // "제1조 (목적) 본문…" 은 제목과 본문을 나눈다.
    const art = lines[0].match(/^(제\d+조 \([^)]+\))\s*(.*)$/);
    if (art) { lines.shift(); if (art[2]) lines.unshift(art[2]); lines.unshift(art[1]); }
    const head = lines[0].match(/^(\d+\.|제\d+조)/) ? `<h2>${esc(lines.shift())}</h2>` : '';
    if (!lines.length) return head;
    const items = lines.map((l) => `<li>${esc(l.replace(/^·\s*/, ''))}</li>`).join('\n');
    return `${head}\n<ul>\n${items}\n</ul>`;
  })
  .join('\n');
return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title.replace(/ \(시행일.*$/, ''))}</title>
<style>
  :root { color-scheme: light dark; --bg:#F5F0E4; --fg:#2A2118; --sub:#6B5E4E; --line:#E2D9C6; }
  @media (prefers-color-scheme: dark) { :root { --bg:#1D1610; --fg:#F3EADB; --sub:#B8A98F; --line:#3A2F24; } }
  body { margin:0; background:var(--bg); color:var(--fg); font:16px/1.7 -apple-system, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif; }
  main { max-width:640px; margin:0 auto; padding:32px 16px 64px; }
  h1 { font-size:22px; margin:0 0 24px; }
  h2 { font-size:17px; margin:28px 0 8px; padding-top:20px; border-top:1px solid var(--line); }
  ul { margin:0; padding-left:20px; color:var(--sub); }
</style>
</head>
<body>
<main>
<h1>${esc(title)}</h1>
${body}
</main>
</body>
</html>
`;

}

mkdirSync(join(root, 'legal'), { recursive: true });
writeFileSync(join(root, 'legal', 'privacy.html'), page(PRIVACY_TEXT));
writeFileSync(join(root, 'legal', 'location.html'), page(LOCATION_TERMS));
console.log('legal/privacy.html, legal/location.html 만듦');
