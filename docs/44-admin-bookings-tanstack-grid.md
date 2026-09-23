# 44. 어드민 — 데이터 대사 숨김 + 예약 목록 TanStack 그리드

## 배경

> "어드민에 데이터대사는 숨겨주고 예약목록은 tanstack같은 grid로 만들어줘"

## 변경

### 데이터 대사 숨김

- `lib/nav.ts` `ADMIN_NAV`에서 `/admin/migration`(데이터 대사) 제거.
- 페이지 자체는 유지 — 직접 URL 접근 가능(운영 대사 작업용), 내비만 숨김.

### 예약 목록 → TanStack Table

`components/admin-bookings-table.tsx`를 `@tanstack/react-table@8.21` 기반
클라이언트 컴포넌트로 재작성:

- `createColumnHelper` 컬럼 정의: 예약 ID(정렬 비활성) · 지점 · 룸 ·
  시작 · 종료 · 예약자 · 상태 · 금액(우측 정렬).
- `getSortedRowModel` — 헤더 클릭으로 오름/내림차순 정렬.
  - TanStack 기본 규칙: 문자열 컬럼은 첫 클릭 asc, 숫자 컬럼은 desc.
  - `aria-sort="ascending|descending"` + lucide ArrowUp/ArrowDown/
    ChevronsUpDown 아이콘.
- 정렬은 현재 페이지(최대 100건) 내 클라이언트 정렬 — 지점/상태/날짜
  필터와 페이지네이션, CSV보내기는 기존 서버 처리 유지.
- **번들 경계 주의**: 클라이언트 컴포넌트가 `lib/admin-bookings`를
  import하면 `@/db` → postgres(노드 전용)가 끌려와 빌드 실패.
  `BOOKING_STATUS_LABEL`은 클라이언트-세이프한 `lib/booking-labels`에서
  직접 import.

## 검증

- 신규 `tests/admin-bookings-grid.test.tsx` (jsdom): 기본 서버 순서,
  헤더 클릭 asc/desc, `aria-sort`, 내비에 데이터 대사 부재, 빈 상태.
- 전체 552개 통과, tsc/eslint 클린, `next build` 성공.
