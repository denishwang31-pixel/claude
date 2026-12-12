import React, { useEffect, useRef, useState } from "react";

export interface HeaderTab {
  id: string;
  label: string;
}

interface Props {
  tabs: HeaderTab[];
  activeTab: string;
  onTabChange: (id: string) => void;
  showDashboardActions: boolean;
  onUploadToggle: () => void;
  onSmsOpen: () => void;
  ownerFilter: "" | "동현" | "혜진";
  onOwnerChange: (o: "" | "동현" | "혜진") => void;
  onDiagnostics: () => void;
  theme: string;
  onToggleTheme: () => void;
  lockOn: boolean;
  onToggleLock: () => void;
  onLogout: () => void;
}

const btn = "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium border border-cream-200 text-cream-600 hover:bg-cream-100 transition-colors whitespace-nowrap";
const OWNERS = [["", "전체"], ["동현", "동현"], ["혜진", "혜진"]] as const;
type Owner = "" | "동현" | "혜진";

function OwnerFilter({ value, onChange, full = false }: { value: Owner; onChange: (o: Owner) => void; full?: boolean }) {
  return (
    <div className={`flex items-center rounded-lg border border-cream-200 overflow-hidden ${full ? "w-full" : ""}`}>
      {OWNERS.map(([val, label]) => (
        <button
          key={label}
          onClick={() => onChange(val as Owner)}
          className={`${full ? "flex-1" : ""} px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors ${
            value === val ? "bg-cream-700 text-white" : "text-cream-500 hover:bg-cream-100"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function AppHeader(p: Props) {
  // 휴대폰 폭(md 미만)에서는 보조 버튼을 '메뉴' 안으로 접는다
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setMenuOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  // 메뉴 항목을 누르면 동작 후 메뉴를 닫는다
  const run = (fn: () => void) => () => { setMenuOpen(false); fn(); };
  const themeLabel = p.theme === "light" ? "다크 모드" : "라이트 모드";
  const themeIcon = p.theme === "light" ? "🌙" : "☀️";
  const menuItem = "w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm text-cream-700 hover:bg-cream-100 text-left whitespace-nowrap";

  return (
    <header className="bg-white border-b border-cream-200 shadow-sm sticky top-0 z-40">
      <div className="max-w-6xl mx-auto px-4 flex items-center justify-between gap-2 h-14">
        <h1 className="font-serif text-lg md:text-xl font-bold text-cream-800 truncate min-w-0">가계부 대시보드</h1>
        <div className="flex items-center gap-2 md:gap-3 shrink-0">
          {p.showDashboardActions && (
            <>
              <button
                onClick={p.onUploadToggle}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium bg-cream-700 text-white hover:bg-cream-800 transition-colors whitespace-nowrap"
                aria-label="데이터 업로드"
              >
                <span>+</span><span className="hidden sm:inline md:hidden">업로드</span><span className="hidden md:inline">데이터 업로드</span>
              </button>
              <button onClick={p.onSmsOpen} className={btn} title="결제 문자를 붙여넣어 빠르게 입력" aria-label="문자 입력">
                <span>💬</span><span className="hidden md:inline">문자 입력</span>
              </button>
            </>
          )}

          {/* ── 넓은 화면: 전부 펼쳐 보이기 ── */}
          <div className="hidden md:flex items-center gap-3">
            {/* 소유자 필터 (모든 화면에 적용) */}
            <OwnerFilter value={p.ownerFilter} onChange={p.onOwnerChange} />
            <button onClick={p.onDiagnostics} className={btn} title="시스템 진단 (속도/규칙 수 확인)">
              <span>🔧</span><span>진단</span>
            </button>
            <button
              onClick={p.onToggleTheme}
              className={btn}
              title="테마 전환"
              aria-label={p.theme === "light" ? "다크 모드로 전환" : "라이트 모드로 전환"}
            >
              <span>{themeIcon}</span>
              <span>{themeLabel}</span>
            </button>
            <button
              onClick={p.onToggleLock}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors whitespace-nowrap ${
                p.lockOn ? "border-cream-700 bg-cream-700 text-white" : "border-cream-200 text-cream-600 hover:bg-cream-100"
              }`}
              title="앱 생체 잠금 (Face ID/지문) — 앱에서만 동작"
            >
              <span>{p.lockOn ? "🔒" : "🔓"}</span><span>잠금</span>
            </button>
            <button onClick={p.onLogout} className={btn} title="로그아웃">
              <span>로그아웃</span>
            </button>
          </div>

          {/* ── 휴대폰 폭: 메뉴 버튼 하나로 접기 ── */}
          <div className="relative md:hidden" ref={menuRef}>
            <button
              onClick={() => setMenuOpen((v) => !v)}
              className={`relative ${btn} px-2.5`}
              aria-label="메뉴"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
            >
              <span aria-hidden className="text-base leading-none">☰</span>
              {/* 소유자 필터가 걸려 있으면 점으로 표시 */}
              {p.ownerFilter && <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-cream-700 border-2 border-white" />}
            </button>
            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-full mt-2 w-64 max-w-[calc(100vw-2rem)] bg-white border border-cream-200 rounded-xl shadow-lg p-2 space-y-1"
              >
                <div className="px-1 pt-1 pb-2">
                  <div className="text-xs text-cream-500 mb-1.5">보기: 사용자</div>
                  <OwnerFilter value={p.ownerFilter} onChange={(o) => { p.onOwnerChange(o); setMenuOpen(false); }} full />
                </div>
                <div className="border-t border-cream-100" />
                <button role="menuitem" onClick={run(p.onDiagnostics)} className={menuItem}><span>🔧</span><span>진단</span></button>
                <button role="menuitem" onClick={run(p.onToggleTheme)} className={menuItem}><span>{themeIcon}</span><span>{themeLabel}</span></button>
                <button role="menuitem" onClick={run(p.onToggleLock)} className={menuItem}>
                  <span>{p.lockOn ? "🔒" : "🔓"}</span><span>생체 잠금 {p.lockOn ? "끄기" : "켜기"}</span>
                </button>
                <div className="border-t border-cream-100" />
                <button role="menuitem" onClick={run(p.onLogout)} className={menuItem}><span>↩︎</span><span>로그아웃</span></button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Tab bar */}
      <div className="max-w-6xl mx-auto px-4">
        <div className="flex gap-1 overflow-x-auto pb-0">
          {p.tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => p.onTabChange(tab.id)}
              className={`px-3 md:px-4 py-2.5 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                p.activeTab === tab.id ? "border-cream-700 text-cream-800" : "border-transparent text-cream-500 hover:text-cream-700"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>
    </header>
  );
}
