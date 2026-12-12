import { describe, it, expect } from "vitest";
import { encryptToken, decryptToken } from "./appleAuth.js";

describe("애플 refresh_token 암호화 보관", () => {
  it("암호화 → 복호화 왕복", () => {
    const enc = encryptToken("r.abc-123");
    expect(enc).not.toContain("r.abc-123");
    expect(decryptToken(enc)).toBe("r.abc-123");
  });
  it("같은 값도 매번 다른 암호문(IV 무작위)", () => {
    expect(encryptToken("t")).not.toBe(encryptToken("t"));
  });
  it("변조·형식 오류는 null", () => {
    const enc = encryptToken("token");
    const parts = enc.split(".");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(decryptToken(parts.join("."))).toBeNull();
    expect(decryptToken("garbage")).toBeNull();
  });
});
