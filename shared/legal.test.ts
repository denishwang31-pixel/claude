import { describe, it, expect } from "vitest";
import { fillLegal, BLANK, renderLegalHtml, PRIVACY_POLICY, TERMS_OF_SERVICE, LEGAL_INFO } from "./legal.js";

describe("약관 자리표시자", () => {
  it("빈 값은 빈칸 표시로 남긴다 (운영자 이름·리전 등은 비워 둠)", () => {
    expect(LEGAL_INFO.operatorName).toBe("");
    expect(LEGAL_INFO.serverRegion).toBe("");
    expect(fillLegal("운영자: {operatorName}")).toBe(`운영자: ${BLANK}`);
  });
  it("모르는 키는 그대로 둔다", () => {
    expect(fillLegal("{unknownKey}")).toBe("{unknownKey}");
  });
});

describe("약관 웹 페이지", () => {
  it("모든 섹션 제목을 포함하고 HTML 을 이스케이프한다", () => {
    for (const doc of [PRIVACY_POLICY, TERMS_OF_SERVICE]) {
      const html = renderLegalHtml(doc);
      expect(html.startsWith("<!doctype html>")).toBe(true);
      for (const s of doc.sections) expect(html).toContain(s.heading.replace(/&/g, "&amp;"));
    }
    const html = renderLegalHtml({ ...PRIVACY_POLICY, intro: "<script>x</script>" });
    expect(html).not.toContain("<script>x</script>");
    expect(html).toContain("&lt;script&gt;");
  });
  it("개인정보처리방침에 삭제 방법·국외 이전 리전 항목이 있다", () => {
    const html = renderLegalHtml(PRIVACY_POLICY);
    expect(html).toContain("/account/delete");
    expect(html).toContain("보관 위치(리전)");
  });
});
