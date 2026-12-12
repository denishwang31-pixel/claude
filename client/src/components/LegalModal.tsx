import React, { useEffect } from "react";
import { LEGAL_DOCS, LEGAL_VERSION, fillLegal, type LegalBlock } from "@shared/legal";

export type LegalSlug = "privacy" | "terms";

/** 앱 안에서 보는 개인정보처리방침 · 이용약관 (서버 /privacy, /terms 와 같은 내용) */
export function LegalModal({ slug, onClose }: { slug: LegalSlug; onClose: () => void }) {
  const doc = LEGAL_DOCS[slug];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const block = (b: LegalBlock, i: number) =>
    Array.isArray(b) ? (
      <ul key={i} className="list-disc pl-5 space-y-1">
        {b.map((li, j) => <li key={j}>{fillLegal(li)}</li>)}
      </ul>
    ) : (
      <p key={i}>{fillLegal(b)}</p>
    );

  return (
    <div className="fixed inset-0 z-[60] bg-black/40 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={doc.title}
        className="bg-white w-full sm:max-w-2xl max-h-[90vh] rounded-t-2xl sm:rounded-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3 border-b border-cream-200">
          <h2 className="font-serif text-lg font-bold text-cream-800">{doc.title}</h2>
          <button onClick={onClose} className="px-3 py-1 rounded-lg text-sm text-cream-600 hover:bg-cream-100">닫기</button>
        </div>
        <div className="overflow-y-auto px-5 py-4 text-sm leading-relaxed text-cream-800 space-y-3">
          <p className="text-xs text-cream-500">버전 {LEGAL_VERSION} · 시행일 {fillLegal("{effectiveDate}")}</p>
          <p>{fillLegal(doc.intro)}</p>
          {doc.sections.map((s) => (
            <section key={s.heading} className="space-y-2 pt-2">
              <h3 className="font-semibold text-cream-800">{s.heading}</h3>
              {s.body.map(block)}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

/** 약관 링크 두 개 (작은 글씨) */
export function LegalLinks({ onOpen, className = "" }: { onOpen: (s: LegalSlug) => void; className?: string }) {
  return (
    <span className={className}>
      <button type="button" onClick={() => onOpen("terms")} className="underline underline-offset-2 hover:text-cream-800">이용약관</button>
      {" · "}
      <button type="button" onClick={() => onOpen("privacy")} className="underline underline-offset-2 hover:text-cream-800">개인정보처리방침</button>
    </span>
  );
}
