# /branch/[slug] 한글 슬러그 라우트 + SPA 지점 전환

## 배경 및 요구사항

- 예약 페이지 URL을 `/book?branch=<uuid>`에서 `/branch/강남` 같은 한글 슬러그 경로로 개선.
- 지점 전환을 서버 왕복 없는 클라이언트 상태 전환(SPA)으로 변경 — 지도 마커/칩 클릭 시 즉시 룸 목록 교체.

## 변경 사항

### 1. 슬러그 헬퍼 (`lib/branches.ts`)

- `branchSlug(name)`: 한글 지점명에서 끝의 "점" 접미사를 제거한 슬러그 생성 (`강남점` → `강남`, `홍대입구역점` → `홍대입구역`). 레거시 영문명은 한글 변환 후 적용. URL 삽입 시 `encodeURIComponent` 필수.
- `assignBranchSlugs(branches)`: 지점 목록에 충돌 없는 슬러그를 결정적으로 할당. 후보 순서: 점 제거명(`강남`) → 원형(`강남점`) → id 접미(`강남~b3f9a1c2`). `강남`/`강남점` 지점 공존 시 첫 매치에 잘못 연결되는 충돌 방지 (리뷰 반영).
- `findBranchBySlug(branches, slug)`: 슬러그 → 지점 레코드 역해석 폴백. "점" 유무, 원본 DB명, 퍼센트 인코딩 입력 모두 매칭 (대소문자 무시). 페이지/popstate는 할당된 slug를 우선 매칭하고 이 함수를 폴백으로 사용.

### 2. SPA 탐색 컴포넌트 (`components/branch-explorer.tsx`)

- 서버에서 전 지점 + 전 룸 목록을 프리페치해 클라이언트로 전달 → 지점 전환 시 서버 요청 없이 즉시 렌더링.
- `selectedId` state + `window.history.pushState`로 `/branch/<slug>` URL 동기화 (App Router가 네이티브 history API를 가로채 `usePathname`도 갱신).
- `popstate` 리스너로 브라우저 뒤로/앞으로 복원.
- 지점 전환 시 이전 지점의 `?room=` 파라미터 제거, `BookRoomCatalog`를 `key={branch.id}`로 리마운트해 선택 상태 초기화.
- `initialRoomId`는 최초 진입 시 + 현재 지점 소속 룸일 때만 시드 (`interacted` 게이트 + 소속 검증) — 지점 전환 후 리마운트에서 타 지점 룸의 availability를 fetch하는 버그 방지 (리뷰 반영).
- 지점 칩을 `Link` → `button`으로 교체 (클라이언트 전환).
- `KakaoBranchMap`에 `onSelectBranch` 전달 — 기존 `window.location.href` 풀백 경로 미사용.

### 3. 라우트

- `app/(customer)/branch/[slug]/page.tsx`: 전 지점/룸/`slotBookings` 현재 시간대 availability를 한 번에 조회해 `roomsByBranch` 구성. slug 미매칭 시 `notFound()` — 기존 `?branch=`의 조용한 폴백(1차점검 P1)과 달리 명시적 404.
- `app/(customer)/branch/page.tsx`: 첫 지점 slug로 리다이렉트.
- `app/(customer)/book/page.tsx`: `/branch/<slug>`로 307 리다이렉트. `?branch=<id>`는 id로 지점 해석 후 할당 slug 매핑, `?room=`은 해당 지점 소속일 때만 유지 (타 지점 룸은 드롭). `availabilityOf`는 `lib/availability.ts`에 추가하고 페이지에서 re-export (기존 import 호환).

### 4. 내비게이션 (`lib/nav.ts`, `components/site-nav.tsx`)

- `NavItem.match?: string[]` 추가 — "예약하기"가 `/book` 및 `/branch` 하위 경로에서 모두 활성 표시.

## 검증

- `tests/branches.test.ts`: 슬러그 생성/역해석 6건 (점 접미사, 레거시명, 인코딩, 미매칭).
- `tests/branch-explorer.test.tsx`: SPA 전환 5건 — 칩/지도 선택 시 URL 변경 + 룸 목록 교체, popstate 복원, stale `?room` 제거.
- `tests/branch-page.test.tsx`: slug 렌더링, 인코딩 slug, 미매칭 slug 404 (병렬 실행 충돌 방지를 위해 고유 fixture명 사용).
- `tests/book-branch-map.test.tsx`: `/book` → `/branch/<slug>` 리다이렉트, `?branch=<id>` 레거시 매핑 + `?room` 유지.
- `tests/shell.test.tsx`: `/branch/*`에서 "예약하기" 활성.
- 전체 42개 파일 458개 테스트 통과, `tsc --noEmit` 0건, `next build` 성공.
- 코드 리뷰(codex, cursor-agent) 지적 반영 완료 — 슬러그 충돌 결정적 할당, stale room 시드 제거, `?room` 소속 검증. `agy`는 쿼터 초과로 리뷰 불가.
- dev 서버 실측: `/book` → 307 `/branch/강남`, `/branch/강남` 200, `/branch/없는곳` 404, `/book/lookup` 무영향.
