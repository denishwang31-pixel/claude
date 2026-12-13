/* ============================================================
   웹 페이지 만들기 — Firebase Hosting 에 올릴 public/ (Court scripts/build-legal.mjs 와 같은 방식)

     /                홈(앱 소개)
     /privacy         개인정보처리방침      ← 스토어 「개인정보처리방침 URL」
     /terms           이용약관
     /delete-account  계정 삭제 안내 + 요청 폼 ← Google Play 「계정 삭제 URL」
                      폼은 /api/deletion-request (functions deletionRequest) 로 보낸다

   ⚠️ 약관에 [[빈칸]] 이 남아 있으면 만들지 않고 멈춘다(배포 workflow 도 여기서 멈춤).
      빈칸이 남은 법적 문서를 인터넷에 공개하면 안 된다.
      미리 보기만 하려면: node scripts/build-legal.mjs --preview  → public-preview/ (배포되지 않음, '미리 보기' 띠)
   ============================================================ */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TERMS, PRIVACY, pendingBlanks } from '../src/lib/legalText.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const preview = process.argv.includes('--preview');
const OUT = join(ROOT, preview ? 'public-preview' : 'public');

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const page = (title, body) => `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · 우리집 가계부</title>
<style>
  :root { color-scheme: light dark; --bg:#F7F5EF; --fg:#1f2a24; --muted:#5b6b62; --line:#e3ded2; --accent:#0F8A5F; --card:#fff; }
  @media (prefers-color-scheme: dark) { :root { --bg:#141a17; --fg:#e8efe9; --muted:#a3b3aa; --line:#2b3530; --accent:#3ec48f; --card:#1b231f; } }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--bg); color:var(--fg); font:16px/1.75 -apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif; }
  main { max-width: 760px; margin: 0 auto; padding: 28px 16px 64px; }
  h1 { font-size: 22px; margin: 0 0 4px; letter-spacing: -0.02em; }
  nav { margin: 16px 0 28px; display: flex; gap: 8px; flex-wrap: wrap; }
  nav a { display:inline-block; padding:7px 14px; border-radius:999px; border:1px solid var(--line); text-decoration:none; font-size:13px; font-weight:600; color:inherit; }
  pre { white-space: pre-wrap; font: inherit; margin: 0; }
  .card { background:var(--card); border:1px solid var(--line); border-radius:14px; padding:16px; margin-top:16px; }
  label { display:block; font-size:14px; margin:12px 0 4px; }
  input, textarea { width:100%; padding:10px 12px; border:1px solid var(--line); border-radius:10px; font:inherit; background:var(--bg); color:var(--fg); }
  button { margin-top:14px; padding:11px 18px; border:0; border-radius:10px; background:#c0392b; color:#fff; font:inherit; font-weight:700; cursor:pointer; }
  #msg { margin-top:12px; font-weight:600; }
  .preview { background:#b45309; color:#fff; padding:8px 12px; border-radius:8px; font-weight:700; }
  footer { margin-top:40px; font-size:12.5px; opacity:.65; }
</style>
</head>
<body><main>
${preview ? '<p class="preview">미리 보기 — 약관 빈칸이 남아 있어 공개하면 안 되는 페이지입니다</p>' : ''}
<h1>우리집 가계부</h1>
<nav><a href="/">홈</a><a href="/privacy">개인정보처리방침</a><a href="/terms">이용약관</a><a href="/delete-account">계정 삭제</a></nav>
${body}
<footer>우리집 가계부 — 가족이 함께 쓰는 가계부 앱</footer>
</main></body>
</html>
`;

const HOME = `<pre>우리집 가계부는 가족이 함께 쓰는 가계부 앱입니다.

할 수 있는 일
· 카드사·은행 엑셀과 결제 문자로 거래를 한 번에 넣고, 가맹점 이름으로 자동 분류합니다
· 월별·카테고리별 통계와 정기 결제(구독)를 보여 줍니다
· 카테고리별 예산을 정하면 80%·100% 를 넘을 때 알려 줍니다
· 초대 코드로 가족과 같은 가계부를 함께 씁니다
· Face ID·지문으로 앱을 잠글 수 있습니다

아래 링크에서 이용약관과 개인정보처리방침을 확인하실 수 있습니다.</pre>`;

/* 계정 삭제 — ⚠️ 지워지는 것은 개인정보처리방침 3·6항과 같은 말이어야 한다 */
const DELETE = `<pre>우리집 가계부 계정 삭제 안내

1. 앱에서 바로 지우기 (즉시 처리)
   앱 → [더보기] → [내 정보 · 회원 탈퇴]
   본인 확인(이메일 가입은 비밀번호, 카카오·네이버·구글·애플 가입은 그 회사로 다시 로그인) 후
   바로 지워지며 되돌릴 수 없습니다.

지워지는 정보
· 로그인 계정(이메일, 로그인 방법, 회원 식별값)과 이름
· 내 가계부의 거래 내역, 분류 규칙, 예산, 설정, 숨긴 계좌
· 가족 가계부 구성원 정보
  — 가족 가계부를 만든 사람은 가계부를 다른 가족에게 넘기거나, 가계부를 삭제하는 것 중 고릅니다.
· 카카오·네이버·구글로 가입했다면 그쪽 「연결된 서비스」 연결, 애플로 가입했다면 애플 토큰도 함께 철회합니다.

2. 앱을 쓸 수 없을 때 — 아래 양식으로 요청
   본인 확인 후 처리하고 결과를 이메일로 알려 드립니다. 요청 기록은 처리 후 지웁니다.</pre>
<div class="card">
  <form id="f">
    <label for="email">가입한 이메일 (소셜 가입이면 그 계정의 이메일)</label>
    <input id="email" name="email" type="email" required maxlength="320" autocomplete="email">
    <label for="message">로그인 방법·추가 내용 (선택)</label>
    <textarea id="message" name="message" rows="3" maxlength="1000" placeholder="예: 카카오로 가입했습니다"></textarea>
    <button type="submit">삭제 요청 보내기</button>
    <div id="msg" role="status"></div>
  </form>
</div>
<script>
  document.getElementById('f').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('msg');
    msg.textContent = '보내는 중…';
    try {
      const r = await fetch('/api/deletion-request', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: document.getElementById('email').value, message: document.getElementById('message').value }),
      });
      const j = await r.json().catch(() => ({}));
      msg.textContent = j.ok ? '삭제 요청이 접수되었습니다. 본인 확인 후 처리 결과를 이메일로 알려 드립니다.' : (j.error || '요청을 보내지 못했습니다. 잠시 후 다시 시도해 주세요.');
    } catch (err) { msg.textContent = '요청을 보내지 못했습니다. 인터넷 연결을 확인해 주세요.'; }
  });
</script>`;

const blanks = pendingBlanks();
if (blanks.length && !preview) {
  console.error('::error::약관에 아직 채우지 않은 자리가 있습니다:', blanks.join(', '));
  console.error('빈칸이 남은 글을 인터넷에 공개하면 안 됩니다. src/lib/legalText.js 를 먼저 채우세요. (미리 보기: --preview)');
  process.exit(1);
}

mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'index.html'), page('홈', HOME));
writeFileSync(join(OUT, 'privacy.html'), page('개인정보처리방침', `<pre>${esc(PRIVACY)}</pre>`));
writeFileSync(join(OUT, 'terms.html'), page('이용약관', `<pre>${esc(TERMS)}</pre>`));
writeFileSync(join(OUT, 'delete-account.html'), page('계정 삭제', DELETE));
console.log(`웹 페이지를 만들었습니다 — ${OUT.slice(ROOT.length + 1)}/ (index, privacy, terms, delete-account)`);
