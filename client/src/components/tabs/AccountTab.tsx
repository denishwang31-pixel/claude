import React, { useState } from "react";
import { trpc } from "../../lib/trpc";
import { toast } from "sonner";
import { LegalModal, type LegalSlug } from "../LegalModal";

const LOGIN_LABEL: Record<string, string> = {
  email: "이메일", kakao: "카카오", naver: "네이버", google: "구글", apple: "애플", dev: "개발용",
};

/** 계정 정보 · 약관 보기 · 회원 탈퇴 */
export function AccountTab() {
  const utils = trpc.useUtils();
  const { data: me } = trpc.budget.me.useQuery();
  const { data: status } = trpc.account.status.useQuery();
  const [legal, setLegal] = useState<LegalSlug | null>(null);
  const [step, setStep] = useState<"idle" | "confirm">("idle");
  const [confirmText, setConfirmText] = useState("");
  const [groupAction, setGroupAction] = useState<"transfer" | "dissolve" | "">("");
  const [newOwner, setNewOwner] = useState<number | "">("");

  const deletion = status?.deletion;
  const needsGroupChoice = !!deletion?.ownerWithMembers;

  const deleteM = trpc.account.delete.useMutation({
    onSuccess: async () => {
      toast.success("탈퇴가 완료되었습니다. 그동안 이용해 주셔서 감사합니다.");
      // 세션이 끝났으므로 캐시를 비우고 로그인 화면으로
      await utils.invalidate();
    },
    onError: (e) => toast.error(e.message || "탈퇴에 실패했습니다."),
  });

  const canSubmit =
    confirmText.trim() === "탈퇴" &&
    (!needsGroupChoice || groupAction !== "") &&
    !deleteM.isPending;

  function submit() {
    if (!canSubmit) return;
    deleteM.mutate({
      confirm: "탈퇴",
      groupAction: needsGroupChoice ? (groupAction as "transfer" | "dissolve") : undefined,
      newOwnerUserId: groupAction === "transfer" && newOwner !== "" ? newOwner : undefined,
    });
  }

  const memberLabel = (m: { name: string | null; email: string | null }) => m.name || m.email || "이름 없음";

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h2 className="font-serif text-lg font-bold text-cream-800">계정</h2>
      </div>

      <div className="bg-white border border-cream-200 rounded-xl p-5 space-y-2 text-sm">
        <div className="flex justify-between"><span className="text-cream-500">이름</span><span className="text-cream-800">{me?.name || "-"}</span></div>
        <div className="flex justify-between"><span className="text-cream-500">이메일</span><span className="text-cream-800">{me?.email || "-"}</span></div>
        <div className="flex justify-between">
          <span className="text-cream-500">로그인 방법</span>
          <span className="text-cream-800">{LOGIN_LABEL[me?.loginMethod ?? ""] ?? me?.loginMethod ?? "-"}</span>
        </div>
      </div>

      <div className="bg-white border border-cream-200 rounded-xl divide-y divide-cream-100 text-sm">
        <button onClick={() => setLegal("terms")} className="w-full text-left px-5 py-3 hover:bg-cream-50 flex justify-between">
          <span>이용약관</span><span className="text-cream-400">›</span>
        </button>
        <button onClick={() => setLegal("privacy")} className="w-full text-left px-5 py-3 hover:bg-cream-50 flex justify-between">
          <span>개인정보처리방침</span><span className="text-cream-400">›</span>
        </button>
      </div>

      <div className="bg-white border border-red-200 rounded-xl p-5 space-y-3">
        <h3 className="font-semibold text-red-700">회원 탈퇴</h3>
        <p className="text-sm text-cream-600">
          탈퇴하면 계정과 거래 내역·분류 규칙·예산·설정·숨긴 계좌·가족 그룹 구성원 정보가 <b>즉시 삭제되며 되돌릴 수 없습니다.</b>
          {me?.loginMethod === "apple" && " 애플 계정 연결도 함께 해제합니다."}
        </p>

        {step === "idle" ? (
          <button
            onClick={() => setStep("confirm")}
            className="px-4 py-2 rounded-lg border border-red-300 text-sm font-semibold text-red-700 hover:bg-red-50"
          >
            회원 탈퇴
          </button>
        ) : (
          <div className="space-y-4">
            {deletion?.isMember && (
              <p className="text-sm text-cream-600 bg-cream-50 rounded-lg p-3">
                가족 그룹 구성원입니다. 탈퇴해도 <b>그룹 가계부는 소유자 계정에 남고</b>, 그룹에서 내 정보만 빠집니다.
              </p>
            )}

            {needsGroupChoice && (
              <fieldset className="space-y-2 bg-cream-50 rounded-lg p-3">
                <legend className="text-sm font-semibold text-cream-800 mb-1">
                  내가 만든 가족 그룹에 {deletion!.members.length}명이 있습니다. 그룹 가계부를 어떻게 할까요?
                </legend>
                <label className="flex items-start gap-2 text-sm cursor-pointer">
                  <input type="radio" name="groupAction" checked={groupAction === "transfer"} onChange={() => setGroupAction("transfer")} className="mt-1" />
                  <span>
                    <b>다른 구성원에게 넘기기</b> — 그룹과 가계부가 그대로 유지되고, 선택한 구성원이 새 소유자가 됩니다.
                  </span>
                </label>
                {groupAction === "transfer" && (
                  <select
                    value={newOwner === "" ? "" : String(newOwner)}
                    onChange={(e) => setNewOwner(e.target.value ? Number(e.target.value) : "")}
                    className="ml-6 px-3 py-2 rounded-lg border border-cream-200 text-sm bg-white"
                  >
                    <option value="">가장 먼저 참여한 구성원 ({memberLabel(deletion!.members[0])})</option>
                    {deletion!.members.map((m) => (
                      <option key={m.userId} value={m.userId}>{memberLabel(m)}</option>
                    ))}
                  </select>
                )}
                <label className="flex items-start gap-2 text-sm cursor-pointer">
                  <input type="radio" name="groupAction" checked={groupAction === "dissolve"} onChange={() => setGroupAction("dissolve")} className="mt-1" />
                  <span>
                    <b>그룹 가계부 삭제</b> — 그룹을 해체하고 함께 쓰던 가계부를 모두 삭제합니다. 구성원들은 각자 그룹 참여 전 가계부로 돌아갑니다.
                  </span>
                </label>
              </fieldset>
            )}

            <div className="space-y-1">
              <label className="text-sm text-cream-700" htmlFor="confirm-delete">
                확인을 위해 <b>탈퇴</b> 를 입력하세요.
              </label>
              <input
                id="confirm-delete"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder="탈퇴"
                className="w-full px-3 py-2 rounded-lg border border-cream-200 text-sm focus:outline-none focus:ring-2 focus:ring-red-300"
              />
            </div>
            <div className="flex gap-2">
              <button
                onClick={submit}
                disabled={!canSubmit}
                className="flex-1 py-2 rounded-lg bg-red-600 text-white text-sm font-semibold hover:bg-red-700 disabled:opacity-50"
              >
                {deleteM.isPending ? "삭제 중…" : "모든 데이터 삭제하고 탈퇴"}
              </button>
              <button
                onClick={() => { setStep("idle"); setConfirmText(""); setGroupAction(""); setNewOwner(""); }}
                className="px-4 py-2 rounded-lg border border-cream-200 text-sm text-cream-600"
              >
                취소
              </button>
            </div>
          </div>
        )}
      </div>

      {legal && <LegalModal slug={legal} onClose={() => setLegal(null)} />}
    </div>
  );
}
