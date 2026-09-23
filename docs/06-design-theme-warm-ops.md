# 디자인 테마 — Spacebook Warm Ops (Design System Tokens)

> **원칙**: 모든 컴포넌트와 화면은 아래 Warm Ops 토큰을 사용합니다. 라이트 모드를 기본으로 두고, 사용자가 선택할 수 있는 다크 모드도 동일한 의미 토큰으로 제공합니다. 임의의 컬러와 네온/보라색 그라디언트는 금지합니다.

---

## 1. Color Palette (Warm Ops Tokens)

### Base Tokens
- **Canvas (배경)**: `#F7F5F2` (따뜻하고 편안한 미색 캔버스)
- **Surface (카드/모달/헤더)**: `#FFFFFF` (순백색 서피스)
- **Border (구분선/아웃라인)**: `#E7E5E4` (절제된 웜 그레이 보더)
- **Ink (기본 본문 텍스트)**: `#1C1917` (시인성 높은 딥 웜 그레이)
- **Muted (보조 텍스트/캡션)**: `#78716C` (부드러운 중간 톤 그레이)

### Primary Accent Tokens (Teal)
- **Accent (주요 액션/버튼/활성)**: `#0F766E` (신뢰감을 주는 딥 틸)
- **Accent Hover (버튼 호버)**: `#0D9488` (경쾌한 틸)
- **Accent Soft (선택된 슬롯/뱃지 배경)**: `#CCFBF1` (은은한 틸 소프트)

### Status & Slot State Tokens (타임그리드 및 상태 뱃지)
- **Available (예약 가능)**: `#ECFDF5` (텍스트: `#065F46` / 보더: `#A7F3D0`)
- **Booked (예약 완료)**: `#DBEAFE` (텍스트: `#1E40AF` / 보더: `#BFDBFE`)
- **In-use (현재 이용 중)**: `#FEF3C7` (텍스트: `#92400E` / 보더: `#FDE68A`)
- **Buffer (청소/정비 버퍼)**: `#F5F5F4` (텍스트: `#78716C` / 사선 패턴 또는 음영)
- **Package (패키지 예약 블록)**: `#E0F2FE` (텍스트: `#0369A1` / 보더: `#BAE6FD`)
- **Blocked (점검/호스트 차단)**: `#E7E5E4` (텍스트: `#57534E` / 비활성화)
- **Conflict / Refund Warn (충돌 경고/취소불가)**: `#FEE2F2` (텍스트: `#9D174D` / 보더: `#FECDD3`)

---

## 2. Radius / Shadow / Typography

### Radius (곡률)
- **Card / Modal**: `16px` (부드러운 곡률)
- **Chip / Badge**: `10px` (필터 및 슬롯 칩)
- **Button / Input**: `12px` (터치 친화적 버튼)

### Elevation & Shadow
- **Card Shadow**: `0 1px 2px rgba(0, 0, 0, 0.05)`
- **Modal / Floating Bar Shadow**: `0 10px 15px -3px rgba(0, 0, 0, 0.08), 0 4px 6px -2px rgba(0, 0, 0, 0.04)`

### Typography (Pretendard & system-ui)
- **Title (20 ~ 28px, SemiBold)**: 화면 메인 헤더, 룸 명칭
- **SubTitle (16 ~ 18px, Medium)**: 세부 섹션 타이틀, 단계별 안내
- **Body (14 ~ 16px, Regular)**: 설명글, 예약자 정보 폼
- **Caption / Grid Label (11 ~ 12px, Regular/Medium)**: 시간 슬롯 라벨, 시설 칩, 부가 안내

---

## 3. UI/UX 구현 규칙 (Devin & Assistant Guidelines)

1. **단일 주요 CTA 원칙**: 화면당 강조되는 기본 버튼(Accent Teal)은 오직 1개만 노출.
2. **반응형 단일 소스**: 모바일 퍼스트(Mobile-First)로 구성하되 태블릿/PC에서는 중앙 640px 모바일 뷰 또는 1200px 대시보드로 유려하게 확장.
3. **네이티브 다이얼로그 금지**: `window.alert`, `window.confirm`, `window.prompt` 사용 절대 불가. 모든 인터랙션은 Warm Ops 토큰 기반의 인앱 Modal 및 Toast 컴포넌트로만 렌더링.

## 4. 다크 모드

- `canvas`, `surface`, `ink`, `muted`, `accent`, 상태 토큰은 `data-theme="dark"`일 때 어두운 팔레트로 전환합니다.
- CTA·사진 오버레이·모달 스크림처럼 밝은 글자나 검은 오버레이를 고정해서 써야 하는 곳은 `inverse-surface`, `inverse-ink`, `scrim` 토큰을 사용합니다. 전경 텍스트 토큰 `ink`를 배경색으로 사용하지 않습니다.
- 라이트 모드는 기본값이며, 저장된 사용자 선택을 OS 색상 설정보다 우선합니다.
