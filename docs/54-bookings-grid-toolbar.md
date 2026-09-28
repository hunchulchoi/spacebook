# 54. 어드민 예약 목록 — 스트라이프 행 + 검색/날짜 툴바 통합

`/admin/bookings` 표와 필터 UI 정리.

## 스트라이프 + hover

`components/admin-bookings-table.tsx`의 행:
`even:bg-canvas/50` + 기존 `hover:bg-canvas` 유지. 짝수 행만 미세하게
다른 배경이라 hover와 시각적으로 겹치지 않는다(둘 다 canvas 계열,
짝수 행은 절반 불투명도로 hover가 여전히 구분됨).

## 검색 + 날짜 통합

기존엔 날짜 범위가 별도 `<form>`(표 위 카드)에, 텍스트 검색이 표
툴바에 따로 있었다. 이제 표 툴바의 검색 폼 하나에 모두 들어간다:

- 검색 입력 + 시작일/종료일 `input[type=date]` + 검색 버튼이 한 폼.
- `from`/`to`는 visible 입력으로 렌더하므로 hidden 파라미터에서 제외
  (같은 폼에 동일 name 중복 방지).
- `날짜 초기화` 링크를 툴바로 이동 — `검색 해제`와 나란히, 나머지
  필터(q·sort·dir·branch·status)는 보존.
- 페이지의 독립 날짜 `<form>`은 삭제 — `qs()` 헬퍼는 칩/페이지네이션
  링크 생성에 그대로 사용.

## 테스트 — `tests/admin-bookings-grid.test.tsx`

- 모든 `tbody tr`에 `even:bg-*` + `hover:` 회귀
- 툴바 폼 안의 from/to date 입력이 현재 필터값을 갖고, hidden 입력과
  중복되지 않음 + 다른 파라미터 유지
- `날짜 초기화` 링크가 from/to만 제거하고 q/status 유지

전체 633 통과 · lint/tsc 클린.
