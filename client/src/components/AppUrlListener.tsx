import { useEffect } from "react";
import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { toast } from "sonner";
import { trpc, apiUrl } from "../lib/trpc";

// 네이티브 앱에서 소셜/Apple 로그인은 시스템 브라우저에서 진행된다. 로그인이 끝나면 서버가
// `<scheme>://auth?code=<일회용코드>` 딥링크로 앱을 다시 연다. 이 리스너가 코드를 받아
// 서버에 제출(/auth/app-exchange)하면 앱 쪽 세션이 생기고 로그인 상태가 갱신된다.
export function AppUrlListener() {
  const utils = trpc.useUtils();

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    const handle = App.addListener("appUrlOpen", async (event) => {
      let code: string | null = null;
      try {
        // URL 생성자가 커스텀 스킴을 못 다루는 환경 대비 — 쿼리스트링만 직접 파싱
        const q = event.url.split("?")[1] ?? "";
        code = new URLSearchParams(q).get("code");
      } catch {
        code = null;
      }

      // 로그인용 시스템 브라우저 닫기(iOS만 지원, 안드로이드는 앱 복귀 시 자동 정리)
      try {
        const { Browser } = await import("@capacitor/browser");
        await Browser.close();
      } catch {
        /* 무시 */
      }

      if (!code) {
        if (event.url.includes("error")) toast.error("소셜 로그인에 실패했습니다. 다시 시도해주세요.");
        return;
      }

      try {
        const res = await fetch(apiUrl("/auth/app-exchange"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ code }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          toast.error(data?.error ?? "로그인 처리에 실패했습니다.");
          return;
        }
        await utils.budget.me.invalidate();
        toast.success("로그인되었습니다.");
      } catch {
        toast.error("서버에 연결할 수 없습니다.");
      }
    });

    return () => {
      handle.then((h) => h.remove());
    };
  }, [utils]);

  return null;
}
