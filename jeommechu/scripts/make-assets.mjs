/* 아이콘·스플래시 PNG 를 만든다. 앱의 메추리알(src/components/Egg.js)과 같은 그림이다.
   실행: node scripts/make-assets.mjs   (Playwright 가 필요하다)
   결과물은 assets/ 에 커밋한다 — 빌드 서버에는 Playwright 가 없다. */
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets');
const EGG = 'M68 4 C108 4 132 70 132 112 C132 150 104 172 68 172 C32 172 4 150 4 112 C4 70 28 4 68 4 Z';
// 얼굴 자리(눈썹~입)에는 점을 찍지 않는다. Egg.js 와 같은 규칙.
const onShell = (d) => !(d.x > 34 && d.x < 102 && d.y > 62 && d.y < 124);
function egg() {
  let s = 7; const r = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const dots = Array.from({ length: 60 }, () => ({ x: 8 + r() * 120, y: 8 + r() * 160, r: 1.4 + r() * 2.6, o: 0.25 + r() * 0.35 })).filter(onShell).map((d) => `<circle cx="${d.x}" cy="${d.y}" r="${d.r}" fill="#5A3416" opacity="${d.o}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 136 176" width="100%" height="100%">
  <defs><radialGradient id="g" cx="35%" cy="28%" r="80%"><stop offset="0" stop-color="#FFFDF7"/><stop offset="0.25" stop-color="#FFFDF7"/><stop offset="1" stop-color="#DFC8A2"/></radialGradient>
  <clipPath id="c"><path d="${EGG}"/></clipPath></defs>
  <path d="${EGG}" fill="url(#g)" stroke="#C9AE84" stroke-width="2"/>
  <g clip-path="url(#c)">${dots}</g>
  <rect x="41" y="72" width="15" height="4" rx="2" fill="#2A1D13" transform="rotate(-18 48 74)"/>
  <rect x="80" y="72" width="15" height="4" rx="2" fill="#2A1D13" transform="rotate(18 88 74)"/>
  <ellipse cx="50" cy="92" rx="5" ry="7" fill="#2A1D13"/><ellipse cx="86" cy="92" rx="5" ry="7" fill="#2A1D13"/>
  <circle cx="52" cy="89" r="1.8" fill="#FFFDF7"/><circle cx="88" cy="89" r="1.8" fill="#FFFDF7"/>
  <ellipse cx="68" cy="112" rx="5" ry="3" fill="#2A1D13"/></svg>`;
}
const page = (size, bg, eggH, shadow = true) => `<!doctype html><html><body style="margin:0;width:${size}px;height:${size}px;background:${bg};display:flex;flex-direction:column;align-items:center;justify-content:center">
  <div style="width:${eggH * 136 / 176}px;height:${eggH}px;${shadow ? `filter:drop-shadow(0 ${eggH * 0.04}px ${eggH * 0.06}px rgba(70,40,10,.28))` : ''}">${egg()}</div></body></html>`;

const jobs = [
  ['icon.png', 1024, '#FFC21A', 700],
  ['adaptive-icon.png', 1024, 'transparent', 560],   // 안드로이드가 가장자리를 잘라내므로 가운데 66% 안에
  ['splash-icon.png', 512, 'transparent', 470, false],
  ['favicon.png', 48, '#FFC21A', 40, false],
];
const b = await chromium.launch();
for (const [name, size, bg, eggH, shadow] of jobs) {
  const p = await b.newPage({ viewport: { width: size, height: size } });
  await p.setContent(page(size, bg, eggH, shadow !== false));
  await p.screenshot({ path: path.join(out, name), omitBackground: bg === 'transparent' });
  await p.close();
  console.log('made', name);
}
await b.close();
