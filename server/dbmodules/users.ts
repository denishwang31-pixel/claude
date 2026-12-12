import { and, eq, sql } from "drizzle-orm";
import { InsertUser, InsertUserSettings, transactions, userSettings, users } from "../../drizzle/schema.js";
import { ENV } from "../_core/env.js";
import { getDb } from "./core.js";
import { randomBytes } from "crypto";

// ── 사용자 ─────────────────────────────────────────────────────

export async function getUserById(id: number) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

// ── 네이티브 앱 소셜 로그인 핸드오프 ───────────────────────────
// 앱의 소셜 로그인은 시스템 브라우저에서 진행되므로 그 브라우저의 세션 쿠키를 앱이 쓸 수 없다.
// 그래서 로그인 성공 시 2분짜리 일회용 코드를 발급해 딥링크로 앱에 넘기고, 앱이 그 코드를
// 서버에 제출(app-exchange)하면 앱 쪽 세션이 만들어진다. 코드는 한 번 쓰면 즉시 삭제된다.
const APP_CODE_TTL_SECONDS = 120;

export async function createAppLoginCode(userId: number): Promise<string> {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  const code = randomBytes(32).toString("hex");
  // 만료된 코드 정리(테이블이 커지지 않도록)
  await db.execute(sql`DELETE FROM app_login_codes WHERE "expiresAt" < NOW()`);
  await db.execute(sql`
    INSERT INTO app_login_codes (code, "userId", "expiresAt")
    VALUES (${code}, ${userId}, NOW() + (${APP_CODE_TTL_SECONDS} || ' seconds')::interval)
  `);
  return code;
}

/** 유효한 코드면 userId 를 반환하고 코드를 소모(삭제)한다. 없거나 만료면 null. */
export async function consumeAppLoginCode(code: string): Promise<number | null> {
  const db = await getDb();
  if (!db || !/^[0-9a-f]{64}$/.test(code)) return null;
  const rows = (await db.execute(sql`
    DELETE FROM app_login_codes WHERE code = ${code} AND "expiresAt" >= NOW()
    RETURNING "userId"
  `)) as any[];
  return rows.length > 0 ? Number(rows[0].userId) : null;
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) throw new Error("User openId is required for upsert");
  const db = await getDb();
  if (!db) return;

  const values: InsertUser = { openId: user.openId };
  const updateSet: Record<string, unknown> = {};
  const textFields = ["name", "email", "loginMethod"] as const;

  textFields.forEach((field) => {
    const value = user[field];
    if (value === undefined) return;
    const normalized = value ?? null;
    values[field] = normalized;
    updateSet[field] = normalized;
  });

  if (user.lastSignedIn !== undefined) {
    values.lastSignedIn = user.lastSignedIn;
    updateSet.lastSignedIn = user.lastSignedIn;
  }
  if (user.role !== undefined) {
    values.role = user.role;
    updateSet.role = user.role;
  } else if (user.openId === ENV.ownerOpenId) {
    values.role = "admin";
    updateSet.role = "admin";
  }

  if (!values.lastSignedIn) values.lastSignedIn = new Date();
  if (Object.keys(updateSet).length === 0) updateSet.lastSignedIn = new Date();

  await db.insert(users).values(values).onConflictDoUpdate({
    target: users.openId,
    set: updateSet as Partial<typeof users.$inferInsert>,
  });
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

/** 이메일로 사용자 조회 (passwordHash 포함 — 로그인 검증용). 없으면 undefined. */
export async function getUserByEmail(email: string) {
  const db = await getDb();
  if (!db) return undefined;
  const normalized = email.trim().toLowerCase();
  const result = await db.select().from(users).where(eq(users.email, normalized)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

/** 이메일 회원가입 — 이미 존재하면 null 반환(중복). 성공 시 생성된 사용자 반환. */
export async function createEmailUser(params: {
  email: string;
  passwordHash: string;
  name: string;
}): Promise<typeof users.$inferSelect | null> {
  const db = await getDb();
  if (!db) return null;
  const email = params.email.trim().toLowerCase();
  const existing = await getUserByEmail(email);
  if (existing) return null;

  const openId = `email:${email}`;
  const role = openId === ENV.ownerOpenId || email === ENV.ownerOpenId ? "admin" : "user";
  await db.insert(users).values({
    openId,
    email,
    name: params.name,
    passwordHash: params.passwordHash,
    loginMethod: "email",
    role,
    lastSignedIn: new Date(),
  });
  return (await getUserByOpenId(openId)) ?? null;
}

// ── 사용자 설정 ────────────────────────────────────────────────

export async function getUserSettings(userId: number) {
  const db = await getDb();
  if (!db) return { excludedCategories: [] as string[], includeTransfer: false, dashboardMemos: {} as Record<string, string> };

  const rows = await db.select().from(userSettings).where(eq(userSettings.userId, userId)).limit(1);
  if (rows.length === 0) return { excludedCategories: [] as string[], includeTransfer: false, dashboardMemos: {} as Record<string, string> };

  let excludedCategories: string[] = [];
  try {
    excludedCategories = JSON.parse(rows[0].excludedCategories ?? "[]");
  } catch {}

  let dashboardMemos: Record<string, string> = {};
  try {
    dashboardMemos = JSON.parse((rows[0] as any).dashboardMemos ?? "{}");
  } catch {}

  return { excludedCategories, includeTransfer: rows[0].includeTransfer === 1, dashboardMemos };
}

export async function saveUserSettings(
  userId: number,
  excludedCategories: string[],
  includeTransfer: boolean
): Promise<void> {
  const db = await getDb();
  if (!db) return;

  const values: InsertUserSettings = {
    userId,
    excludedCategories: JSON.stringify(excludedCategories),
    includeTransfer: includeTransfer ? 1 : 0,
  };

  await db.insert(userSettings).values(values).onConflictDoUpdate({
    target: userSettings.userId,
    set: {
      excludedCategories: JSON.stringify(excludedCategories),
      includeTransfer: includeTransfer ? 1 : 0,
    },
  });
}

/** 대시보드 KPI별 메모 저장 (key: income/savings/expense/netAsset) */
export async function saveDashboardMemos(userId: number, memos: Record<string, string>): Promise<void> {
  const db = await getDb();
  if (!db) return;

  const json = JSON.stringify(memos);
  await db.insert(userSettings).values({ userId, dashboardMemos: json } as InsertUserSettings).onConflictDoUpdate({
    target: userSettings.userId,
    set: { dashboardMemos: json },
  });
}

/** 거래 메모 수정 */
export async function updateTransactionMemo(userId: number, transactionId: number, memo: string): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.execute(
    sql`UPDATE transactions SET memo = ${memo} WHERE id = ${transactionId} AND "userId" = ${userId}`
  );
}

