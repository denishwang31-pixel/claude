/* ============================================================
   App Store 6.9인치 스크린샷 만들기 (1320 × 2868, 2026-12-24)

   왜 이렇게 하나
     이 저장소의 작업 환경에서는 아이폰 앱을 띄울 수 없다. 그렇다고 디자인 시안(SVG)으로
     스크린샷을 만들면 실제 화면과 달라 심사 지침 2.3.3(스크린샷은 실제 앱 화면)에 걸린다.
     그래서 **실제 휴대폰에서 찍은 화면**을 받아, 위에 한 줄 설명을 얹은 App Store 규격 이미지로 만든다.
     (안드로이드에서 찍은 것도 된다 — 상태표시줄 모양만 다르다. 가능하면 아이폰 캡처를 쓴다)

   쓰는 법
     1) store-assets/ios/raw/ 에 캡처를 01.png, 02.png … 로 넣는다(세로 화면).
     2) captions.json 에 같은 번호로 큰 글씨·작은 글씨를 적는다.
     3) node store-assets/ios/make-screenshots.cjs <글꼴 폴더>
        글꼴 폴더 = @fontsource/noto-sans-kr 의 files 폴더(npm pack @fontsource/noto-sans-kr 로 받기)
     → store-assets/ios/out/01.png … (1320×2868 PNG, 투명 없음)

   ⚠️ 캡처에 실제 회원 이름·연락처가 보이면 데모 클럽(심사용)으로 찍는다. 저장소는 공개라
      raw/ 와 out/ 은 커밋하지 않는다(.gitignore).
   ============================================================ */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const W = 1320;
const H = 2868;
const DIR = __dirname;

async function main() {
  const fontDir = process.argv[2];
  if (!fontDir || !fs.existsSync(fontDir)) throw new Error('글꼴 폴더(@fontsource/noto-sans-kr/files)를 넘겨 주세요');
  const captions = JSON.parse(fs.readFileSync(path.join(DIR, 'captions.json'), 'utf8'));
  const raws = fs.readdirSync(path.join(DIR, 'raw')).filter((f) => /\.(png|jpe?g)$/i.test(f)).sort();
  if (!raws.length) throw new Error('store-assets/ios/raw/ 에 캡처가 없습니다');
  fs.mkdirSync(path.join(DIR, 'out'), { recursive: true });
  const ff = (w) => `file://${path.join(fontDir, `noto-sans-kr-korean-${w}-normal.woff2`)}`;
  const css = `
    @font-face{font-family:K;font-weight:400;src:url(${ff(400)})}
    @font-face{font-family:K;font-weight:700;src:url(${ff(700)})}
    @font-face{font-family:K;font-weight:800;src:url(${ff(800)})}
    html,body{margin:0;width:${W}px;height:${H}px;overflow:hidden}
    body{background:linear-gradient(180deg,#132A22 0%,#0E6B4F 100%);font-family:K,sans-serif;color:#fff;
         display:flex;flex-direction:column;align-items:center}
    .t{margin-top:150px;font-size:96px;font-weight:800;letter-spacing:-2px;text-align:center;line-height:1.2;padding:0 80px}
    .s{margin-top:28px;font-size:48px;font-weight:400;color:#BFE3D3;text-align:center;line-height:1.35;padding:0 100px}
    .p{margin-top:90px;width:1010px;height:2130px;border-radius:96px;background:#000;padding:26px;box-sizing:border-box;
       box-shadow:0 40px 120px rgba(0,0,0,.45)}
    .p img{width:100%;height:100%;object-fit:cover;object-position:top;border-radius:72px;display:block}`;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  for (const f of raws) {
    const key = f.replace(/\.[^.]+$/, '');
    const c = captions[key] || { title: '', sub: '' };
    const img = fs.readFileSync(path.join(DIR, 'raw', f)).toString('base64');
    const mime = /\.png$/i.test(f) ? 'image/png' : 'image/jpeg';
    const esc = (s) => String(s || '').replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]));
    await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>
      <div class="t">${esc(c.title).replace(/\n/g, '<br>')}</div><div class="s">${esc(c.sub).replace(/\n/g, '<br>')}</div>
      <div class="p"><img src="data:${mime};base64,${img}"></div></body></html>`);
    await page.evaluate(() => document.fonts.ready);
    const out = path.join(DIR, 'out', `${key}.png`);
    await page.screenshot({ path: out, omitBackground: false });
    console.log(`만듦: ${path.relative(process.cwd(), out)} (${W}×${H})`);
  }
  await browser.close();
}

main().catch((e) => { console.error(e.message || e); process.exit(1); });
