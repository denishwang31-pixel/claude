import { sql } from "drizzle-orm";
import { getDb } from "./core.js";
import { LEGAL_VERSION } from "../../shared/legal.js";

// ── 약관 동의 ──────────────────────────────────────────────────
/** 현재 버전 약관에 동의했는가 */
export async function hasAgreedCurrentTerms(userId: number): Promise<boolean> {
  const db = await getDb();
  if (!db) return true; // DB 없는 개발 모드에선 막지 않는다
  const rows = (await db.execute(sql`
    SELECT "termsAgreedAt", "termsVersion" FROM users WHERE id = ${userId} LIMIT 1
  `)) as any[];
  return rows.length > 0 && rows[0].termsAgreedAt != null && rows[0].termsVersion === LEGAL_VERSION;
}

export async function recordTermsAgreement(userId: number): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.execute(sql`
    UPDATE users SET "termsAgreedAt" = NOW(), "termsVersion" = ${LEGAL_VERSION}, "updatedAt" = NOW()
    WHERE id = ${userId}
  `);
}

// ── 애플 토큰(탈퇴 시 철회용, 암호문으로 저장) ─────────────────
export async function setAppleRefreshToken(userId: number, encrypted: string): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.execute(sql`UPDATE users SET "appleRefreshToken" = ${encrypted} WHERE id = ${userId}`);
}

export async function getAppleRefreshToken(userId: number): Promise<string | null> {
  const db = await getDb();
  if (!db) return null;
  const rows = (await db.execute(sql`SELECT "appleRefreshToken" FROM users WHERE id = ${userId} LIMIT 1`)) as any[];
  return rows[0]?.appleRefreshToken ?? null;
}

// ── 회원 탈퇴 ──────────────────────────────────────────────────
export interface DeletionInfo {
  /** 내가 소유한 그룹에 다른 구성원이 있는가 → 탈퇴 전 '넘기기/삭제' 선택 필요 */
  ownerWithMembers: boolean;
  /** 넘겨받을 수 있는 구성원(가입 순) */
  members: { userId: number; name: string | null; email: string | null }[];
  /** 다른 사람 그룹의 구성원인가 (탈퇴해도 그룹 가계부는 남는다) */
  isMember: boolean;
}

export async function getDeletionInfo(userId: number): Promise<DeletionInfo> {
  const db = await getDb();
  if (!db) return { ownerWithMembers: false, members: [], isMember: false };
  const owned = (await db.execute(sql`
    SELECT m."userId", u.name, u.email
    FROM groups g
    JOIN group_members m ON m."groupId" = g.id AND m."userId" <> g."ownerUserId"
    LEFT JOIN users u ON u.id = m."userId"
    WHERE g."ownerUserId" = ${userId}
    ORDER BY m."joinedAt" ASC, m."userId" ASC
  `)) as any[];
  const member = (await db.execute(sql`
    SELECT 1 FROM group_members m JOIN groups g ON g.id = m."groupId"
    WHERE m."userId" = ${userId} AND g."ownerUserId" <> ${userId} LIMIT 1
  `)) as any[];
  return {
    ownerWithMembers: owned.length > 0,
    members: owned.map((r) => ({ userId: Number(r.userId), name: r.name ?? null, email: r.email ?? null })),
    isMember: member.length > 0,
  };
}

export type GroupAction = "transfer" | "dissolve";

/** 사용자 소유 데이터가 있는 테이블 (모두 "userId" 컬럼) */
const USER_DATA_TABLES = [
  "excluded_transactions",
  "transactions",
  "category_rules",
  "budget_alerts",
  "budgets",
  "hidden_accounts",
  "user_settings",
] as const;

/** 설정성 테이블 — 소유권 이전 시 그룹 쪽 값이 이기도록 새 소유자의 기존 행을 먼저 지운다(유니크 충돌 방지) */
const CONFIG_TABLES = ["category_rules", "budget_alerts", "budgets", "hidden_accounts", "user_settings"] as const;

/**
 * 계정과 그 사용자의 모든 데이터를 삭제한다.
 *
 * 그룹 규칙
 *  - 구성원(남의 그룹): 구성원 정보만 지운다. 그룹 가계부는 소유자 것이므로 남는다.
 *  - 소유자 + 다른 구성원 있음: groupAction 필수
 *      transfer → 가장 먼저 참여한(또는 지정한) 구성원에게 그룹·가계부를 넘긴다.
 *                 새 소유자의 그룹 참여 전 개인 거래는 합쳐지고, 설정·규칙·예산은 그룹 쪽 값으로 바뀐다.
 *      dissolve → 그룹 가계부(=소유자 데이터)를 모두 삭제하고 그룹을 해체한다.
 *                 구성원들은 각자 그룹 참여 전 개인 가계부로 돌아간다.
 *  - 소유자 혼자: 그룹과 데이터를 모두 삭제한다.
 */
export async function deleteUserAccount(
  userId: number,
  opts: {
    groupAction?: GroupAction;
    newOwnerUserId?: number;
    /** 검증을 통과한 뒤, 실제 삭제 직전에 실행 (예: 애플 토큰 철회 — DB 에서 토큰을 읽어야 하므로) */
    beforeDelete?: () => Promise<void>;
  } = {},
): Promise<{ ok: true } | { ok: false; error: string; code: "GROUP_ACTION_REQUIRED" | "BAD_NEW_OWNER" | "NO_DB" }> {
  const db = await getDb();
  if (!db) return { ok: false, error: "서버 오류", code: "NO_DB" };

  const info = await getDeletionInfo(userId);
  if (info.ownerWithMembers && !opts.groupAction) {
    return { ok: false, error: "그룹에 가족이 있습니다. 그룹을 넘길지 삭제할지 선택하세요.", code: "GROUP_ACTION_REQUIRED" };
  }
  let newOwner: number | null = null;
  if (info.ownerWithMembers && opts.groupAction === "transfer") {
    newOwner = opts.newOwnerUserId ?? info.members[0].userId;
    if (!info.members.some((m) => m.userId === newOwner)) {
      return { ok: false, error: "그룹을 넘겨받을 구성원이 올바르지 않습니다.", code: "BAD_NEW_OWNER" };
    }
  }

  if (opts.beforeDelete) await opts.beforeDelete();

  await db.transaction(async (tx) => {
    const ownedGroups = (await tx.execute(sql`SELECT id FROM groups WHERE "ownerUserId" = ${userId}`)) as any[];

    if (newOwner != null && ownedGroups.length > 0) {
      const groupId = Number(ownedGroups[0].id);
      // 1) 새 소유자의 설정성 행을 지우고 그룹(탈퇴자) 쪽 행을 넘긴다
      for (const t of CONFIG_TABLES) {
        await tx.execute(sql.raw(`DELETE FROM ${t} WHERE "userId" = ${Number(newOwner)}`));
        await tx.execute(sql.raw(`UPDATE ${t} SET "userId" = ${Number(newOwner)} WHERE "userId" = ${Number(userId)}`));
      }
      // 2) 거래·제외 표시는 합친다 (dedupHash 는 전역 유니크라 충돌 없음)
      await tx.execute(sql`UPDATE transactions SET "userId" = ${newOwner} WHERE "userId" = ${userId}`);
      await tx.execute(sql`
        INSERT INTO excluded_transactions ("userId", "transactionId")
        SELECT ${newOwner}, e."transactionId" FROM excluded_transactions e
        WHERE e."userId" = ${userId}
          AND NOT EXISTS (SELECT 1 FROM excluded_transactions x
                          WHERE x."userId" = ${newOwner} AND x."transactionId" = e."transactionId")
      `);
      // 3) 그룹 소유권 이전
      await tx.execute(sql`UPDATE groups SET "ownerUserId" = ${newOwner} WHERE id = ${groupId}`);
      await tx.execute(sql`UPDATE group_members SET role = 'owner' WHERE "groupId" = ${groupId} AND "userId" = ${newOwner}`);
    } else if (ownedGroups.length > 0) {
      // 해체(또는 혼자인 그룹): 구성원 정보와 그룹 삭제 — 그룹 가계부는 아래에서 탈퇴자 데이터로 함께 삭제
      for (const g of ownedGroups) {
        await tx.execute(sql`DELETE FROM group_members WHERE "groupId" = ${Number(g.id)}`);
        await tx.execute(sql`DELETE FROM groups WHERE id = ${Number(g.id)}`);
      }
    }

    // 탈퇴자 본인의 데이터 전부 (이전한 행은 이미 userId 가 바뀌어 남는다)
    for (const t of USER_DATA_TABLES) {
      await tx.execute(sql.raw(`DELETE FROM ${t} WHERE "userId" = ${Number(userId)}`));
    }
    await tx.execute(sql`DELETE FROM group_members WHERE "userId" = ${userId}`);
    await tx.execute(sql`DELETE FROM app_login_codes WHERE "userId" = ${userId}`);
    await tx.execute(sql`DELETE FROM users WHERE id = ${userId}`);
  });

  // 다른 기기에 남은 로그인 세션도 끊는다 (connect-pg-simple 테이블, 없으면 무시)
  try {
    await db.execute(sql`DELETE FROM user_sessions WHERE (sess -> 'user' ->> 'id')::int = ${userId}`);
  } catch { /* 메모리 세션(개발) 등 */ }

  return { ok: true };
}

// ── 웹 계정 삭제 요청 ─────────────────────────────────────────
export async function createDeletionRequest(email: string, message: string | null): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  await db.execute(sql`INSERT INTO deletion_requests (email, message) VALUES (${email}, ${message})`);
}
