import React from "react";
import { trpc, needsServerUrl } from "../lib/trpc";
import Home from "../pages/Home";
import Login from "../pages/Login";
import { TermsConsentScreen } from "./TermsConsent";

const Loading = () => (
  <div className="min-h-screen bg-cream-50 flex items-center justify-center">
    <p className="text-cream-500 text-sm">불러오는 중…</p>
  </div>
);

/** 로그인 여부에 따라 로그인 화면 / 약관 동의 / 앱 화면을 전환한다. */
export function AuthGate() {
  // 앱에 서버 주소가 아직 없으면 재시도 없이 곧바로 로그인(서버 설정) 화면으로.
  const { data: user, isLoading } = trpc.budget.me.useQuery(undefined, {
    retry: needsServerUrl() ? false : 1,
  });
  const status = trpc.account.status.useQuery(undefined, { enabled: !!user });

  if (isLoading) return <Loading />;
  if (!user) return <Login />;
  if (status.isLoading) return <Loading />;
  // 소셜 로그인 첫 가입 / 약관 개정 후 → 동의 받기 (조회 실패 시엔 막지 않는다)
  if (status.data && !status.data.termsAccepted) return <TermsConsentScreen />;
  return <Home />;
}
