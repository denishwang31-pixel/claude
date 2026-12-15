/* 가게를 고른 뒤 "예약·웨이팅"으로 넘기는 길. 큰 그림: 점메추(메뉴 결정) → 예약·웨이팅 → 결제(포스).

   지금 켠 것은 공개된 방법뿐이다.
     kakao       카카오 로컬 검색 결과의 장소 페이지(place.map.kakao.com). 카카오 예약을 받는 가게면 그 화면에 예약 버튼이 있다.
   제휴가 필요해 꺼 둔 것 (공개 API·링크 규격이 없다 — RELEASE.md 「예약 연결: 조사 결과」)
     catchtable  캐치테이블
     tabling     테이블링
   제휴가 되면 on 을 true 로, link(place) 가 그 서비스의 가게 주소를 돌려주게 채운다.
   ⚠️ 카카오 검색 결과(가게 이름·id)를 다른 서비스로 넘겨 찾는 것은 카카오 약관을 다시 확인할 것.

   넘어간 기록(via)은 트렌드 기록에 act 'go' 로 남는다(동의한 사람만, 익명) → 나중에 "처방 → 예약 → 결제" 흐름 통계의 앞부분.
   결제(토스 포스 등) 데이터는 앱이 아니라 제휴사 서버 ↔ 우리 서버로만 받는다. 앱에는 결제 기능을 넣지 않는다. */
export const PARTNERS = [
  { id: 'kakao', label: '상세 · 예약 확인', linkKind: 'place', on: true, link: (p) => p.url || null },
  { id: 'catchtable', label: '캐치테이블로 예약', linkKind: 'place', on: false, link: () => null },
  { id: 'tabling', label: '테이블링 웨이팅', linkKind: 'place', on: false, link: () => null },
];

export const VIA = ['kakao', 'catchtable', 'tabling', 'tel'];
