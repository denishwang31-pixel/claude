import { createTRPCReact } from "@trpc/react-query";
import { httpBatchLink } from "@trpc/client";
import { Capacitor } from "@capacitor/core";
import type { AppRouter } from "../../../server/routers";

export const trpc = createTRPCReact<AppRouter>();

// ── 서버 주소 ──────────────────────────────────────────────────
// 앱(Capacitor)은 화면이 앱 내부(https://localhost / capacitor://localhost)에서 열리므로
// 상대경로 "/trpc"가 서버로 가지 못한다. 서버 주소는 다음 우선순위로 정한다:
//   1) 빌드 시 주입한 VITE_API_URL — 스토어 빌드. 이때는 '서버 설정' 화면 자체를 숨기고,
//      예전에 저장된 값이 있어도 무시한다(사용자가 고칠 수 없는 잘못된 주소에 갇히지 않도록).
//   2) 앱 안에서 사용자가 입력한 주소(localStorage) — 테스트용 APK 에서 재빌드 없이 서버 지정
//   3) 빈 값 = 상대경로(웹 배포·로컬 개발: 기존 동작 그대로)
const SERVER_URL_KEY = "serverUrl";
const BUILD_API_URL = (import.meta.env.VITE_API_URL ?? "").replace(/\/+$/, "");

/** 빌드에 서버 주소가 내장돼 있는가(스토어 빌드) → '서버 설정' 비노출 */
export const hasBuiltInServer = BUILD_API_URL.length > 0;

function normalize(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

/** 사용자가 앱에서 입력한 서버 주소(없으면 빈 문자열) */
export function getSavedServerUrl(): string {
  try {
    return normalize(localStorage.getItem(SERVER_URL_KEY) ?? "");
  } catch {
    return "";
  }
}

export function setSavedServerUrl(url: string): void {
  try {
    const v = normalize(url);
    if (v) localStorage.setItem(SERVER_URL_KEY, v);
    else localStorage.removeItem(SERVER_URL_KEY);
  } catch {
    /* 저장 불가 환경(프라이빗 모드 등)은 무시 */
  }
}

/** 현재 요청에 쓰일 서버 주소(호출 시점마다 계산 → 설정 변경 즉시 반영) */
export function getApiBase(): string {
  return hasBuiltInServer ? BUILD_API_URL : getSavedServerUrl();
}

/** 네이티브 앱인데 서버 주소가 정해지지 않은 상태 → 로그인 화면에서 입력 받아야 함 */
export function needsServerUrl(): boolean {
  return Capacitor.isNativePlatform() && !getApiBase();
}

/** 인증 등 tRPC 외 엔드포인트(/auth/*, /api/*)용 절대 URL 헬퍼 */
export function apiUrl(path: string): string {
  return `${getApiBase()}${path.startsWith("/") ? path : "/" + path}`;
}

// 구형 Android WebView 는 AbortSignal.timeout/any 가 없을 수 있다 → 안전한 대체 구현.
function timeoutSignal(ms: number): AbortSignal {
  if (typeof AbortSignal.timeout === "function") return AbortSignal.timeout(ms);
  const c = new AbortController();
  setTimeout(() => c.abort(), ms);
  return c.signal;
}
function anySignal(signals: AbortSignal[]): AbortSignal {
  if (typeof (AbortSignal as any).any === "function") return (AbortSignal as any).any(signals);
  const c = new AbortController();
  for (const s of signals) {
    if (s.aborted) { c.abort(); break; }
    s.addEventListener("abort", () => c.abort(), { once: true });
  }
  return c.signal;
}

export function createTRPCClient() {
  return trpc.createClient({
    links: [
      httpBatchLink({
        url: "/trpc",
        fetch(url, options) {
          // 상대경로면 현재 서버 주소를 앞에 붙인다(앱에서 서버 주소를 바꿔도 즉시 반영).
          const target = typeof url === "string" && url.startsWith("/") ? `${getApiBase()}${url}` : url;
          // 서버/DB가 응답 없이 멈춰도 화면이 "처리 중..."에서 영원히 멈추지 않도록 60초 후 중단.
          const t = timeoutSignal(60_000);
          const signal = options?.signal ? anySignal([options.signal, t]) : t;
          return fetch(target, { ...options, signal, credentials: "include" });
        },
      }),
    ],
  });
}
