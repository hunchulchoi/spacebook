# 47. 데모용 페이지 안내 배너

## 배경

> "위에 데모용 페이지라고 안내 넣어줘"

위시켓 데모 산출물이라 실제 서비스로 오인하지 않도록 페이지 최상단에 안내가
필요했다.

## 변경

- `components/site-nav.tsx` — 공통 셸(`SiteNav`) 최상단, sticky 헤더 위에
  얇은 배너 추가: "데모용 페이지입니다 — 실제 예약·결제는 처리되지 않습니다".
- 고객 셸과 어드민 셸이 같은 `SiteNav`를 쓰므로 모든 페이지에 표시된다.
- `role="note"`, `bg-accent-soft`/`text-accent` 시맨틱 토큰 사용.
- 배너는 sticky가 아니라 스크롤 시 자연스럽게 사라진다.

## 검증

- `tests/shell.test.tsx`: 배너 텍스트 렌더 확인.
- 비-DB 테스트 441개 통과, tsc 클린 — DB 의존 20건은 dev DB
  (`dev.devfor.link:5432`) ECONNREFUSED로 실패(환경 이슈, 코드 무관).
