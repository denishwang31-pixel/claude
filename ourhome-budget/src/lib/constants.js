/* 앱 전역 상수 — 여러 화면과 서버 함수(functions/shared 로 복사됨)가 같이 쓴다 */

export const APP_NAME = '우리집 가계부';

/** 약관 버전 — legalText.js 내용을 크게 바꾸면 올린다. users/{uid}.termsVersion 과 다르면 동의 화면 */
export const LEGAL_VERSION = '1';

/** 계정 삭제 확인 문구 — 정확히 입력해야 삭제 버튼이 열린다 */
export const DELETE_CONFIRM_WORD = '탈퇴';

/** 초대 코드 — 헷갈리는 글자(0/O, 1/I/L) 뺀 대문자·숫자 8자리, 7일 유효 */
export const INVITE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const INVITE_LEN = 8;
export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Cloud Functions 리전 — 서울 */
export const FUNCTIONS_REGION = 'asia-northeast3';
