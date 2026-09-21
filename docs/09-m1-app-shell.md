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
- **최장 매치 활성화**: `/book/lookup/abc`에서는 `/book/lookup`만 활성 (`/book` 중복 활성 방지).
- **순수/래퍼 분리**: `SiteNav`는 props만 받아 SSR 테스트 가능, `AppNav`가 `usePathname` 주입.
- **vitest + vite8(oxc)**: `jsx: preserve` tsconfig 충돌 → `vitest.config.ts`에 `oxc.jsx.runtime: 'automatic'` 설정.

## 검증

- `npm test` → 19/19 통과
- dev 서버: `/`→307 `/book`, `/book`·`/book/lookup`·`/admin/grid`·`/admin/bookings` → 200
- `tsc --noEmit`, `eslint` → clean
- Warm Ops 토큰만 사용, `window.alert/confirm/prompt` 없음
