import React, { useState } from "react";
import { trpc, apiUrl } from "../lib/trpc";
import { toast } from "sonner";
import { LegalModal, type LegalSlug } from "./LegalModal";

/** 동의 체크박스 한 줄 (필수 항목). 회원가입 폼과 동의 화면이 같이 쓴다. */
export function ConsentCheckbox({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  const [open, setOpen] = useState<LegalSlug | null>(null);
  return (
    <>
      <label className="flex items-start gap-2 text-sm text-cream-700 cursor-pointer select-none">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="mt-0.5 h-4 w-4 accent-cream-700"
        />
        <span>
          (필수){" "}
          <button type="button" onClick={(e) => { e.preventDefault(); setOpen("terms"); }} className="underline underline-offset-2">이용약관</button>
          {" 및 "}
          <button type="button" onClick={(e) => { e.preventDefault(); setOpen("privacy"); }} className="underline underline-offset-2">개인정보처리방침</button>
          에 동의하며, 만 14세 이상입니다.
        </span>
      </label>
      {open && <LegalModal slug={open} onClose={() => setOpen(null)} />}
    </>
  );
}

/**
 * 로그인은 됐지만 현재 버전 약관에 동의하지 않은 사용자(소셜 로그인 첫 가입, 약관 개정 후)에게
 * 앱 화면 대신 보여주는 동의 화면.
 */
export function TermsConsentScreen() {
  const utils = trpc.useUtils();
  const [agree, setAgree] = useState(false);
  const agreeM = trpc.account.agreeTerms.useMutation({
    onSuccess: () => utils.account.status.invalidate(),
    onError: () => toast.error("저장에 실패했습니다. 다시 시도해 주세요."),
  });

  async function decline() {
    await fetch(apiUrl("/auth/logout"), { method: "POST", credentials: "include" }).catch(() => {});
    await utils.invalidate();
  }

  return (
    <div className="min-h-screen bg-cream-50 flex items-center justify-center px-4">
      <div className="w-full max-w-sm bg-white rounded-2xl shadow-sm border border-cream-200 p-7 space-y-5">
        <div className="text-center">
          <h1 className="font-serif text-2xl font-bold text-cream-800">약관 동의</h1>
          <p className="text-sm text-cream-500 mt-1">우리집 가계부를 쓰려면 아래 내용에 동의해 주세요.</p>
        </div>
        <ConsentCheckbox checked={agree} onChange={setAgree} />
        <button
          onClick={() => agreeM.mutate()}
          disabled={!agree || agreeM.isPending}
          className="w-full py-2.5 rounded-lg bg-cream-700 text-white text-sm font-semibold hover:bg-cream-800 disabled:opacity-50"
        >
          {agreeM.isPending ? "저장 중…" : "동의하고 시작하기"}
        </button>
        <button onClick={decline} className="w-full text-xs text-cream-500 hover:text-cream-700">
          동의하지 않음 (로그아웃)
        </button>
      </div>
    </div>
  );
}
