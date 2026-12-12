/**
 * 앱스토어·구글 플레이 심사용 데모 계정 생성 (+ 샘플 거래 3개월치)
 *
 * 실행:
 *   DATABASE_URL=postgres://... npm run demo:create
 *   DATABASE_URL=... DEMO_EMAIL=review@example.com DEMO_PASSWORD='...' npm run demo:create
 *
 * - DEMO_EMAIL 기본값: demo@example.com
 * - DEMO_PASSWORD 를 안 주면 무작위 비밀번호를 만들어 출력한다(공개 저장소에 고정 비밀번호를 두지 않기 위해).
 * - 여러 번 실행해도 된다: 같은 데모 계정이 있으면 데이터를 지우고 '오늘 기준' 3개월치로 다시 채운다.
 * - 안전장치: 같은 이메일의 계정이 데모 계정이 아니면(이름이 DEMO_NAME 이 아님) 중단한다. --force 로 무시.
 */
import { createHash, randomBytes } from "crypto";
import { sql } from "drizzle-orm";
import {
  getDb, getUserByEmail, createEmailUser, insertTransactions, bakeMissingAutoCategories,
  applyMappingRulesToNewTransactions, runAutoExclusions, setBudget, recordTermsAgreement,
} from "../server/db";
import { hashPassword } from "../server/_core/password";

const DEMO_NAME = "심사용 데모";
const email = (process.env.DEMO_EMAIL || "demo@example.com").trim().toLowerCase();
const password = process.env.DEMO_PASSWORD || randomBytes(9).toString("base64url");
const force = process.argv.includes("--force");

// ── 결정적 의사난수 (실행할 때마다 같은 모양의 데이터) ───────────
let seed = 20261212;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = <T,>(arr: T[]) => arr[Math.floor(rand() * arr.length)];
const between = (min: number, max: number, step = 100) => Math.round((min + rand() * (max - min)) / step) * step;

type Row = { date: Date; time: string; content: string; amount: number; payment: string; owner: "동현" | "혜진"; category: string };

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const time = () => `${pad(between(8, 22, 1))}:${pad(between(0, 59, 1))}:00`;

// 원본 카테고리(category)는 카드사 엑셀처럼 넣고, 화면 분류는 키워드 자동분류(autoCategory)가 정한다.
const VARIABLE: { content: string[]; min: number; max: number; perMonth: number; category: string; payment: string[] }[] = [
  { content: ["스타벅스 강남점", "이디야커피", "투썸플레이스", "메가커피"], min: 2000, max: 7500, perMonth: 9, category: "카페/간식", payment: ["신한카드", "현대카드"] },
  { content: ["배달의민족", "쿠팡이츠", "요기요"], min: 15000, max: 38000, perMonth: 5, category: "식비", payment: ["현대카드"] },
  { content: ["김밥천국", "본죽", "한솥도시락", "역전우동"], min: 6000, max: 14000, perMonth: 6, category: "식비", payment: ["신한카드"] },
  { content: ["이마트", "홈플러스", "롯데마트", "농협하나로마트"], min: 30000, max: 130000, perMonth: 4, category: "식비", payment: ["삼성카드"] },
  { content: ["GS25", "CU", "세븐일레븐"], min: 1500, max: 9000, perMonth: 6, category: "편의점", payment: ["신한카드", "카카오페이"] },
  { content: ["카카오택시", "티머니 교통", "코레일"], min: 1400, max: 23000, perMonth: 7, category: "교통", payment: ["신한카드"] },
  { content: ["쿠팡", "올리브영", "다이소", "무신사"], min: 8000, max: 89000, perMonth: 4, category: "쇼핑", payment: ["현대카드", "삼성카드"] },
  { content: ["GS칼텍스 주유소", "S-OIL 주유소"], min: 50000, max: 80000, perMonth: 2, category: "자동차", payment: ["삼성카드"] },
  { content: ["CGV", "교보문고", "인터파크티켓"], min: 12000, max: 45000, perMonth: 1, category: "문화/여가", payment: ["현대카드"] },
  { content: ["연세내과의원", "온누리약국"], min: 4000, max: 25000, perMonth: 1, category: "의료/건강", payment: ["신한카드"] },
];

function buildRows(today: Date): Row[] {
  const rows: Row[] = [];
  for (let back = 2; back >= 0; back--) {
    const y = today.getFullYear();
    const m = today.getMonth() - back;
    const first = new Date(y, m, 1);
    const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const day = (d: number) => new Date(first.getFullYear(), first.getMonth(), Math.min(d, daysInMonth));

    // 고정 수입·지출 (구독 탭에 매달 반복으로 잡힌다)
    rows.push({ date: day(25), time: "09:00:00", content: "(주)우리회사 급여", amount: 3200000, payment: "국민은행 입출금", owner: "동현", category: "급여" });
    rows.push({ date: day(10), time: "09:00:00", content: "한빛디자인 월급", amount: 2600000, payment: "신한은행 입출금", owner: "혜진", category: "급여" });
    rows.push({ date: day(5), time: "04:12:00", content: "넷플릭스", amount: -13500, payment: "현대카드", owner: "동현", category: "구독" });
    rows.push({ date: day(12), time: "06:30:00", content: "유튜브프리미엄", amount: -14900, payment: "신한카드", owner: "혜진", category: "구독" });
    rows.push({ date: day(20), time: "10:00:00", content: "SKT 통신요금", amount: -55000, payment: "삼성카드", owner: "동현", category: "통신" });
    rows.push({ date: day(20), time: "10:05:00", content: "KT 통신요금", amount: -49500, payment: "삼성카드", owner: "혜진", category: "통신" });
    rows.push({ date: day(26), time: "11:00:00", content: "아파트 관리비", amount: -between(170000, 210000, 1000), payment: "국민은행 입출금", owner: "동현", category: "주거" });
    rows.push({ date: day(15), time: "08:00:00", content: "적금 자동이체", amount: -500000, payment: "국민은행 입출금", owner: "동현", category: "저축" });

    // 변동 지출
    for (const v of VARIABLE) {
      for (let i = 0; i < v.perMonth; i++) {
        rows.push({
          date: day(between(1, daysInMonth, 1)),
          time: time(),
          content: pick(v.content),
          amount: -between(v.min, v.max),
          payment: pick(v.payment),
          owner: rand() < 0.5 ? "동현" : "혜진",
          category: v.category,
        });
      }
    }
  }
  // 미래 날짜는 빼고 날짜순
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 23, 59, 59);
  return rows.filter((r) => r.date <= end).sort((a, b) => a.date.getTime() - b.date.getTime());
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL 이 필요합니다.");
  const db = await getDb();
  if (!db) throw new Error("데이터베이스에 연결할 수 없습니다.");

  let user = await getUserByEmail(email);
  if (user && user.name !== DEMO_NAME && !force) {
    throw new Error(`${email} 은(는) 데모 계정이 아닌 기존 계정입니다. 다른 DEMO_EMAIL 을 쓰거나 --force 로 실행하세요.`);
  }

  const passwordHash = await hashPassword(password);
  if (!user) {
    const created = await createEmailUser({ email, passwordHash, name: DEMO_NAME });
    if (!created) throw new Error("데모 계정을 만들지 못했습니다.");
    user = created;
    console.log(`✔ 데모 계정 생성: ${email}`);
  } else {
    await db.execute(sql`UPDATE users SET "passwordHash" = ${passwordHash}, name = ${DEMO_NAME}, "updatedAt" = NOW() WHERE id = ${user.id}`);
    // 기존 데모 데이터 초기화 (그룹은 건드리지 않도록 데모 계정은 그룹에 넣지 않는다)
    for (const t of ["excluded_transactions", "transactions", "budget_alerts", "budgets", "hidden_accounts"]) {
      await db.execute(sql.raw(`DELETE FROM ${t} WHERE "userId" = ${Number(user.id)}`));
    }
    console.log(`✔ 기존 데모 계정 초기화: ${email}`);
  }
  const userId = user.id;
  await recordTermsAgreement(userId); // 심사자가 동의 화면 없이 바로 들어가도록

  const today = new Date();
  const rows = buildRows(today);
  const dbRows = rows.map((r) => {
    const txDate = ymd(r.date);
    return {
      userId,
      txDate,
      txTime: r.time,
      txType: r.amount > 0 ? "수입" : "지출",
      category: r.category,
      subCategory: "",
      content: r.content,
      amount: String(r.amount),
      currency: "KRW",
      paymentMethod: r.payment,
      memo: "",
      owner: r.owner,
      dedupHash: createHash("sha256").update(`demo|${userId}|${txDate}|${r.time}|${r.content}|${r.amount}`).digest("hex"),
    };
  });
  // dedupHash 중복(같은 분·같은 가맹점·같은 금액) 제거
  const unique = [...new Map(dbRows.map((r) => [r.dedupHash, r])).values()];
  const inserted = await insertTransactions(unique);
  await bakeMissingAutoCategories(userId);
  await applyMappingRulesToNewTransactions(userId, unique.map((r) => r.dedupHash));
  await runAutoExclusions(userId);
  console.log(`✔ 샘플 거래 ${inserted}건 (${unique[0]?.txDate} ~ ${unique[unique.length - 1]?.txDate})`);

  const BUDGETS: [string, number][] = [
    ["식비", 600000], ["외식&배달", 250000], ["카페", 80000], ["쇼핑", 300000], ["교통비", 150000], ["차량유지비", 150000],
  ];
  for (const [c, a] of BUDGETS) await setBudget(userId, c, a);
  console.log(`✔ 예산 ${BUDGETS.length}개`);

  console.log("\n──── 심사 제출 양식에 적을 로그인 정보 ────");
  console.log(`  이메일   : ${email}`);
  console.log(`  비밀번호 : ${password}`);
  console.log("  로그인 화면에서 '이메일 / 비밀번호' 로 로그인");
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error("✖", e instanceof Error ? e.message : e);
    process.exit(1);
  });
