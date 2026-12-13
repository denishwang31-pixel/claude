/* 중복 판별용 해시 — 보안용이 아니다(같은 거래를 두 번 올렸는지 알아보는 지문).
   cyrb53 두 번(시드 다름) → 26자 16진수. 휴대폰(Hermes)·node 모두 같은 값.
   거래 문서 id 로 쓴다 → 같은 파일을 다시 올려도 같은 문서라 두 번 들어가지 않는다. */
function cyrb53(str, seed = 0) {
  let h1 = 0xdeadbeef ^ seed; let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i += 1) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
}

/** 거래 지문: 날짜|시간|내용|금액 (기존 웹 앱 dedupHash 와 같은 재료) */
export function txFingerprint({ date, time, content, amount }) {
  const key = `${date}|${time || ''}|${String(content || '').trim()}|${Number(amount)}`;
  return `t${cyrb53(key, 1)}${cyrb53(key, 2).slice(0, 11)}`;
}
