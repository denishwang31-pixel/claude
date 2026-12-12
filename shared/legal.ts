/**
 * 개인정보처리방침 · 이용약관 — 앱 화면(React)과 서버 웹 페이지(/privacy, /terms)가 같은 내용을 쓴다.
 *
 * ⚠️ 출시 전 운영자가 채울 빈칸: LEGAL_INFO 의 값이 비어 있으면 화면에 "＿＿＿＿" 로 표시된다.
 *    (운영자 이름·연락처·호스팅 업체·서버 리전·시행일)
 * 내용을 크게 바꾸면 LEGAL_VERSION 을 올린다 → 새 버전 동의 시점이 users.termsVersion 에 기록된다.
 */

export const LEGAL_VERSION = "1";

export const LEGAL_INFO = {
  /** 서비스 운영자(개인 또는 사업자) 이름 */
  operatorName: "",
  /** 개인정보 보호책임자 / 문의 이메일 */
  contactEmail: "",
  /** 서버·DB 호스팅 업체 (예: Render, Neon) */
  hostingProvider: "",
  /** 서버·DB 가 위치한 리전 (예: 싱가포르, 미국 오레곤) */
  serverRegion: "",
  /** 시행일 (예: 2027년 1월 1일) */
  effectiveDate: "",
};

export const BLANK = "＿＿＿＿";

export type LegalBlock = string | string[];
export interface LegalSection {
  heading: string;
  body: LegalBlock[];
}
export interface LegalDoc {
  slug: "privacy" | "terms";
  title: string;
  intro: string;
  sections: LegalSection[];
}

/** {operatorName} 같은 자리표시자를 LEGAL_INFO 값(비어 있으면 BLANK)으로 치환 */
export function fillLegal(text: string): string {
  return text.replace(/\{(\w+)\}/g, (m, key: string) => {
    if (!(key in LEGAL_INFO)) return m;
    const v = (LEGAL_INFO as Record<string, string>)[key];
    return v && v.trim() ? v : BLANK;
  });
}

export const PRIVACY_POLICY: LegalDoc = {
  slug: "privacy",
  title: "개인정보처리방침",
  intro:
    "{operatorName}(이하 '운영자')는 「우리집 가계부」(이하 '서비스') 이용자의 개인정보를 소중히 여기며, " +
    "「개인정보 보호법」 등 관련 법령을 지킵니다. 이 방침은 서비스가 어떤 정보를 왜 수집하고, " +
    "어떻게 보관·파기하는지 알려드립니다.",
  sections: [
    {
      heading: "1. 수집하는 개인정보 항목",
      body: [
        "서비스는 아래 정보를 수집합니다.",
        [
          "이메일 회원가입: 이메일 주소, 비밀번호(복원할 수 없는 일방향 암호화 값으로만 저장), 이름(선택)",
          "소셜 로그인(카카오·네이버·구글·애플): 각 제공자가 주는 회원 식별자, 이름 또는 닉네임, 이메일 주소(제공에 동의한 경우)",
          "애플 로그인: 탈퇴 시 애플 계정 연결을 끊기 위한 토큰(암호화하여 저장)",
          "이용자가 직접 입력·업로드한 가계부 정보: 거래 일자, 금액, 가맹점·적요, 카테고리, 메모, 결제수단·계좌명, 사용자 표시, 분류 규칙, 예산, 화면 설정, 숨긴 계좌",
          "가족 공유를 쓰는 경우: 그룹 이름, 초대 코드, 그룹 구성원 목록",
          "자동 생성 정보: 로그인 상태 유지를 위한 세션 쿠키, 최근 로그인 일시",
        ],
        "카드사 엑셀 파일과 결제 문자는 이용자의 기기 안에서 분석되며, 원본 파일·문자 전체는 서버로 보내지 않습니다. 분석 결과인 거래 항목만 저장됩니다.",
        "앱 잠금에 쓰이는 지문·얼굴 정보는 휴대폰 운영체제가 처리하며, 서비스는 생체 정보를 받거나 저장하지 않습니다.",
      ],
    },
    {
      heading: "2. 개인정보의 이용 목적",
      body: [
        [
          "회원 식별, 로그인 및 계정 관리",
          "가계부 기록·분류·통계·예산 알림 등 서비스 기능 제공",
          "가족 그룹 내 가계부 공유(이용자가 그룹에 참여한 경우에 한함)",
          "부정 이용 방지, 장애 대응, 문의 응대",
        ],
        "수집한 정보를 광고나 마케팅에 쓰지 않습니다.",
      ],
    },
    {
      heading: "3. 보유 및 이용 기간",
      body: [
        [
          "회원 정보와 가계부 정보: 회원 탈퇴 시까지. 탈퇴하면 지체 없이 파기합니다.",
          "로그인 세션: 마지막 이용 후 최대 30일 또는 로그아웃 시까지",
          "웹에서 접수한 계정 삭제 요청 기록: 처리 완료 후 파기",
        ],
        "관련 법령에 따라 보관해야 하는 정보가 생기면 해당 법령이 정한 기간 동안만 분리하여 보관합니다.",
      ],
    },
    {
      heading: "4. 개인정보의 제3자 제공",
      body: [
        "서비스는 이용자의 개인정보를 제3자에게 제공하지 않습니다. 다만 이용자가 가족 그룹에 참여하면 같은 그룹 구성원이 그룹 가계부를 함께 보고 편집할 수 있습니다.",
        "법령에 따라 수사기관 등이 적법한 절차로 요구하는 경우에는 예외로 합니다.",
      ],
    },
    {
      heading: "5. 개인정보 처리 위탁 및 국외 이전",
      body: [
        "서비스 운영을 위해 아래 업체에 서버·데이터베이스 보관을 맡깁니다.",
        [
          "수탁 업체: {hostingProvider}",
          "위탁 업무: 서버 운영 및 데이터 보관",
          "보관 위치(리전): {serverRegion}",
        ],
        "보관 위치가 국외인 경우 이전 항목은 1항의 정보 전부이며, 서비스 이용 중 네트워크를 통해 수시로 전송되고, 보유 기간은 3항과 같습니다. 국외 이전을 원하지 않으면 회원 탈퇴로 거부할 수 있으나, 이 경우 서비스를 이용할 수 없습니다.",
        "소셜 로그인을 선택하면 로그인 확인을 위해 해당 제공자(카카오, 네이버, 구글, 애플)와 정보를 주고받습니다.",
      ],
    },
    {
      heading: "6. 개인정보의 파기 절차 및 방법",
      body: [
        "회원 탈퇴 또는 삭제 요청을 처리하면 데이터베이스에서 해당 정보를 복구할 수 없도록 삭제합니다. 애플 로그인 이용자는 애플 계정 연결 해제도 함께 요청합니다.",
        "데이터베이스 백업에 남은 정보는 백업 보관 주기가 끝나면 함께 삭제됩니다.",
      ],
    },
    {
      heading: "7. 이용자의 권리와 행사 방법",
      body: [
        "이용자는 언제든지 자신의 개인정보를 열람·정정·삭제하거나 처리 정지를 요구할 수 있습니다.",
        [
          "열람·정정: 앱에서 직접 조회·수정할 수 있습니다.",
          "삭제(회원 탈퇴): 앱 [계정] 탭의 [회원 탈퇴] 버튼, 또는 웹의 계정 삭제 요청 페이지(/account/delete)",
          "그 밖의 요청: 아래 개인정보 보호책임자에게 연락",
        ],
        "만 14세 미만 아동은 서비스에 가입할 수 없습니다.",
      ],
    },
    {
      heading: "8. 개인정보의 안전성 확보 조치",
      body: [
        [
          "모든 통신은 HTTPS 로 암호화합니다.",
          "비밀번호는 일방향 암호화(scrypt)하여 저장하며 운영자도 알 수 없습니다.",
          "세션 쿠키는 스크립트에서 읽을 수 없도록(HttpOnly) 설정합니다.",
          "로그인 시도 횟수를 제한하여 무작위 대입 공격을 막습니다.",
          "앱은 최근 앱 화면에서 내용을 가리고, 원하는 경우 생체 잠금을 걸 수 있습니다.",
        ],
      ],
    },
    {
      heading: "9. 쿠키의 사용",
      body: [
        "서비스는 로그인 상태를 유지하기 위한 세션 쿠키만 사용하며, 광고·분석용 쿠키는 쓰지 않습니다. 브라우저 설정에서 쿠키를 거부할 수 있으나, 이 경우 로그인이 유지되지 않습니다.",
      ],
    },
    {
      heading: "10. 개인정보 보호책임자",
      body: [
        [
          "이름: {operatorName}",
          "이메일: {contactEmail}",
        ],
        "개인정보 침해에 대한 상담이 필요하면 개인정보침해신고센터(privacy.kisa.or.kr, 국번 없이 118), 개인정보분쟁조정위원회(www.kopico.go.kr, 1833-6972)에 문의할 수 있습니다.",
      ],
    },
    {
      heading: "11. 방침의 변경",
      body: [
        "이 방침을 바꾸면 시행 7일 전부터 서비스 안에서 알립니다. 이용자에게 불리한 중요한 변경은 30일 전에 알립니다.",
        "시행일: {effectiveDate}",
      ],
    },
  ],
};

export const TERMS_OF_SERVICE: LegalDoc = {
  slug: "terms",
  title: "이용약관",
  intro:
    "이 약관은 {operatorName}(이하 '운영자')가 제공하는 「우리집 가계부」(이하 '서비스')의 이용 조건과 " +
    "운영자와 이용자의 권리·의무를 정합니다.",
  sections: [
    {
      heading: "제1조 (정의)",
      body: [
        [
          "'이용자'란 이 약관에 동의하고 계정을 만들어 서비스를 쓰는 사람을 말합니다.",
          "'가계부 정보'란 이용자가 입력하거나 업로드한 거래 내역, 분류 규칙, 예산, 설정 등을 말합니다.",
          "'가족 그룹'이란 초대 코드로 연결되어 하나의 가계부를 함께 쓰는 이용자 모임을 말합니다.",
        ],
      ],
    },
    {
      heading: "제2조 (약관의 효력과 변경)",
      body: [
        "이 약관은 서비스 화면과 웹 페이지(/terms)에 게시하여 효력이 생깁니다.",
        "운영자는 관련 법령을 어기지 않는 범위에서 약관을 바꿀 수 있으며, 바꿀 때는 시행 7일 전(이용자에게 불리하면 30일 전)부터 알립니다. 바뀐 약관에 동의하지 않으면 탈퇴할 수 있습니다.",
      ],
    },
    {
      heading: "제3조 (회원가입)",
      body: [
        "이용자는 이 약관과 개인정보처리방침에 동의한 뒤 이메일 또는 소셜 계정으로 가입합니다.",
        "만 14세 미만은 가입할 수 없습니다. 다른 사람의 정보로 가입한 경우 이용이 제한될 수 있습니다.",
      ],
    },
    {
      heading: "제4조 (계정 관리)",
      body: [
        "이용자는 자신의 비밀번호와 기기를 안전하게 관리해야 하며, 계정이 도용된 사실을 알게 되면 바로 비밀번호를 바꾸고 운영자에게 알려야 합니다.",
      ],
    },
    {
      heading: "제5조 (서비스 내용)",
      body: [
        "서비스는 가계부 기록, 카드 엑셀·결제 문자 가져오기, 자동 분류, 통계, 예산·구독 관리, 가족 공유 기능을 무료로 제공합니다.",
        "운영자는 서비스 개선을 위해 기능을 추가·변경·중단할 수 있으며, 이용자에게 중요한 변경은 미리 알립니다.",
      ],
    },
    {
      heading: "제6조 (가족 그룹)",
      body: [
        "가족 그룹에 참여하면 그룹 구성원 모두가 그룹 가계부를 보고 편집할 수 있습니다. 공유하고 싶지 않은 정보는 입력하지 마세요.",
        "그룹을 만든 이용자(소유자)가 탈퇴하면, 남은 구성원 중 한 명에게 그룹과 가계부를 넘기거나 그룹 가계부를 삭제하는 것 중 하나를 선택해야 합니다.",
      ],
    },
    {
      heading: "제7조 (이용자의 의무)",
      body: [
        [
          "다른 사람의 계정이나 금융 정보를 무단으로 입력·이용하지 않습니다.",
          "서비스의 정상 운영을 방해하거나, 보안 취약점을 악용하거나, 자동화된 방법으로 과도한 요청을 보내지 않습니다.",
          "관련 법령과 이 약관을 지킵니다.",
        ],
      ],
    },
    {
      heading: "제8조 (서비스의 중단)",
      body: [
        "설비 점검·장애·천재지변 등 부득이한 사유가 있으면 서비스를 일시 중단할 수 있습니다. 서비스를 종료할 때는 30일 전에 알리고, 그 기간 동안 이용자가 가계부 정보를 내려받을 수 있도록 합니다.",
      ],
    },
    {
      heading: "제9조 (탈퇴와 이용 제한)",
      body: [
        "이용자는 언제든지 앱 [계정] 탭의 [회원 탈퇴] 또는 웹의 계정 삭제 요청 페이지(/account/delete)에서 탈퇴할 수 있습니다. 탈퇴하면 이용자의 가계부 정보는 즉시 삭제되며 되돌릴 수 없습니다.",
        "이용자가 제7조를 어기면 운영자는 사전 안내 후 이용을 제한할 수 있습니다.",
      ],
    },
    {
      heading: "제10조 (책임의 한계)",
      body: [
        "서비스의 통계·분류·예산 정보는 참고용이며, 금융·세무·투자 조언이 아닙니다.",
        "자동 분류와 문자·엑셀 분석 결과는 틀릴 수 있으므로 중요한 내용은 이용자가 직접 확인해야 합니다.",
        "운영자의 고의 또는 중대한 과실이 없는 한, 무료로 제공되는 서비스 이용과 관련하여 생긴 손해에 대해 책임을 지지 않습니다. 다만 관련 법령상 운영자의 책임을 제한할 수 없는 경우는 예외로 합니다.",
      ],
    },
    {
      heading: "제11조 (분쟁 해결)",
      body: [
        "이 약관은 대한민국 법률에 따르며, 서비스 이용과 관련한 분쟁은 「민사소송법」에 따른 관할 법원에서 해결합니다.",
        "문의: {contactEmail}",
        "시행일: {effectiveDate}",
      ],
    },
  ],
};

export const LEGAL_DOCS = { privacy: PRIVACY_POLICY, terms: TERMS_OF_SERVICE } as const;

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}

/** 서버 웹 페이지용 — 독립 실행되는 HTML 문서 (스토어 심사·웹 공개용 URL) */
export function legalPageShell(title: string, inner: string): string {
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · 우리집 가계부</title>
<style>
  :root { color-scheme: light dark; --bg:#fbf8f2; --fg:#3b3226; --muted:#7a6d5b; --line:#e8dfcf; --accent:#0F8A5F; --card:#ffffff; }
  @media (prefers-color-scheme: dark) { :root { --bg:#1d1a16; --fg:#efe7da; --muted:#b3a690; --line:#3a332a; --accent:#3ec48f; --card:#26221d; } }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--bg); color:var(--fg); font:16px/1.7 -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif; }
  main { max-width: 760px; margin: 0 auto; padding: 32px 16px 64px; }
  h1 { font-size: 1.6rem; margin: 0 0 4px; }
  h2 { font-size: 1.1rem; margin: 28px 0 8px; padding-top: 12px; border-top: 1px solid var(--line); }
  p, li { color: var(--fg); }
  .muted { color: var(--muted); font-size: .9rem; }
  ul { padding-left: 1.2rem; }
  a { color: var(--accent); }
  nav { display:flex; gap:16px; flex-wrap:wrap; margin-bottom:20px; font-size:.9rem; }
  form { background:var(--card); border:1px solid var(--line); border-radius:12px; padding:16px; margin-top:12px; }
  label { display:block; font-size:.9rem; margin:10px 0 4px; }
  input, textarea { width:100%; padding:10px; border:1px solid var(--line); border-radius:8px; font:inherit; background:var(--bg); color:var(--fg); }
  button { margin-top:14px; padding:10px 16px; border:0; border-radius:8px; background:#c0392b; color:#fff; font:inherit; font-weight:600; cursor:pointer; }
  .notice { background:var(--card); border:1px solid var(--line); border-radius:12px; padding:12px 16px; }
</style>
</head>
<body>
<main>
<nav><a href="/">우리집 가계부</a><a href="/privacy">개인정보처리방침</a><a href="/terms">이용약관</a><a href="/account/delete">계정 삭제</a></nav>
${inner}
</main>
</body>
</html>`;
}

export function renderLegalHtml(doc: LegalDoc): string {
  const blocks = (b: LegalBlock) =>
    Array.isArray(b)
      ? `<ul>${b.map((li) => `<li>${esc(fillLegal(li))}</li>`).join("")}</ul>`
      : `<p>${esc(fillLegal(b))}</p>`;
  const inner =
    `<h1>${esc(doc.title)}</h1>` +
    `<p class="muted">버전 ${esc(LEGAL_VERSION)} · 시행일 ${esc(fillLegal("{effectiveDate}"))}</p>` +
    `<p>${esc(fillLegal(doc.intro))}</p>` +
    doc.sections.map((s) => `<h2>${esc(s.heading)}</h2>${s.body.map(blocks).join("")}`).join("");
  return legalPageShell(doc.title, inner);
}

export { esc as escapeHtml };
