/* 앱인토스 SDK 자리 — 네이티브(스토어 앱) 빌드용 빈 껍데기.
   웹 빌드에서는 같은 이름의 toss.web.js 가 대신 들어간다(Metro 플랫폼 확장자). */
export const tossSdk = false;
export async function tossAskLocation() { return false; }
export async function tossCoords() { return { error: 'fail' }; }
export async function tossOpen() { throw new Error('no toss'); }
export async function tossShare() { throw new Error('no toss'); }
export async function tossCopy() { throw new Error('no toss'); }
export function tossHaptic() {}
export function tossOnBack() { return () => {}; }
export async function tossClose() {}
