import { createCipheriv, createDecipheriv, createHash, createPrivateKey, randomBytes, sign } from "crypto";
import { ENV } from "./env.js";

// Apple "Sign in with Apple" 은 다른 소셜과 달리 client_secret 을 정적 문자열이 아니라
// ES256(P-256)으로 서명한 JWT 로 만들어야 한다. 외부 JWT 라이브러리 없이 Node 내장
// crypto 로 생성한다.

function base64url(input: Buffer | string): string {
  return Buffer.from(input).toString("base64url");
}

/** Apple 토큰 교환에 쓸 client_secret(JWT, ES256) 생성. 유효기간 1시간. */
export function makeAppleClientSecret(): string {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "ES256", kid: ENV.appleKeyId, typ: "JWT" };
  const payload = {
    iss: ENV.appleTeamId,
    iat: now,
    exp: now + 3600,
    aud: "https://appleid.apple.com",
    sub: ENV.appleClientId, // Services ID
  };
  const signingInput = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(payload))}`;

  // .p8 키 내용. 환경변수에 한 줄로 넣기 위해 \n 을 실제 줄바꿈으로 복원.
  const pem = ENV.applePrivateKey.replace(/\\n/g, "\n");
  const key = createPrivateKey(pem);

  // ES256 JOSE 서명은 raw R||S(64바이트) 형식이어야 한다 → dsaEncoding: ieee-p1363
  const signature = sign("sha256", Buffer.from(signingInput), {
    key,
    dsaEncoding: "ieee-p1363",
  });
  return `${signingInput}.${base64url(signature)}`;
}

/** Apple id_token(JWT)의 payload 를 디코드. (토큰은 Apple 토큰 엔드포인트에서 TLS 로
 *  직접 받은 것이므로 여기서는 payload 만 읽는다.) */
export function decodeAppleIdToken(idToken: string): { sub: string; email?: string; email_verified?: string | boolean } {
  const parts = idToken.split(".");
  if (parts.length < 2) throw new Error("invalid id_token");
  return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
}

// ── refresh_token 보관/철회 ─────────────────────────────────────
// 앱스토어 심사 지침 5.1.1(v): 애플 로그인 계정을 삭제하면 애플 토큰도 철회해야 한다.
// 토큰은 DB 에 평문으로 두지 않고 AES-256-GCM 으로 암호화한다.
// 키: TOKEN_ENCRYPTION_KEY(있으면) 또는 SESSION_SECRET 에서 유도.

function tokenKey(): Buffer {
  const secret = process.env.TOKEN_ENCRYPTION_KEY || ENV.sessionSecret;
  return createHash("sha256").update(`apple-refresh-token:${secret}`).digest();
}

export function encryptToken(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", tokenKey(), iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `v1.${iv.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${enc.toString("base64url")}`;
}

export function decryptToken(stored: string): string | null {
  try {
    const [v, iv, tag, data] = stored.split(".");
    if (v !== "v1" || !iv || !tag || !data) return null;
    const decipher = createDecipheriv("aes-256-gcm", tokenKey(), Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

/** 애플 토큰 철회 (https://appleid.apple.com/auth/revoke). 성공 여부만 돌려주고 예외는 던지지 않는다. */
export async function revokeAppleToken(refreshToken: string): Promise<boolean> {
  if (!ENV.appleClientId || !ENV.applePrivateKey) return false;
  try {
    const res = await fetch("https://appleid.apple.com/auth/revoke", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: ENV.appleClientId,
        client_secret: makeAppleClientSecret(),
        token: refreshToken,
        token_type_hint: "refresh_token",
      }),
      signal: AbortSignal.timeout(10_000),
    });
    return res.ok;
  } catch (e) {
    console.warn("[Auth] Apple revoke failed:", e instanceof Error ? e.message : e);
    return false;
  }
}
