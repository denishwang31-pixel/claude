/* 밖으로 나가는 동작(링크·전화·공유·복사)을 한 곳에서. 스토어 앱과 토스 미니앱이 다르게 동작한다.

   앱인토스 「서비스 오픈 정책」은 사용자를 토스 밖(외부 웹·다른 앱)으로 보내는 것과
   자사 앱 설치 유도를 제한한다. 그래서 토스판은 features.js 의 TOSS_LINKS 로 링크 종류별로 켜고 끈다.
   꺼진 링크는 버튼 대신 "주소 복사"·"번호 복사"로 바꿔 보여 준다. */
import { Linking, Share } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { IS_TOSS } from './target.js';
import { TOSS_LINKS } from './features.js';
import { tossCopy, tossOpen, tossShare } from './toss';

/* kind: 'map'(카카오맵·네이버 지도 검색) · 'place'(가게 상세·예약 화면) · 'tel'(전화) · 'legal'(처리방침 웹) */
export const canOpen = (kind) => !IS_TOSS || !!TOSS_LINKS[kind];

export function openLink(url) {
  return (IS_TOSS ? tossOpen(url) : Linking.openURL(url)).catch(() => {});
}

export function shareText(message) {
  return (IS_TOSS ? tossShare(message) : Share.share({ message })).catch(() => {});
}

export async function copyText(text) {
  try { await (IS_TOSS ? tossCopy(text) : Clipboard.setStringAsync(text)); return true; } catch (e) { return false; }
}
