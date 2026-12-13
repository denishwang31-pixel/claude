/* 심사용 데모 계정의 샘플 거래 — 오늘 기준 3개월치 (기존 웹 앱 scripts/create-demo-account.ts 와 같은 내용)
   결정적 의사난수라 몇 번을 만들어도 같은 모양. 순수 함수 — scripts/create-demo-account.mjs 와 검사가 같이 쓴다. */
import { today as ymd } from './dates.js';

const VARIABLE = [
  { content: ['스타벅스 강남점', '이디야커피', '투썸플레이스', '메가커피'], min: 2000, max: 7500, perMonth: 9, category: '카페/간식', payment: ['신한카드', '현대카드'] },
  { content: ['배달의민족', '쿠팡이츠', '요기요'], min: 15000, max: 38000, perMonth: 5, category: '식비', payment: ['현대카드'] },
  { content: ['김밥천국', '본죽', '한솥도시락', '역전우동'], min: 6000, max: 14000, perMonth: 6, category: '식비', payment: ['신한카드'] },
  { content: ['이마트', '홈플러스', '롯데마트', '농협하나로마트'], min: 30000, max: 130000, perMonth: 4, category: '생활', subCategory: '마트', payment: ['삼성카드'] },
  { content: ['GS25', 'CU', '세븐일레븐'], min: 1500, max: 9000, perMonth: 6, category: '생활', subCategory: '편의점', payment: ['신한카드', '카카오페이'] },
  { content: ['카카오택시', '티머니 교통', '코레일'], min: 1400, max: 23000, perMonth: 7, category: '교통', payment: ['신한카드'] },
  { content: ['쿠팡', '올리브영', '다이소', '무신사'], min: 8000, max: 89000, perMonth: 4, category: '온라인쇼핑', payment: ['현대카드', '삼성카드'] },
  { content: ['GS칼텍스 주유소', 'S-OIL 주유소'], min: 50000, max: 80000, perMonth: 2, category: '자동차', payment: ['삼성카드'] },
  { content: ['CGV', '교보문고', '인터파크티켓'], min: 12000, max: 45000, perMonth: 1, category: '문화/여가', payment: ['현대카드'] },
  { content: ['연세내과의원', '온누리약국'], min: 4000, max: 25000, perMonth: 1, category: '의료/건강', payment: ['신한카드'] },
];

export const DEMO_BUDGETS = { 식비: 600000, '외식&배달': 250000, 카페: 80000, 쇼핑: 300000, 교통비: 150000, 차량유지비: 150000 };

/** @returns [{ date, time, content, amount, category, subCategory, paymentMethod }] (오늘까지, 날짜순) */
export function buildDemoRows(now = new Date()) {
  let seed = 20261212;
  const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const between = (min, max, step = 100) => Math.round((min + rand() * (max - min)) / step) * step;
  const pad = (n) => String(n).padStart(2, '0');
  const time = () => `${pad(between(8, 22, 1))}:${pad(between(0, 59, 1))}:00`;
  const rows = [];
  for (let back = 2; back >= 0; back -= 1) {
    const first = new Date(now.getFullYear(), now.getMonth() - back, 1);
    const dim = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const day = (d) => ymd(new Date(first.getFullYear(), first.getMonth(), Math.min(d, dim)));
    const fixed = (d, t, content, amount, category, paymentMethod) => rows.push({ date: day(d), time: t, content, amount, category, subCategory: '', paymentMethod });
    fixed(25, '09:00:00', '(주)우리회사 급여', 3200000, '급여', '국민은행 입출금');
    fixed(10, '09:00:00', '한빛디자인 월급', 2600000, '급여', '신한은행 입출금');
    fixed(5, '04:12:00', '넷플릭스', -13500, '', '현대카드');
    fixed(12, '06:30:00', '유튜브프리미엄', -14900, '', '신한카드');
    fixed(20, '10:00:00', 'SKT 통신요금', -55000, '주거/통신', '삼성카드');
    rows[rows.length - 1].subCategory = '휴대폰';
    fixed(26, '11:00:00', '아파트 관리비', -between(170000, 210000, 1000), '주거/통신', '국민은행 입출금');
    fixed(15, '08:00:00', '적금 자동이체', -500000, '저축', '국민은행 입출금');
    VARIABLE.forEach((v) => {
      for (let i = 0; i < v.perMonth; i += 1) {
        rows.push({ date: day(between(1, dim, 1)), time: time(), content: pick(v.content), amount: -between(v.min, v.max), category: v.category, subCategory: v.subCategory || '', paymentMethod: pick(v.payment) });
      }
    });
  }
  const end = ymd(now);
  return rows.filter((r) => r.date <= end).sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
}
