# M1 — App shell: customer/admin routes + layout (SPACEBOOK-8)

## 산출물

| 항목 | 내용 |
|---|---|
| 라우트 | `/` → 307 `/book` · `/book` · `/book/lookup` · `/admin/grid` · `/admin/bookings` |
| Route groups | `app/(customer)/` — 모바일 중심 640px 컨테이너, `app/(admin)/` — 1200px 대시보드 컨테이너 |
| 네비게이션 | `components/site-nav.tsx` 순수 컴포넌트 + `components/app-nav.tsx` (usePathname 래퍼) |
| 네비 항목 | `lib/nav.ts` — CUSTOMER_NAV(예약하기/예약 조회), ADMIN_NAV(타임그리드/예약 목록) |
| 테스트 | `tests/shell.test.tsx` 5개 — 링크 렌더, aria-current, prefix 매칭, 토큰 전용 |

## 설계 결정

- **반응형 네비**: 데스크톱 sticky header + `sm:` 이하 bottom tab bar. 접근성 `aria-label`/`aria-current="page"`.
- **최장 매치 활성화**: `/book/lookup/abc`에서는 `/book/lookup`만 활성 (`/book` 중복 활성 방지). `activeHref()` export + 단위 테스트.
- **a11y**: `aria-current="page"`, `focus-visible` accent 아웃라인, 모바일 탭 `min-h-[48px]` + `pb-[env(safe-area-inset-bottom)]`.
- **헤더 폭**: `maxWidth` prop — customer 640 / admin 1200 콘텐츠 폭과 일치.
- **`/admin`** → `/admin/grid` 리다이렉트.
- **순수/래퍼 분리**: `SiteNav`는 props만 받아 SSR 테스트 가능, `AppNav`가 `usePathname` 주입.
- **vitest + vite8(oxc)**: `jsx: preserve` tsconfig 충돌 → `vitest.config.ts`에 `oxc.jsx.runtime: 'automatic'` 설정.

## 검증

- `npm test` → 24/24 통과 (redirect digest, activeHref 엣지, aria-current href 정확성, raw 팔레트 가드 확장)
- dev 서버: `/`→307 `/book`, `/book`·`/book/lookup`·`/admin/grid`·`/admin/bookings` → 200
- `tsc --noEmit`, `eslint`, `next build` → clean

## 3-에이전트 리뷰 반영

- safe-area-inset + 48px 터치 타겟, focus-visible 링, `/` href 엣지 가드
- 헤더 컨테이너 폭 prop, `/admin` bare 경로 리다이렉트
- 테스트: redirect 검증, unmatched→0, aria-current가 올바른 href에 부착 assert, 팔레트 가드 정규식 확장(bg/border/ring/outline)
- Warm Ops 토큰만 사용, `window.alert/confirm/prompt` 없음
