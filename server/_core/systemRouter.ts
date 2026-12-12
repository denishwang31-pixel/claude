import { router, publicProcedure } from "./trpc.js";

export const systemRouter = router({
  health: publicProcedure.query(() => ({ status: "ok", ts: Date.now() })),
});
