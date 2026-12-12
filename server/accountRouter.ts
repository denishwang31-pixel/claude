import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, protectedProcedure } from "./_core/trpc.js";
import {
  hasAgreedCurrentTerms, recordTermsAgreement, getDeletionInfo, deleteUserAccount, getAppleRefreshToken,
} from "./db.js";
import { decryptToken, revokeAppleToken } from "./_core/appleAuth.js";
import { LEGAL_VERSION } from "../shared/legal.js";

// ── 계정: 약관 동의 · 회원 탈퇴 ────────────────────────────────
export const accountRouter = router({
  status: protectedProcedure.query(async ({ ctx }) => ({
    termsAccepted: await hasAgreedCurrentTerms(ctx.user.id),
    legalVersion: LEGAL_VERSION,
    deletion: await getDeletionInfo(ctx.user.id),
  })),

  // 소셜 로그인 첫 가입(또는 약관 버전 변경) 후 동의 화면에서 호출
  agreeTerms: protectedProcedure.mutation(async ({ ctx }) => {
    await recordTermsAgreement(ctx.user.id);
    return { ok: true };
  }),

  delete: protectedProcedure
    .input(z.object({
      // 실수 방지: 화면에서 '탈퇴' 를 직접 입력해야 한다
      confirm: z.literal("탈퇴"),
      groupAction: z.enum(["transfer", "dissolve"]).optional(),
      newOwnerUserId: z.number().int().positive().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.user.id;
      let appleRevoked: boolean | null = null;

      const result = await deleteUserAccount(userId, {
        groupAction: input.groupAction,
        newOwnerUserId: input.newOwnerUserId,
        // 애플 로그인 계정: 삭제 직전에 애플 토큰 철회 (실패해도 탈퇴는 진행 — 로그만 남김)
        beforeDelete: async () => {
          const stored = await getAppleRefreshToken(userId);
          if (!stored) return;
          const token = decryptToken(stored);
          appleRevoked = token ? await revokeAppleToken(token) : false;
          if (!appleRevoked) console.warn(`[Account] Apple token revoke failed for user ${userId}`);
        },
      });
      if (!result.ok) {
        throw new TRPCError({ code: result.code === "NO_DB" ? "INTERNAL_SERVER_ERROR" : "BAD_REQUEST", message: result.error });
      }

      // 이 기기의 세션 종료 (다른 기기 세션은 deleteUserAccount 가 정리)
      await new Promise<void>((resolve) => ctx.req.session.destroy(() => resolve()));
      ctx.res.clearCookie("connect.sid");
      return { ok: true, appleRevoked };
    }),
});
