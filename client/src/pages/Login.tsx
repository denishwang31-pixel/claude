import React, { useState } from "react";
import { Capacitor } from "@capacitor/core";
import {
  trpc, apiUrl, getApiBase, getSavedServerUrl, setSavedServerUrl, needsServerUrl, hasBuiltInServer,
} from "../lib/trpc";
import { toast } from "sonner";
import { ConsentCheckbox } from "../components/TermsConsent";
import { LegalModal, LegalLinks, type LegalSlug } from "../components/LegalModal";

type Mode = "login" | "register";

const SOCIALS: { id: string; label: string; bg: string; fg: string }[] = [
  { id: "kakao",  label: "카카오로 계속하기", bg: "#FEE500", fg: "#191600" },
  { id: "naver",  label: "네이버로 계속하기", bg: "#03C75A", fg: "#ffffff" },
  { id: "google", label: "Google로 계속하기", bg: "#ffffff", fg: "#1f1f1f" },
  { id: "apple",  label: "Apple로 계속하기",  bg: "#000000", fg: "#ffffff" },
];

export default function Login() {
  const utils = trpc.useUtils();
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [agree, setAgree] = useState(false);
  const [legal, setLegal] = useState<LegalSlug | null>(null);
  // 앱(네이티브)에서 서버 주소가 아직 없으면 설정 패널을 먼저 펼쳐 보여준다.
  const [showServer, setShowServer] = useState(needsServerUrl());
  const [serverInput, setServerInput] = useState(getSavedServerUrl() || getApiBase());
  const [checking, setChecking] = useState(false);

  async function saveServer() {
    const url = serverInput.trim().replace(/\/+$/, "");
    if (!/^https?:\/\/.+/.test(url)) return toast.error("https:// 로 시작하는 서버 주소를 입력하세요.");
    setChecking(true);
    try {
      const res = await fetch(`${url}/api/health`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) throw new Error("bad");
      setSavedServerUrl(url);
      setShowServer(false);
      toast.success("서버에 연결되었습니다.");
      await utils.budget.me.invalidate();
    } catch {
      toast.error("서버에 연결할 수 없습니다. 주소를 확인하세요.");
    } finally {
      setChecking(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    if (needsServerUrl()) {
      setShowServer(true);
      return toast.error("먼저 서버 주소를 설정하세요.");
    }
    if (mode === "register" && !agree) return toast.error("이용약관과 개인정보처리방침에 동의해 주세요.");
    setLoading(true);
    try {
      const res = await fetch(apiUrl(`/auth/${mode}`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(
          mode === "register" ? { email, password, name, agreeTerms: agree } : { email, password }
        ),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.error ?? "요청에 실패했습니다.");
        return;
      }
      // 세션이 생겼으니 로그인 상태를 다시 조회 → 앱 화면으로 전환
      await utils.budget.me.invalidate();
    } catch {
      toast.error("서버에 연결할 수 없습니다.");
    } finally {
      setLoading(false);
    }
  }

  async function social(id: string) {
    if (needsServerUrl()) {
      setShowServer(true);
      return toast.error("먼저 서버 주소를 설정하세요.");
    }
    if (Capacitor.isNativePlatform()) {
      // 앱: 시스템 브라우저로 로그인 → 끝나면 딥링크(일회용 코드)로 앱에 복귀 (AppUrlListener)
      const { Browser } = await import("@capacitor/browser");
      await Browser.open({ url: apiUrl(`/auth/${id}?app=1`) });
      return;
    }
    // 웹: 서버가 제공자로 리다이렉트하므로 전체 페이지 이동
    window.location.href = apiUrl(`/auth/${id}`);
  }

  return (
    <div className="min-h-screen bg-cream-50 flex items-center justify-center px-4">
      <div className="w-full max-w-sm bg-white rounded-2xl shadow-sm border border-cream-200 p-7">
        <div className="text-center mb-6">
          <h1 className="font-serif text-2xl font-bold text-cream-800">우리집 가계부</h1>
          <p className="text-sm text-cream-500 mt-1">
            {mode === "login" ? "로그인하고 시작하세요" : "새 계정을 만드세요"}
          </p>
        </div>

        <form onSubmit={submit} className="space-y-3">
          {mode === "register" && (
            <input
              type="text"
              placeholder="이름 (선택)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border border-cream-200 text-sm focus:outline-none focus:ring-2 focus:ring-cream-400"
            />
          )}
          <input
            type="email"
            required
            placeholder="이메일"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            className="w-full px-3 py-2.5 rounded-lg border border-cream-200 text-sm focus:outline-none focus:ring-2 focus:ring-cream-400"
          />
          <input
            type="password"
            required
            placeholder={mode === "register" ? "비밀번호 (8자 이상)" : "비밀번호"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === "register" ? "new-password" : "current-password"}
            className="w-full px-3 py-2.5 rounded-lg border border-cream-200 text-sm focus:outline-none focus:ring-2 focus:ring-cream-400"
          />
          {mode === "register" && <ConsentCheckbox checked={agree} onChange={setAgree} />}
          <button
            type="submit"
            disabled={loading || (mode === "register" && !agree)}
            className="w-full py-2.5 rounded-lg bg-cream-700 text-white text-sm font-semibold hover:bg-cream-800 transition-colors disabled:opacity-60"
          >
            {loading ? "처리 중…" : mode === "login" ? "로그인" : "회원가입"}
          </button>
        </form>

        <div className="text-center mt-3">
          <button
            onClick={() => setMode(mode === "login" ? "register" : "login")}
            className="text-sm text-cream-600 hover:text-cream-800 underline underline-offset-2"
          >
            {mode === "login" ? "계정이 없으신가요? 회원가입" : "이미 계정이 있으신가요? 로그인"}
          </button>
        </div>

        <div className="flex items-center gap-3 my-5">
          <div className="flex-1 h-px bg-cream-200" />
          <span className="text-xs text-cream-400">또는</span>
          <div className="flex-1 h-px bg-cream-200" />
        </div>

        <div className="space-y-2">
          {SOCIALS.map((s) => (
            <button
              key={s.id}
              onClick={() => social(s.id)}
              style={{ backgroundColor: s.bg, color: s.fg }}
              className="w-full py-2.5 rounded-lg text-sm font-semibold border border-cream-200 hover:brightness-95 transition"
            >
              {s.label}
            </button>
          ))}
        </div>
        {/* 소셜 첫 가입자는 로그인 직후 약관 동의 화면을 거친다(AuthGate) */}
        <p className="text-xs text-cream-400 text-center mt-3">
          소셜 계정으로 처음 시작하면 약관 동의 후 가입됩니다.
          <br />
          <LegalLinks onOpen={setLegal} className="text-cream-500" />
        </p>
        {legal && <LegalModal slug={legal} onClose={() => setLegal(null)} />}

        {/* 서버 주소 설정 — 테스트용 APK 에서만 노출. 스토어 빌드(VITE_API_URL 내장)는 렌더링 안 함 */}
        {!hasBuiltInServer && (
        <div className="mt-6 pt-4 border-t border-cream-100">
          {!showServer ? (
            <button
              onClick={() => setShowServer(true)}
              className="w-full text-xs text-cream-400 hover:text-cream-600"
            >
              ⚙️ 서버 설정 {getApiBase() ? `(${getApiBase().replace(/^https?:\/\//, "")})` : ""}
            </button>
          ) : (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-cream-700">서버 주소</div>
              <p className="text-xs text-cream-500">
                배포한 가계부 서버 주소를 입력하세요. (예: https://my-budget.onrender.com)
              </p>
              <input
                type="url"
                inputMode="url"
                autoCapitalize="off"
                autoCorrect="off"
                placeholder="https://"
                value={serverInput}
                onChange={(e) => setServerInput(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-cream-200 text-sm focus:outline-none focus:ring-2 focus:ring-cream-400"
              />
              <div className="flex gap-2">
                <button
                  onClick={saveServer}
                  disabled={checking}
                  className="flex-1 py-2 rounded-lg bg-cream-700 text-white text-sm font-semibold hover:bg-cream-800 disabled:opacity-60"
                >
                  {checking ? "연결 확인 중…" : "연결 확인 후 저장"}
                </button>
                {!needsServerUrl() && (
                  <button
                    onClick={() => setShowServer(false)}
                    className="px-3 py-2 rounded-lg border border-cream-200 text-sm text-cream-600"
                  >
                    닫기
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
        )}
      </div>
    </div>
  );
}
