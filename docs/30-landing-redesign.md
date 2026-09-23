# 마케팅 랜딩 + 예약 진입 UI 리디자인

## 배경

- `/` 는 `/book` 리다이렉트만 했고, 브랜드 랜딩이 없었다.
- redesign-skill / Warm Ops 토큰을 유지한 채 진입 경험을 강화한다.

## 변경 사항

### 1. `/` 마케팅 랜딩 (`components/landing-page.tsx`)

- Warm Ops 팔레트 + Pretendard 유지 (보라 AI 그라데이션 금지)
- 아키타입: Warm Editorial × Editorial Split
- Hero: 공연 연습실 사진을 전체 배경으로 적용하고 스크림 위에 Spacebook 브랜드와 CTA 배치
- Features: 비대칭 bento (`md:col-span-7/5`), 3열 균등 카드 금지
- Steps: 번호 열과 설명 열을 고정한 12열 그리드로 정렬해 각 단계의 기준선을 통일
- 공통 `SiteNav`로 고객 페이지 헤더·검색·모바일 메뉴 통일, noise overlay와 scroll reveal (`RevealRoot` + `data-reveal`)
- Features, Steps, Closing CTA, Footer의 세로 여백을 줄여 화면 밀도를 높임
- 섹션 컨테이너는 같은 max-width와 좌우 거터를 사용하고, 단계 목록은 번호/본문 열을 고정해 수직 정렬을 안정화
- CTA spring hover (`scale 1.02` / `0.98`, cubic-bezier 0.16,1,0.3,1)

### 2. `/book` 진입 폴리시

- `BookEntryHeader`: 강한 타이포 + `break-keep` + Spacebook eyebrow
- `RoomCard`: hover/active spring, `tabular-nums` 요금, 한국어 `alt`
- 지점 칩: hover scale 피드백

### 3. 라우팅

- 랜딩 페이지는 유지하되 `/`에서는 임시로 노출하지 않고 `/book`으로 리다이렉트
- `/book` 예약 플로우는 그대로
- 재노출할 때 `app/page.tsx`에서 `LandingPage` 렌더링을 복구

## 테스트

- `tests/landing-page.test.tsx`: 섹션 정렬 및 단계 열 일관성 포함
- `tests/book-entry.test.tsx`
- `tests/room-card.test.tsx` (hover/alt 추가)
- `tests/shell.test.tsx`: `/` → `/book` 임시 리다이렉트 회귀

### 검수 반영 (Codex)

- reveal: JS 없을 때 CTA 숨김 방지 — `.reveal-enabled` opt-in 후에만 fade
- PIN 카피: “알림 도착” → “확정 화면에서 확인” (실구현과 일치)
- `prefers-reduced-motion` 시 `scroll-behavior: auto`
- `shell.test`: `/` → `/book` 임시 리다이렉트 테스트

## 산출물

| 경로 | 역할 |
|------|------|
| `components/landing-page.tsx` | 랜딩 UI |
| `components/reveal-root.tsx` | IntersectionObserver reveal |
| `components/book-entry-header.tsx` | 예약 목록 헤더 |
| `app/globals.css` | reveal / float keyframes |
