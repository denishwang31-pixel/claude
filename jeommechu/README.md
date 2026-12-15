# 점메추리알 🥚 — 앱

> 메뉴 추천이 아니라 **납득할 이유를 처방**하는 직장인 점심 앱.
> 질문 3개 → 메추리알 굴리기 → "처방전"(진단·사유·식후 디저트·주의) → 단톡방에 이미지로 공유.

Expo SDK 54 · React Native 0.81 · 자바스크립트. 안드로이드·iOS·웹이 한 코드로 돈다.
같은 코드로 **토스 앱 안의 미니앱(앱인토스)** 도 만든다 → [TOSS.md](TOSS.md) (`npm run build:toss`).

---

## 1. 무엇이 들어 있나

| 기능 | 서버 필요? | 파일 |
|---|---|---|
| 감정 3문항 처방 / 아무거나 1초 처방 | ✕ | `src/screens/Survey.js`, `src/engine.js` |
| 메추리알 굴리기 연출 + 진동 | ✕ | `src/screens/Roll.js`, `src/components/Egg.js` |
| 처방전(사유·디저트 페어링·주의) + 지도 연결(카카오맵·네이버) | ✕ | `src/screens/Result.js`, `src/components/Slip.js` |
| **처방전 안 근처 가게 목록** (카카오 로컬 키워드 검색, 밥집/카페, 상세·예약 확인·전화) | **○ 서버 함수** | `src/components/Nearby.js`, `functions/` |
| **내 위치로 찾기** (동의 화면 + 앞에서만 권한, 거절하면 역 목록) | ○ 서버 함수 | `src/location.js`, `LocationSheet` |
| **익명 점심 트렌드 기록** (참여 동의한 사람만) | ○ Firestore | `src/cloud.js` `logLunch`, `engine.js` `trendEntry` |
| 날씨·월급날·요일 반영 (비 오면 국물 ↑, 월급날 든든 ↑, 최근 메뉴 ↓) | ✕ | `src/engine.js` `scoreMenu` |
| 처방전 **이미지 카드** 공유 / 글 공유 / 문구 복사 | ✕ | `src/sheets.js` `ShareSheet` |
| 주간 리포트 | ✕ | `WeekSheet` |
| **내 점심 기록** — 다음 날 "먹었어요? / 다른 거 먹음" 한 번, 좋았어요, 좋았던 메뉴 다시 처방 | ✕ (휴대폰 안) | `AteSheet`, `HistorySheet`, `engine.js` `diary*` |
| 팀 투표 · 이유 제보 · 이유 성적표 | **○ Firebase** | `src/team.js`, `firestore.rules` |
| 다크 모드, 내 데이터 지우기, 처리방침 · 위치기반서비스 이용약관 | ✕ | `src/ui.js`, `SettingsSheet`, `src/legal.js` |

**기능 스위치는 `src/features.js`** 한 곳이다. 첫 출시: `nearby` · `gps` · `trends` 켬, `team` 끔.
`src/firebaseConfig.js` 가 `null` 이면 서버가 필요한 기능(근처 가게·내 위치·트렌드·팀)이 화면에서 아예 사라지고 나머지는 다 돈다.
("곧 열림" 같은 표시는 심사 2.1 미완성 기능으로 지적될 수 있어서 숨긴다)

### 서버 구조

```
앱 ──(익명 로그인 토큰 + 메뉴 검색어 + 100m로 줄인 좌표 또는 역 이름)──▶ Firebase 함수 nearby (서울)
                                                                       │  카카오 REST 키는 여기만 있다
                                                                       ▼
                                                    카카오 로컬 키워드 검색 (실시간, 캐싱·저장 안 함)
앱 ──(동의한 사람만, 익명 기록)──▶ Firestore lunchLogs  (쓰기만 가능, 읽기·수정 불가, 3년 뒤 자동 삭제)
함수 ──(내 위치를 쓴 검색만, 좌표 없이 일시·목적)──▶ Firestore lbsLedger (위치정보법 제16조 이용 사실 기록, 200일)
```

- 남용 막기: 익명 로그인 필수, 사용자당 분당 20회, 함수 인스턴스 최대 5개.
- 트렌드 기록의 지역은 **역 이름 / 약 5km 구역(geohash 5자리) / 'etc'** 중 하나. 정확한 좌표·시각·기기 ID 는 넣지 않는다. 규칙(`firestore.rules`)이 칸·값을 강제한다.
- 통계는 나중에 콘솔이나 BigQuery 내보내기로 `요일 × 날씨 × 지역 × 메뉴` 를 세면 된다. 앱에는 읽기 권한이 없다.
- 배포: GitHub Actions **점메추리알 서버 배포** (보안 규칙 + 함수). 순서는 [RELEASE.md](RELEASE.md).

메뉴·이유 문구를 고치려면 `src/data.js` 만 보면 된다. (팀원 의견 "고객들은 추천 메뉴보다 이유를 더 좋아함" → 이유가 메뉴마다 상황별 5종)

---

## 2. 내 컴퓨터에서 돌려 보기

```bash
cd jeommechu
npm install
npm start          # QR 이 뜨면 휴대폰의 Expo Go 로 찍는다
npm run web        # 브라우저로 보기
npm test           # 로직 검사 (34건)
npm run build:toss # 토스 미니앱 묶음(jeommechu.ait)
npm run test:functions  # 서버 함수 검사
npm run test:rules      # 보안 규칙 검사 (Java 필요)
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

이번 출시에서는 꺼져 있다. 켜려면 아래 체크리스트를 마친 뒤 `src/features.js` 의 `team: true` 와 `firestore.rules` 의 `teamOpen()` 을 `true` 로 바꿔 새 빌드로 심사받는다.

### ⚠️ 켜기 전에 먼저 할 일 (안 하면 심사·정책에서 걸린다)

팀 기능을 켜면 다른 사람이 쓴 글(제보한 이유)이 화면에 뜬다 = **사용자 생성 콘텐츠(UGC)**.

- [ ] **제보 이유 신고·숨기기** — 애플 심사 지침 1.2(UGC)는 ①부적절한 글 거르기 ②신고 ③사용자 차단 ④연락처를 요구한다.
      최소한: 제보 이유마다 [신고] → 내 화면에서 바로 숨김 + 신고 기록 저장, 같은 사람 글 [차단], 금칙어 거르기.
      `firestore.rules` 에 신고 문서 규칙도 함께 추가할 것. 구글 플레이 UGC 정책도 같은 것을 요구한다.
- [ ] **개인정보 처리방침 갱신** — `src/legal.js` 를 실제 운영(신고 기록 보관 기간 등)에 맞게 고치고 `npm run legal` 로 웹 페이지 재생성 → 올린 주소에도 반영.
- [ ] **스토어 답변 갱신** — `STORE.md` 의 "팀 기능을 켠 뒤" 데이터 보안 표대로 Play 데이터 보안·App Store 개인정보 라벨을 바꾸고,
      콘텐츠 등급 설문의 "사용자 간 상호작용"을 **예**로. 스토어 설명에 팀 기능 단락 추가.
- [ ] 위 세 가지가 끝난 **새 빌드**로 심사를 받은 뒤에 Firebase 설정을 넣는다. (설정만 OTA 로 켜면 심사받지 않은 기능이 나가는 셈이 된다)

Firebase 프로젝트·익명 로그인·Firestore 만들기는 RELEASE.md 2번에서 이미 한다(테니스 프로젝트와 따로). 규칙은 서버 배포 workflow 가 올린다.

데이터 구조: `teams/{팀코드}` / `teams/{팀코드}/people/{익명uid}` — 사람당 문서 하나라 동시에 눌러도 서로 덮지 않는다.
규칙이 막는 것: 남의 문서 쓰기, 팀 목록 훑기, 정해진 칸 밖의 값, 80자 넘는 이유.

---

## 4-1. 내 점심 기록 — 휴대폰을 바꾸거나 스토어 앱↔토스를 오갈 때

지금은 **이 휴대폰(이 앱) 안에만** 있다. 로그인이 없어서 휴대폰을 바꾸거나 스토어 앱과 토스 미니앱을 오가면 이어지지 않는다.

| 방법 | 장점 | 단점 |
|---|---|---|
| ① 지금처럼 휴대폰 안에만 (현재) | 개인정보 0, 동의 불필요 | 기기 바꾸면 사라짐 |
| ② **기록 옮기기 코드** (추천 다음 단계) | 로그인 없이 휴대폰 교체·스토어↔토스 이동 모두 됨. 옮길 때만 서버에 잠깐(예: 10분) 올렸다 지움 | 옮길 때 코드 입력 한 번 |
| ③ 로그인 (스토어: 구글·애플·카카오 / 토스: 토스 로그인) | 자동으로 늘 이어짐 | 스토어와 토스는 **로그인 종류가 달라 그대로는 안 이어진다**(계정 연결 화면이 따로 필요). 토스 로그인은 사업자 등록 필요. 애플은 소셜 로그인을 넣으면 Apple 로그인도 요구. 이름·이메일을 받게 되어 처리방침·데이터 보안이 커진다 |

**추천: 지금은 ①, 쓰는 사람이 늘면 ②.** ③은 팀 기능·친구 기능처럼 "사람"이 필요한 기능을 붙일 때 같이 검토한다.

가게 기억(`FEATURES.shopMemory`, 지금 꺼짐): 처방전에서 넘어간 가게 이름·카카오 장소 주소를 내 기록에 남기고 [그 가게 보기]로 다시 연다.
휴대폰 안에만 저장하지만 카카오 "검색 결과 저장 금지" 조건에 걸릴 수 있어 **카카오(데브톡)에 확인받은 뒤 켠다.** 코드는 준비돼 있다.

---

## 5. 업체 정보(맛집) 업데이트

이 앱은 가게 목록을 **저장하지 않는다**. 처방전을 열 때마다 서버 함수가 카카오 로컬 API 를 실시간으로 불러 보여 주고 버린다
(카카오 답변: 실시간 호출만 허용, 결과 캐싱·저장 금지). 그래서 폐업·이전·전화번호는 항상 카카오 최신 정보이고 관리할 데이터가 0이다.
예약은 카카오맵 장소 페이지로 넘긴다. 다른 예약 서비스 연동이 왜 안 되는지는 RELEASE.md 「예약 연결: 조사 결과」.

---

## 6. 검증한 것 / 안 한 것

- ✅ 로직 검사 34건 (`npm test`), 서버 함수 6건 (`npm run test:functions`, 카카오 응답은 흉내), 보안 규칙 10건 (`npm run test:rules`, Firestore 에뮬레이터)
- ✅ 안드로이드 번들 생성, 웹 빌드로 동의 화면·내 위치·트렌드 동의·설정 흐름 클릭 테스트 (좌표가 저장소에 남지 않는 것 확인)
- ⬜ 실제 카카오 키·Firebase 프로젝트로 호출 — 2~4번 끝난 뒤 확인 필요
- ⬜ 실제 휴대폰 설치 — 위치 권한 창, GPS 꺼짐, 이미지 카드 공유, 진동, 폰트 (RELEASE.md 6번 목록)

## 7. 폴더

```
App.js              화면 전환·상태·위치·트렌드 기록
src/data.js         메뉴 13종, 이유, 질문, 문구  ← 운영 중 가장 자주 고칠 곳
src/engine.js       고르기·점수·이유·리포트 (순수 함수, 테스트 대상)
src/features.js     기능 스위치 (nearby · gps · trends · team) + 토스판 외부 링크(TOSS_LINKS)
src/target.js       빌드 종류 app / toss / web, 서버 기록 출처(src)
src/toss.web.js     앱인토스 SDK 연결 (토스판만) · src/toss.js 는 스토어 앱용 빈 껍데기
src/links.js        링크·공유·복사 한 곳 · src/partners.js 예약 경로(카카오 / 캐치테이블·테이블링 자리)
src/cloud.js        Firebase (익명 로그인, nearby 호출, 트렌드 기록)
src/location.js     위치 권한·현재 위치 (메모리에만)
src/team.js         팀 문서 (이번 출시에서 꺼짐)
functions/          서버 함수 nearby (카카오 로컬 호출)
src/screens/        Home · Survey · Roll · Result
src/sheets.js       근무지·공유·팀·주간·성적표·설정
scripts/            test-logic · test-rules · make-assets(아이콘) · build-legal(처리방침·위치약관) · release-check
firestore.rules     보안 규칙 (트렌드 기록 · 위치 이용 기록 · 팀)
legal/              처리방침 · 위치약관 웹 페이지 (npm run legal 로 생성)
apps-in-toss.config.ts  토스 미니앱 설정 (앱 이름·권한)
```
