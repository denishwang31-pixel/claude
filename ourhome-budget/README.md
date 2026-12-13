# 우리집 가계부 — Expo + Firebase 판 (Court 구조)

기존 웹/Capacitor 앱(저장소 루트)을 **Court(tennis-match)와 같은 구조**로 다시 만든 앱입니다.
기존 앱은 그대로 두었고, 이 폴더가 새 앱입니다.

| 항목 | 값 |
|---|---|
| 앱 | Expo SDK 54 · React Native 0.81 · expo-router (Court 와 같은 버전) |
| 서버 | Firebase — Auth · Firestore(서울 asia-northeast3) · Cloud Functions · Hosting (**가계부 전용 새 프로젝트**) |
| 앱 ID | `io.github.denishwang31pixel.budget` (기존과 같음, 바꾸지 않음) · 딥링크 `ourhomebudget://` |
| Android | targetSdk 36 · minSdk 24 |
| 로그인 | 이메일(인증 메일) · 구글 · 애플(iOS) · 카카오 · 네이버 |

## 기능 (기존 앱에서 옮긴 것)
거래 내역(검색·필터) · 직접 입력/고치기 · 카드사·은행·뱅크샐러드 **엑셀 올리기/내려받기** · **결제 문자 붙여넣기** ·
키워드 자동 분류 + 내 분류 규칙 · 통계(6개월·카테고리·결제수단·정기 결제) · **예산**(80%·100% 알림) ·
**가족 공유**(초대 코드) · 카드·계좌 숨기기 · **Face ID·지문 잠금** + 최근 앱 화면 가리기 · **약관 동의** ·
**회원 탈퇴**(+ 애플 토큰 철회, 카카오·네이버·구글 연결 끊기) · **웹 계정 삭제 요청 페이지** · 개인정보처리방침

> 바뀐 점: 사람 이름이 박힌 카테고리(교육_서준 등)는 일반 카테고리 + 거래의 **'누가'(가족 구성원)** 로 바꿨습니다.
> 화면 상단 '전체/○○' 로 누가 쓴 돈만 볼 수 있습니다.

## 폴더
```
app/                 화면 (expo-router) — (tabs)/ 홈·내역·통계·예산·더보기, tx·import·sms·family·account …
src/lib/             순수 로직(분류·문자·엑셀·통계·해시·약관) + Firestore(store.js)·인증(auth.js)·소셜(Court)
functions/           Cloud Functions — 가족 초대·들어가기·나가기, 회원 탈퇴, 웹 삭제 요청, 카카오/네이버 로그인
firestore.rules      보안 규칙 — 가계부는 구성원만
scripts/             검사(test-*.mjs, e2e-functions.mjs) · 웹 페이지(build-legal.mjs) · 데모 계정
```

## 검사 (계정 없이 돌아감)
```bash
cd ourhome-budget && npm ci && npm ci --prefix functions
npm test            # 로직·통계·가족/탈퇴 판단·임포트 정합성
npm run test:rules  # 보안 규칙 (Firestore 에뮬레이터, 자바 필요)
npm run test:e2e    # 서버 함수 끝까지 (Auth·Firestore·Functions 에뮬레이터)
```
GitHub Actions: **가계부 앱 검증**(위 전부 + 앱 번들) · **가계부 앱 빌드 확인**(prebuild → APK·iOS 컴파일)은 푸시마다 자동.

---

## 직접 하셔야 할 일 (코드로 끝낼 수 없는 것)

### 1. 새 Firebase 프로젝트
1. console.firebase.google.com → **프로젝트 추가** (예: `ourhome-budget`)
2. **Firestore 만들기 → 위치 `asia-northeast3 (서울)`** — 한 번 정하면 못 바꿉니다
3. **요금제 Blaze**로 변경 — Cloud Functions(가족 초대·탈퇴·카카오/네이버 로그인)에 필요합니다
   (가정용 규모면 무료 사용량 안에서 대부분 0원이지만, 결제 수단 등록은 직접 하셔야 합니다)
4. **Authentication → 로그인 방법**: 이메일/비밀번호, Google, Apple 사용 설정
5. **프로젝트 설정 → 내 앱 → 웹 앱 추가** → SDK 구성 값 6개를 GitHub Secrets 에 (아래 3번)
6. **프로젝트 설정 → 서비스 계정 → 새 비공개 키** → JSON 전체를 `BUDGET_FIREBASE_SERVICE_ACCOUNT` 에
   (⚠️ 파일은 저장소에 넣지 마세요)

### 2. EAS(Expo) 프로젝트
Court 와 같은 Expo 계정이면 `EXPO_TOKEN` 은 이미 있습니다. 가계부용 프로젝트만 새로 만듭니다.
```bash
cd ourhome-budget && npx eas-cli init     # 나온 프로젝트 ID → BUDGET_EAS_PROJECT_ID
```
첫 안드로이드 빌드 전에 expo.dev → 프로젝트 → Credentials → Android 키스토어를 만들어 두세요(Court 때와 같음).

### 3. GitHub Secrets (저장소 Settings → Secrets → Actions)
Court 와 같은 저장소라 **이름 앞에 `BUDGET_`** 을 붙였습니다(Court 값과 섞이지 않게).

| 이름 | 값 | 필수 |
|---|---|---|
| `BUDGET_FIREBASE_API_KEY` · `_AUTH_DOMAIN` · `_PROJECT_ID` · `_STORAGE_BUCKET` · `_MESSAGING_SENDER_ID` · `_APP_ID` | 1-5 의 웹 앱 SDK 값 | ✔ |
| `BUDGET_FIREBASE_SERVICE_ACCOUNT` | 1-6 의 JSON | 배포 |
| `BUDGET_EAS_PROJECT_ID` | 2 의 프로젝트 ID | 빌드 |
| `EXPO_TOKEN` | expo.dev 액세스 토큰 (Court 와 공유) | 빌드 |
| `BUDGET_GOOGLE_WEB_CLIENT_ID` · `BUDGET_GOOGLE_ANDROID_CLIENT_ID` | 구글 로그인 | 선택 |
| `BUDGET_KAKAO_REST_KEY` · `BUDGET_KAKAO_NATIVE_KEY` · `BUDGET_KAKAO_CLIENT_SECRET` | 카카오 로그인 | 선택 |
| `BUDGET_NAVER_CLIENT_ID` · `BUDGET_NAVER_CLIENT_SECRET` | 네이버 로그인 | 선택 |
| `BUDGET_APPLE_SERVICE_ID` | (iOS 는 비워도 됨) | 선택 |

소셜 로그인 콘솔 등록 방법은 앱의 `src/lib/social.js` 맨 아래 `SETUP` 에 순서대로 적혀 있습니다(Court 와 같음).
콜백 주소는 `https://<Firebase 프로젝트 ID>.web.app/auth/kakao/callback`, `…/auth/naver/callback` 입니다.

### 4. 약관 빈칸 채우기
`src/lib/legalText.js` 의 `[[운영자 이름]]` · `[[문의·개인정보 담당 이메일]]` · `[[시행일]]` · `[[Firestore 리전]]`.
빈칸이 남아 있으면 웹 페이지 배포가 멈추고, 앱 [더보기]에 경고가 뜹니다.

### 5. 배포·빌드 버튼 (전부 손으로 누를 때만 — 푸시로는 안 돈다)
- **가계부 앱 배포**: 보안 규칙 · 색인 · 서버 함수 · 웹 페이지(/privacy, /terms, /delete-account) · OTA
  — 서비스 계정 프로젝트가 `BUDGET_FIREBASE_PROJECT_ID` 와 다르거나 Court 프로젝트면 멈춥니다
- **가계부 앱 스토어 빌드**: preview(APK) · production(AAB / 앱스토어) · preview-ios-device

### 6. 심사용 데모 계정
```bash
cd ourhome-budget/functions && npm ci && cd ..
GOOGLE_APPLICATION_CREDENTIALS=/경로/서비스계정.json FIREBASE_PROJECT_ID=<프로젝트ID> \
  DEMO_EMAIL=review@내도메인 DEMO_PASSWORD='강한비밀번호' npm run demo:create
```
이메일 인증·약관 동의가 끝난 계정 + 오늘 기준 3개월치 샘플 거래 120건 + 예산 6개. 다시 실행하면 새로 채웁니다.

### 7. 스토어 입력란
| 스토어 | 입력란 | 값 |
|---|---|---|
| 둘 다 | 개인정보처리방침 URL | `https://<프로젝트ID>.web.app/privacy` |
| Google Play | 데이터 보안 → 계정 삭제 URL | `https://<프로젝트ID>.web.app/delete-account` |
| 둘 다 | 심사용 로그인 | 6번 데모 계정 |

웹 삭제 요청은 Firestore `deletionRequests` 컬렉션에 쌓입니다. 본인 확인(가입 이메일 회신 등) 후 처리하세요.
