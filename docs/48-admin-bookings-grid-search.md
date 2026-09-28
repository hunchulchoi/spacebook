# 48. 어드민 — 예약 목록 그리드 검색/필터/소트

## 배경

> "어드민 예약 목록 grid로 변경해주고 검색 필터 소트 넣어줘"

기존 TanStack Table 기반 목록(문서 44)을 데이터 그리드로 강화:
검색·필터·정렬을 모두 서버 사이드에서 처리해 그리드·페이지네이션·
CSV보내기가 항상 같은 결과를 보여주도록 했다.

## 변경

### 서버 사이드 검색 (`q` 파라미터)

- `lib/admin-bookings.ts` `BookingFilters.q` 추가.
- `parseBookingFilters`: `q`를 trim 후 수용. 빈 문자열/배열/100자 초과는
  무시 — 잘못된 URL도 안전하게 필터 해제.
- `fetchBookingRows`: `q`가 있으면 아래 조건을 `OR`로 묶어 `WHERE`에 추가.
  - `rooms.name` / `branches.name` / `customers.name` /
    `customers.phone` ILIKE
  - `slot_bookings.id::text` ILIKE — 그리드에 표시되는 8자리 ID prefix로
    검색 가능
  - `branches.name IN branchNameAliases(q)` — 화면에 보이는 한글 지점명
    ("강남")으로 레거시 저장명("legacy-gangnam") 행도 검색됨
- `ilikePattern()`: `%term%` 래핑 + `\` `%` `_` 이스케이프(Postgres 기본
  backslash escape). 사용자가 `%`를 입력해도 리터럴로만 매칭.
- `lib/branches.ts`: 기존 if-chain을 `BRANCH_KO_NAMES` 테이블로 리팩터링하고
  역방향 조회 `branchNameAliases(q)` 추가.

### 서버 사이드 정렬 (`sort`/`dir` 파라미터)

- `BookingFilters.sort`(BOOKING_SORTS 화이트리스트: start/end/branch/room/
  guest/status/amount) + `dir`(asc/desc). 기본은 `start desc`.
- `bookingOrder()`: `id desc`를 항상 2차 정렬로 붙여 페이지네이션이
  결정적. `guest`는 left join nullable이라 양방향 모두 `NULLS LAST`.
- 지점은 **표시 한글명**으로 정렬 — `lower(name)`에 대한 CASE 매핑
  (`legacy-gangnam` → `강남점`). 상태는 라벨 문자열이 아닌
  **워크플로 순위**(BOOKING_STATUSES 인덱스)로 정렬 — DB 콜레이션
  (en_US.utf8)의 한글 비교가 직관과 다르기 때문.
- `q`의 지점 별칭 조회는 `lower(branches.name) IN ...` — 대소문자 무관.
- 그리드 헤더가 정렬 링크(GET) — 현재 컬럼 클릭 시 방향 토글, 다른 컬럼은
  첫 클릭 asc(숫자 컬럼 `amount`는 desc). 정렬 시 페이지는 1로 리셋.
- 정렬이 전체 필터 결과에 적용되므로 CSV export도 같은 순서로 나감
  (1차 구현의 페이지-로컬 정렬 문제 해소 — 리뷰 반영).

### 그리드 툴바

- `components/admin-bookings-table.tsx`에 `controls?: { q, sort, dir,
  params }` prop 추가.
  - 카드 상단에 `role="search"` GET 폼: 검색 input(`name="q"`) + 검색 버튼.
  - `params`(branch/status/from/to) + sort/dir을 hidden input으로 실어
    검색 시 기존 필터·정렬 유지.
  - `q`가 활성이면 "검색 해제" 링크 — `q`만 빼고 필터·정렬 유지.
- `page.tsx`:
  - `qs()` 병합 맵에 `q`/`sort`/`dir` 추가 → 지점/상태 칩, 페이지네이션,
    CSV 링크가 검색·정렬을 유지.
  - 날짜 폼에 hidden `q`/`sort`/`dir` input → 날짜 적용 시에도 유지.
- 클라이언트 정렬(`getSortedRowModel`) 제거 — 행은 서버 순서대로 렌더.

### 클라이언트 번들 경계

- 검색 폼·정렬 링크 모두 서버 GET이라 클라이언트에서 `lib/admin-bookings`
  import 불필요 — `@/db` → postgres 끌어오는 문제(문서 44 참고) 없음.
  컴포넌트의 `SORTABLE` 키는 `BOOKING_SORTS`와 수동 동기화.

## 검증

- `tests/admin-bookings.test.tsx`:
  - `parseBookingFilters` — q/sort/dir 파싱·거부 규칙
  - `ilikePattern` — 와일드카드 이스케이프
  - 툴바 렌더링 — hidden input 유지, 검색 해제 링크, XSS 이스케이프,
    정렬 링크(`sort=id` 미생성 포함)
  - DB: 게스트/전화/룸/지점/ID prefix/한글 별칭 검색, `%`/`_` 리터럴,
    필터·날짜·정렬 결합, guest NULLS LAST, export+q+sort 동치
- `tests/admin-bookings-grid.test.tsx` — 정렬 헤더 링크 href/aria-sort,
  controls 없을 때 일반 헤더
- `vitest run` 579건 통과, `tsc --noEmit` / `eslint` 클린.
