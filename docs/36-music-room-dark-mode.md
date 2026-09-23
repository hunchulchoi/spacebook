# 음악 연습실 예약 톤과 다크 모드

## 변경 사항

- 랜딩 카피와 메타 설명을 보컬·악기 연습실, 합주 공간 예약에 맞췄다.
- 지점별 예약 진입 화면도 `음악 연습실 예약`으로 표기한다.
- 랜딩의 섹션 상하 간격과 제목 주변 간격을 줄이고, 히어로 높이를 화면 전체 높이 고정에서 680px 기준으로 조정했다.
- 랜딩과 공통 내비게이션에 테마 전환 버튼을 추가했다. 다크 모드 선택은 `localStorage`에 보관하고 최초 방문 시 OS 색상 설정을 따른다.
- 공통 색상 토큰과 예약 슬롯 상태 색을 어두운 배경에 맞게 재정의해 고객 예약 화면과 어드민 화면에 함께 적용한다.
- 반전형 CTA 표면, 사진 캡션, 모달 스크림은 `inverse-surface`, `inverse-ink`, `scrim` 토큰을 써서 다크 모드에서도 대비를 유지한다.
- 다크 모드용 그림자와 랜딩의 노이즈 질감을 조정한다.
- 문서가 그려지기 전에 저장한 테마를 읽어 초기 화면이 번쩍이는 현상을 줄인다.

## 설계

테마는 `<html data-theme="dark">` 속성으로 전환한다. 컴포넌트의 `canvas`, `surface`, `ink`, `muted`, `accent`, 슬롯 상태 토큰은 유지하고 `app/globals.css`에서 다크 팔레트만 교체한다. CTA·사진 오버레이·모달 스크림은 전경 텍스트 색을 배경에 재사용하지 않도록 별도 반전 표면 토큰으로 고정한다. 다크 모드의 주요 표면은 녹색 기운이 도는 차콜, 포인트는 채도를 낮춘 세이지로 설정했다.

## 검증

- 테마 토글 렌더, 저장·초기화, OS 기본값, 잘못된 저장값, 브라우저 스토리지 오류 테스트
- 랜딩·공통 내비게이션·지점 진입 화면의 문구 및 토글 테스트
- 전체 Vitest, ESLint, Next.js production build

## 관련 파일

- `components/theme-toggle.tsx`
- `components/site-nav.tsx`
- `components/landing-page.tsx`
- `components/branch-explorer.tsx`
- `app/globals.css`
- `app/layout.tsx`
