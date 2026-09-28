# 52. 지점 기본값 — 고객 메인과 어드민 모두 "전체"

고객 메인(`/book`)과 어드민 타임그리드(`/admin/grid`)의 기본 지점을
"전체"로 변경. 기존엔 첫 번째 지점(강남점)이 기본이었다.

## 고객 — 새 `/branch/all` 뷰

- `components/branch-explorer.tsx`
  - `selectedId`에 `"all"` 센티넬 추가 — `initialBranchId`가 없으면 전체.
  - 칩 행 맨 앞에 **전체** 칩 (`data-testid="branch-chip-all"`).
  - 전체 모드: `rooms = branches.flatMap(roomsByBranch)` — 모든 지점 룸.
  - 지도 `selectedBranchId`는 `null` — 명시적 "선택 없음"(`undefined`는
    첫 지점 폴백 유지, 기존 단독 사용처 호환).
  - 부제: "전체 지점의 룸을 선택하세요."
  - URL: 전체 선택 시 `/branch/all` pushState, popstate에서도 복원.
- `components/room-card.tsx` — `RoomCardData.branchName?` 추가.
  전체 뷰에서는 어느 지점 룸인지 구분이 필요해 카드 이름 위에 작은
  지점 라벨을 표시한다.
- `components/book-room-catalog.tsx` — `CatalogRoomItem.branchName?`
  추가. 카드와 오프캔버스 상세에 룸 소속 지점을 전달.
- `app/(customer)/branch/[slug]/page.tsx`
  - `slug === "all"`이면 `notFound` 대신 전체 모드로 렌더.
  - 모든 룸에 소속 지점명(`branchName`)을 붙여 전달.
- `app/(customer)/book/page.tsx` — `?branch` 없으면 `/branch/all`로
  리다이렉트. `?room`은 실존 룸이면 유지(전체 뷰는 어떤 룸도 열 수 있음).
- `app/(customer)/branch/page.tsx` — 베어 `/branch`도 `/branch/all`로.

## 어드민 — 그리드 기본 전체지점

- `app/(admin)/admin/grid/page.tsx` — `?branch`가 없거나 실제 지점 id와
  일치하지 않으면 전체지점. 기존 `branch=all` 칩/링크는 그대로 동작.
  참고: `/admin/bookings`는 이미 전체가 기본이었다.

## 테스트

- `branch-explorer.test.tsx` — 기본 전체 뷰(양 지점 룸 동시 표시 +
  전체 칩 aria-current), 전체 칩이 `/branch/all` push, popstate 복원.
- `admin-grid.test.tsx` — 파라미터 없는 요청이 전체지점 칩 + prev/next 링크 유지.
- `branch-page.test.tsx` — `/branch/all`이 모든 지점 룸 렌더.
- `room-card.test.tsx` — `branchName` 라벨 렌더.

전체 613 통과 · lint/tsc 클린.
