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

전체 619 통과 · lint/tsc 클린.

## 3-에이전트 리뷰 반영 (codex / cursor-agent / agy)

- 🔴 `assignBranchSlugs`가 `"all"`을 예약 — "all"이라는 이름의 지점이
  `/branch/all`을 덮는 충돌 차단 (`all~<id8>`로 배정).
- 🟡 전체 뷰에서 지도가 첫 지점을 선택 표시하던 문제 —
  `selectedBranchId: null`을 명시적 "선택 없음"으로 도입.
- 🟡 지점 0개일 때 어드민 그리드 `Math.min(...[])` → `Infinity`
  운영 시간 — 빈 상태를 먼저 반환.
- 🟡 `/book?branch=all`이 지점 피커로 떨어지던 경로 —
  센티넬로 인식해 전체 뷰(룸 검증 포함)로 리다이렉트.
- 🟡 `handleSelect` 미확인 지점 id가 상태·URL 불일치 만들던 것 —
  조기 return.
- agy의 popstate `interacted` 지적은 채택하지 않음 — 카탈로그가
  `?room`을 마운트 시 직접 읽으므로 버그가 재현되지 않고,
  `interacted=true`는 remount 시 낡은 딥링크 부활을 막는 올바른 가드.

### 테스트 추가 (리뷰 반영)

- `branches.test.ts` — `all` slug 예약 회귀
- `kakao-branch-map.test.tsx` — `selectedBranchId={null}` 비선택 상태
- `book-branch-map.test.tsx` — bare `/book` → `/branch/all`,
  `?branch=all`, `?room` 실존 보존·미실존 제거
- `branch-explorer.test.tsx` — 전체 뷰 `?room` 딥링크 드로어
