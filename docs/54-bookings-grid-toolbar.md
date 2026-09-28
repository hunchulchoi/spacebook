# 54. 어드민 예약 목록 — 스트라이프 행 + 검색/날짜 툴바 통합

`/admin/bookings` 표와 필터 UI 정리.

## 스트라이프 + hover

`components/admin-bookings-table.tsx`의 행: 짝수 행 `even:bg-canvas`
(다크모드 #10182c vs surface #1e2a4a로 충분한 대비), hover는
`hover:bg-accent-soft` — 스트라이프와 hover가 확실히 구분된다
(리뷰 반영, 절반 불투명도 canvas는 짝수 행 hover가 약했다).

## 검색 + 날짜 통합

기존엔 날짜 범위가 별도 `<form>`(표 위 카드)에, 텍스트 검색이 표
툴바에 따로 있었다. 이제 표 툴바의 검색 폼 하나에 모두 들어간다:

- 검색 입력 + 시작일/종료일 `input[type=date]` + 검색 버튼이 한 폼.
- `from`/`to`는 visible 입력으로 렌더하므로 hidden 파라미터에서 제외
  (같은 폼에 동일 name 중복 방지).
- `날짜 초기화` 링크를 툴바로 이동 — `검색 해제`와 나란히, 나머지
  필터(q·sort·dir·branch·status)는 보존. `page`는 gridHref에 없어
  자연히 첫 페이지로 리셋.
- 페이지의 독립 날짜 `<form>`은 삭제 — `qs()` 헬퍼는 칩/페이지네이션
  링크 생성에 그대로 사용.
- 폼 `key={q|from|to}` — 비제어 입력(`defaultValue`)은 soft nav 후
  옛 값을 유지하므로 필터 변경 시 폼을 리마운트해 초기화한다
  (agent 리뷰의 stale-input 지적). `from > to`는 서버 파서가 교환.
- 검증 불가 영역: jsdom은 실제 제출 URL/다크모드 픽셀을 확인하지
  못한다 — 토큰 대비는 globals.css 값으로 확인 완료.

## 3-에이전트 리뷰 반영 (codex / cursor-agent / agy)

- 🔴 `defaultValue` 입력이 초기화 후 옛 값 유지 → 폼 `key` 리마운트
- 🟡 스트라이프 `canvas/50` 대비 약함·hover 구분 모호 → `even:bg-canvas`
  + `hover:bg-accent-soft`
- 🟡 `날짜 초기화` 링크에 sort/dir 보존·`page` 미포함 단언 추가
- 미채택: `from>to` 클라 검증(서버 파서가 교환하며 회귀 테스트 있음),
  `aria-label` 중복(label이 input을 감싸지만 명시적 라벨 유지)

## 테스트 — `tests/admin-bookings-grid.test.tsx`

- 모든 `tbody tr`에 `even:bg-*` + `hover:` 회귀
- 툴바 폼 안의 from/to date 입력이 현재 필터값을 갖고, hidden 입력과
  중복되지 않음 + 다른 파라미터 유지
- `날짜 초기화` 링크가 from/to만 제거하고 q/status 유지

전체 634 통과 · lint/tsc 클린.
