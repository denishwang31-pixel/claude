/* ============================================================
   기능 스위치 — 첫 출시판에 무엇을 켤지 한 곳에서 정한다.

   서버(Firebase) 설정(src/firebaseConfig.js)이 비어 있으면 아래가 true 여도
   서버가 필요한 기능은 모두 꺼진다. 그때는 지역 목록 + 지도 검색 버튼만 남는다.

   nearby  처방전 안에 근처 가게 목록 (카카오 로컬 API, 서버 함수 경유)
   gps     휴대폰 위치로 찾기 (권한 요청 · 거절하면 지역 목록)
           ⚠️ 위치정보법 위치기반서비스사업 신고 대상일 수 있다 — RELEASE.md 「위치기반서비스 신고」.
              release-check 가 신고 상태(legal.js LBS_STATUS)가 비어 있으면 출시 빌드를 막는다.
   trends  점심 트렌드 통계용 익명 기록 (사용자가 동의했을 때만 보낸다)
   team    팀 투표·이유 제보. ⚠️ 신고·차단(UGC) 기능을 만들기 전에는 켜지 말 것.
           켤 때 firestore.rules 의 teamOpen() 도 true 로.
   ============================================================ */
export const FEATURES = {
  nearby: true,
  gps: true,
  trends: true,
  team: false,
};
