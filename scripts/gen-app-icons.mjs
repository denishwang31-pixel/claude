// 앱 아이콘·스플래시 생성기 (외부 이미지 라이브러리 없이 순수 Node)
//
// 하나의 디자인(에메랄드 배경 + 오름차순 막대그래프 + 금색 코인)으로 다음을 모두 생성한다:
//   - assets/            : @capacitor/assets 원본(1024 아이콘, 2732 스플래시)
//   - android/ res/      : 런처 아이콘(레거시·원형·적응형 전경) 전 해상도, 스플래시 전 해상도
//   - ios/ Assets.xcassets: 앱 아이콘(1024, 알파 없음 — App Store 요구), 스플래시
// android/ios 폴더가 없으면(아직 cap add 전) 해당 출력은 건너뛴다.
//
// 실행: node scripts/gen-app-icons.mjs

import { deflateSync } from "zlib";
import { writeFileSync, mkdirSync, existsSync } from "fs";
import { fileURLToPath } from "url";
import path from "path";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

// ── 색상 ───────────────────────────────────────────────────────
const BRAND = [15, 138, 95]; // #0F8A5F
const BRAND_DARK = [9, 61, 44]; // #093D2C
const WHITE = [255, 255, 255];
const COIN = [255, 213, 128];
export const BRAND_HEX = "#0F8A5F";

// ── 초경량 캔버스 (RGBA float) ─────────────────────────────────
function canvas(w, h) {
  return { w, h, buf: new Float32Array(w * h * 4) };
}
function blend(c, x, y, [r, g, b], a) {
  if (x < 0 || y < 0 || x >= c.w || y >= c.h || a <= 0) return;
  const i = (y * c.w + x) * 4;
  const ia = 1 - a;
  c.buf[i] = r * a + c.buf[i] * ia;
  c.buf[i + 1] = g * a + c.buf[i + 1] * ia;
  c.buf[i + 2] = b * a + c.buf[i + 2] * ia;
  c.buf[i + 3] = Math.min(255, a * 255 + c.buf[i + 3] * ia);
}
function roundRect(c, x0, y0, w, h, r, color) {
  const x1 = x0 + w, y1 = y0 + h;
  for (let y = Math.max(0, Math.floor(y0)); y < Math.min(c.h, Math.ceil(y1)); y++) {
    for (let x = Math.max(0, Math.floor(x0)); x < Math.min(c.w, Math.ceil(x1)); x++) {
      let cov = 1;
      const cx = x < x0 + r ? x0 + r : x > x1 - r ? x1 - r : x;
      const cy = y < y0 + r ? y0 + r : y > y1 - r ? y1 - r : y;
      if (cx !== x || cy !== y) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        cov = Math.max(0, Math.min(1, r - d + 0.5));
      }
      blend(c, x, y, color, cov);
    }
  }
}
function disc(c, cx, cy, r, color) {
  for (let y = Math.floor(cy - r); y <= cy + r; y++) {
    for (let x = Math.floor(cx - r); x <= cx + r; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      blend(c, x, y, color, Math.max(0, Math.min(1, r - d + 0.5)));
    }
  }
}
function fill(c, color) {
  roundRect(c, 0, 0, c.w, c.h, 0, color);
}

// ── 로고: 오름차순 막대 3개 + 금색 코인 ──────────────────────────
// scale = 로고 폭(px). 로고 전체 높이도 대략 scale 정도.
function drawLogo(c, cx, cy, scale) {
  const barW = scale * 0.2;
  const gap = scale * 0.1;
  const totalW = barW * 3 + gap * 2;
  const left = cx - totalW / 2;
  const baseY = cy + scale * 0.42;
  const heights = [scale * 0.42, scale * 0.62, scale * 0.84];
  heights.forEach((hh, i) => {
    roundRect(c, left + i * (barW + gap), baseY - hh, barW, hh, barW * 0.28, WHITE);
  });
  const lastX = left + 2 * (barW + gap) + barW / 2;
  disc(c, lastX, baseY - heights[2] - barW * 0.5, barW * 0.42, COIN);
}

// ── 슈퍼샘플링(premultiplied 평균 — 투명 가장자리의 어두운 테두리 방지) ──
function downsample(src, f) {
  const w = Math.round(src.w / f), h = Math.round(src.h / f);
  const out = canvas(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let dy = 0; dy < f; dy++) {
        for (let dx = 0; dx < f; dx++) {
          const i = ((y * f + dy) * src.w + (x * f + dx)) * 4;
          const al = src.buf[i + 3] / 255;
          r += src.buf[i] * al; g += src.buf[i + 1] * al; b += src.buf[i + 2] * al; a += al;
        }
      }
      const o = (y * w + x) * 4;
      if (a > 0) { out.buf[o] = r / a; out.buf[o + 1] = g / a; out.buf[o + 2] = b / a; }
      out.buf[o + 3] = (a / (f * f)) * 255;
    }
  }
  return out;
}
/** size 크기 결과를 ss 배로 그려서 축소 */
function render(size, draw, ss = 4) {
  const big = canvas(size * ss, size * ss);
  draw(big, size * ss);
  return ss > 1 ? downsample(big, ss) : big;
}

// ── PNG 인코딩 (alpha=false 면 RGB, colortype 2) ───────────────
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}
function encodePNG(c, alpha = true) {
  const ch = alpha ? 4 : 3;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(c.w, 0);
  ihdr.writeUInt32BE(c.h, 4);
  ihdr[8] = 8;
  ihdr[9] = alpha ? 6 : 2;
  const stride = c.w * ch + 1;
  const raw = Buffer.alloc(stride * c.h);
  for (let y = 0; y < c.h; y++) {
    raw[y * stride] = 0;
    for (let x = 0; x < c.w; x++) {
      const i = (y * c.w + x) * 4;
      const o = y * stride + 1 + x * ch;
      raw[o] = Math.round(c.buf[i]);
      raw[o + 1] = Math.round(c.buf[i + 1]);
      raw[o + 2] = Math.round(c.buf[i + 2]);
      if (alpha) raw[o + 3] = Math.round(c.buf[i + 3]);
    }
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ── 디자인 변형 ────────────────────────────────────────────────
// 1) 둥근 사각 배경 아이콘 (레거시 런처, assets 원본)
const iconRounded = (size) =>
  render(size, (c, s) => { roundRect(c, 0, 0, s, s, s * 0.225, BRAND); drawLogo(c, s / 2, s / 2, s * 0.605); });
// 2) 원형 아이콘 (Android round)
const iconRound = (size) =>
  render(size, (c, s) => { disc(c, s / 2, s / 2, s / 2, BRAND); drawLogo(c, s / 2, s / 2, s * 0.52); });
// 3) 적응형 아이콘 전경 (투명, 108dp 중 안전영역 66dp 안에 로고)
const iconForeground = (size) => render(size, (c, s) => drawLogo(c, s / 2, s / 2, s * 0.42));
// 4) 꽉 찬 정사각 아이콘 (iOS — 모서리는 OS가 마스킹, 알파 없이 저장)
const iconFull = (size) => render(size, (c, s) => { fill(c, BRAND); drawLogo(c, s / 2, s / 2, s * 0.6); });
// 5) 스플래시 (배경 + 중앙 로고, 슈퍼샘플링 없이)
const splash = (w, h, dark = false) => {
  const c = canvas(w, h);
  fill(c, dark ? BRAND_DARK : BRAND);
  drawLogo(c, w / 2, h / 2, Math.min(w, h) * 0.28);
  return c;
};

// ── 출력 ───────────────────────────────────────────────────────
const out = [];
function write(rel, canvasObj, alpha = true) {
  const file = path.join(ROOT, rel);
  mkdirSync(path.dirname(file), { recursive: true });
  const data = encodePNG(canvasObj, alpha);
  writeFileSync(file, data);
  out.push(`${rel} (${canvasObj.w}x${canvasObj.h}${alpha ? "" : ", RGB"})`);
}

// assets/ 원본 (@capacitor/assets 용)
write("assets/logo.png", iconRounded(1024));
write("assets/icon-only.png", iconRounded(1024));
write("assets/icon-foreground.png", iconForeground(1024));
write("assets/icon-background.png", (() => { const c = canvas(1024, 1024); fill(c, BRAND); return c; })());
write("assets/splash.png", splash(2732, 2732), false);
write("assets/splash-dark.png", splash(2732, 2732, true), false);

// Android
const RES = "android/app/src/main/res";
if (existsSync(path.join(ROOT, RES))) {
  const dens = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
  for (const [d, m] of Object.entries(dens)) {
    write(`${RES}/mipmap-${d}/ic_launcher.png`, iconRounded(Math.round(48 * m)));
    write(`${RES}/mipmap-${d}/ic_launcher_round.png`, iconRound(Math.round(48 * m)));
    write(`${RES}/mipmap-${d}/ic_launcher_foreground.png`, iconForeground(Math.round(108 * m)));
  }
  // 스플래시: 템플릿과 동일한 크기
  const portrait = { mdpi: [320, 480], hdpi: [480, 800], xhdpi: [720, 1280], xxhdpi: [960, 1600], xxxhdpi: [1280, 1920] };
  for (const [d, [w, h]] of Object.entries(portrait)) {
    write(`${RES}/drawable-port-${d}/splash.png`, splash(w, h), false);
    write(`${RES}/drawable-land-${d}/splash.png`, splash(h, w), false);
  }
  write(`${RES}/drawable/splash.png`, splash(480, 320), false);
  // 적응형 아이콘 배경색
  writeFileSync(
    path.join(ROOT, RES, "values/ic_launcher_background.xml"),
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${BRAND_HEX}</color>\n</resources>\n`
  );
  out.push(`${RES}/values/ic_launcher_background.xml (${BRAND_HEX})`);
}

// iOS
const XC = "ios/App/App/Assets.xcassets";
if (existsSync(path.join(ROOT, XC))) {
  write(`${XC}/AppIcon.appiconset/AppIcon-512@2x.png`, iconFull(1024), false);
  for (const f of ["splash-2732x2732.png", "splash-2732x2732-1.png", "splash-2732x2732-2.png"]) {
    write(`${XC}/Splash.imageset/${f}`, splash(2732, 2732), false);
  }
}

for (const l of out) console.log("생성:", l);
console.log(`\n완료: ${out.length}개`);
