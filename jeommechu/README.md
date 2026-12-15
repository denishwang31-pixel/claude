# 점메추리알 🥚 — 앱

> 메뉴 추천이 아니라 **납득할 이유를 처방**하는 직장인 점심 앱.
> 질문 3개 → 메추리알 굴리기 → "처방전"(진단·사유·식후 디저트·주의) → 단톡방에 이미지로 공유.

Expo SDK 54 · React Native 0.81 · 자바스크립트. 안드로이드·iOS·웹이 한 코드로 돈다.

---

## 1. 무엇이 들어 있나

| 기능 | 서버 필요? | 파일 |
|---|---|---|
| 감정 3문항 처방 / 아무거나 1초 처방 | ✕ | `src/screens/Survey.js`, `src/engine.js` |
| 메추리알 굴리기 연출 + 진동 | ✕ | `src/screens/Roll.js`, `src/components/Egg.js` |
| 처방전(사유·디저트 페어링·주의) + 지도 연결(카카오맵·네이버) | ✕ | `src/screens/Result.js`, `src/components/Slip.js` |
| 날씨·월급날·요일 반영 (비 오면 국물 ↑, 월급날 든든 ↑, 최근 메뉴 ↓) | ✕ | `src/engine.js` `scoreMenu` |
| 처방전 **이미지 카드** 공유 / 글 공유 / 문구 복사 | ✕ | `src/sheets.js` `ShareSheet` |
| 주간 리포트 | ✕ | `WeekSheet` |
| 팀 투표 · 이유 제보 · 이유 성적표 | **○ Firebase** | `src/team.js`, `firestore.rules` |
| 다크 모드, 내 데이터 지우기, 개인정보 처리방침 | ✕ | `src/ui.js`, `SettingsSheet`, `src/legal.js` |

**서버 없이도 출시할 수 있다.** `src/firebaseConfig.js` 가 `null` 이면 팀 관련 버튼·안내(팀 투표, 이유 성적표, 제보된 이유, 닉네임)가 화면에서 아예 사라지고 나머지는 다 돈다. ("곧 열림" 같은 표시는 심사 2.1 미완성 기능으로 지적될 수 있어서 숨긴다)
첫 출시는 이 상태로 내고, 반응을 보고 팀 기능을 켜는 것을 권한다.

메뉴·이유 문구를 고치려면 `src/data.js` 만 보면 된다. (팀원 의견 "고객들은 추천 메뉴보다 이유를 더 좋아함" → 이유가 메뉴마다 상황별 5종)

---

## 2. 내 컴퓨터에서 돌려 보기

```bash
cd jeommechu
npm install
npm start          # QR 이 뜨면 휴대폰의 Expo Go 로 찍는다
npm run web        # 브라우저로 보기
npm test           # 로직 검사 (19건)
```

⚠️ `react-native-view-shot`(이미지 카드)은 Expo Go 에서도 된다. 안 되면 "글로 보내기"가 대신한다.

---

## 3. 출시 순서 (태블릿만으로 가능)

### ① 테스트용 APK 만들기 — 오늘 바로

1. GitHub → **Actions** → **점메추리알 빌드** → Run workflow
   - 빌드할 브랜치: 이 코드가 있는 브랜치 / platform `android` / profile `preview`
2. 처음이면 Expo 프로젝트가 자동으로 생기고 `app.json` 에 번호가 적혀 커밋된다.
3. ⚠️ **키스토어 오류**가 나면: https://expo.dev/accounts/denis-hwang/projects/jeommechu/credentials
   → Android → Build Credentials → Add new → 다시 실행. (테니스매치 때와 같은 길)
4. 20~30분 뒤 https://expo.dev/accounts/denis-hwang/projects/jeommechu/builds 에서 **Install** → 팀원에게 링크 공유.

> ⚠️ `Run workflow` 버튼은 **저장소 기본 브랜치에 있는 workflow 파일**만 보인다.
> 테니스 workflow 처럼 기본 브랜치에도 `.github/workflows/jeommechu-*.yml` 을 복사해 두어야 버튼이 나온다.

### ② 플레이 스토어

> 클릭 순서 전체는 **[RELEASE.md](RELEASE.md)** 에 있다.


1. Google Play Console 가입 (1회 $25). 개인 개발자 계정은 **비공개 테스트 12명 × 14일**을 거쳐야 프로덕션 신청이 열린다 → 광화문 팀원들로 채우면 된다.
2. 빌드 workflow 를 profile `production` 으로 → `.aab` 다운로드 → Play Console → 테스트 → 비공개 테스트에 업로드.
3. 스토어 등록 문구·데이터 보안 답변은 **[STORE.md](STORE.md)** 에 다 적어 두었다.
4. 개인정보 처리방침 주소가 필요하다 → 아래 ④.

### ③ 앱스토어 (나중에)

Apple Developer Program(연 $99) 가입 후 platform `ios`, profile `production`. `eas submit` 으로 올린다.
iOS 는 심사가 "기능이 너무 단순하다(4.2)"로 반려하는 경우가 있어, 팀 기능을 켠 뒤에 내는 것을 권한다.

### ④ 개인정보 처리방침 웹 주소

`src/legal.js` 의 빈칸 3개(보호책임자·문의 이메일·웹 주소)를 채우고 GitHub Pages로 올린다.
순서는 **[RELEASE.md](RELEASE.md) 1~2번**에 있다. 빈칸이 남아 있으면 `npm run release:check` 와 출시용 빌드가 멈춘다.

### ⑤ 출시 뒤 고치기 — OTA

메뉴·문구·화면 수정은 **점메추리알 OTA 업데이트** workflow 로 2~3분이면 나간다(재설치 불필요).
⚠️ 새 라이브러리·아이콘·권한을 바꿨으면 OTA 가 아니라 **빌드**를 다시 해야 한다.

---

## 4. 팀 기능 켜기 (Firebase)

### ⚠️ 켜기 전에 먼저 할 일 (안 하면 심사·정책에서 걸린다)

팀 기능을 켜면 다른 사람이 쓴 글(제보한 이유)이 화면에 뜬다 = **사용자 생성 콘텐츠(UGC)**.

- [ ] **제보 이유 신고·숨기기** — 애플 심사 지침 1.2(UGC)는 ①부적절한 글 거르기 ②신고 ③사용자 차단 ④연락처를 요구한다.
      최소한: 제보 이유마다 [신고] → 내 화면에서 바로 숨김 + 신고 기록 저장, 같은 사람 글 [차단], 금칙어 거르기.
      `firestore.rules` 에 신고 문서 규칙도 함께 추가할 것. 구글 플레이 UGC 정책도 같은 것을 요구한다.
- [ ] **개인정보 처리방침 갱신** — `src/legal.js` 를 실제 운영(신고 기록 보관 기간 등)에 맞게 고치고 `npm run legal` 로 웹 페이지 재생성 → 올린 주소에도 반영.
- [ ] **스토어 답변 갱신** — `STORE.md` 의 "팀 기능을 켠 뒤" 데이터 보안 표대로 Play 데이터 보안·App Store 개인정보 라벨을 바꾸고,
      콘텐츠 등급 설문의 "사용자 간 상호작용"을 **예**로. 스토어 설명에 팀 기능 단락 추가.
- [ ] 위 세 가지가 끝난 **새 빌드**로 심사를 받은 뒤에 Firebase 설정을 넣는다. (설정만 OTA 로 켜면 심사받지 않은 기능이 나가는 셈이 된다)

1. https://console.firebase.google.com → **새 프로젝트** (예: `jeommechu`)
   ⚠️ 테니스매치 프로젝트를 같이 쓰지 말 것. 보안 규칙이 프로젝트당 하나라 테니스 규칙이 덮인다.
2. Build → **Authentication** → 시작하기 → **익명(Anonymous)** 사용 설정.
3. Build → **Firestore Database** → 만들기 → 위치 `asia-northeast3 (서울)` → 프로덕션 모드.
4. Firestore → **규칙** 탭 → `firestore.rules` 내용을 통째로 붙여 넣고 게시.
5. 프로젝트 설정 → 내 앱 → **웹 앱 추가(</>)** → 나오는 `firebaseConfig = { … }` 를
   `src/firebaseConfig.js` 의 `null` 자리에 붙여 넣는다. (이 값은 비밀이 아니다)
6. 위 체크리스트를 마친 빌드에 넣어 내보낸다. (기술적으로는 OTA 로도 켜지지만, 위 이유로 권하지 않는다)

데이터 구조: `teams/{팀코드}` / `teams/{팀코드}/people/{익명uid}` — 사람당 문서 하나라 동시에 눌러도 서로 덮지 않는다.
규칙이 막는 것: 남의 문서 쓰기, 팀 목록 훑기, 정해진 칸 밖의 값, 80자 넘는 이유.

---

## 5. 업체 정보(맛집) 자동 업데이트에 대해

이 앱은 가게 목록을 **직접 들고 있지 않는다**. 메뉴가 정해지면 `카카오맵/네이버 지도에서 "광화문역 순대국"` 검색을 여는 방식이라,
폐업·이전·영업시간은 지도 앱이 항상 최신으로 보여 준다 → 관리할 데이터가 0.
나중에 "광고 업체 노출"을 붙일 때 가게 데이터가 필요해지면 카카오 로컬 API(서버에서 호출)로 붙이는 게 다음 단계다.

---

## 6. 검증한 것 / 안 한 것

- ✅ 로직 검사 19건 (`npm test`)
- ✅ 안드로이드·iOS 번들 생성 (`expo export`), 웹 빌드로 전체 흐름 클릭 테스트(라이트·다크, 오류 0, 새로고침 후 기록 유지)
- ⬜ 실제 휴대폰 설치 — 첫 preview 빌드 후 확인 필요 (특히 이미지 카드 공유, 진동, 폰트)
- ⬜ 팀 기능 — Firebase 프로젝트를 만든 뒤 두 대로 확인 필요

## 7. 폴더

```
App.js              화면 전환·상태·팀 동기화
src/data.js         메뉴 13종, 이유, 질문, 문구  ← 운영 중 가장 자주 고칠 곳
src/engine.js       고르기·점수·이유·리포트 (순수 함수, 테스트 대상)
src/team.js         Firebase (익명 로그인, 팀 문서)
src/screens/        Home · Survey · Roll · Result
src/sheets.js       근무지·공유·팀·주간·성적표·설정
scripts/            test-logic · make-assets(아이콘) · build-legal(처리방침)
firestore.rules     팀 데이터 보안 규칙
```
