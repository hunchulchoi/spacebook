# 웹 레이아웃 확장 및 오프캔버스(Side Drawer) 상세 예약

## 배경 및 요구사항

- **웹 너비 확장**: 기존 고객 레이아웃이 모바일 기준(`max-w-[640px]`)으로 고정되어 데스크톱/웹 브라우저에서 화면이 좁고 답답하게 보이는 문제를 해결하기 위해 최대 너비를 `1280px`로 확장.
- **지도 및 룸 전체보기 지원**: 데스크톱 환경에서 지도 높이를 확대하고 "전체보기/축소" 모드를 탑재하여 서울 전역의 지점을 시원하게 조망할 수 있도록 지원하며, 룸 카드 목록을 단일 컬럼에서 반응형 3열 그리드(`grid-cols-1 md:grid-cols-2 lg:grid-cols-3`)로 전면 개편.
- **페이지 이동 없는 오프캔버스 상세/예약 UX**: 룸 클릭 시 전체 페이지 전환(`/book/[roomId]`) 대신 화면 우측에서 슬라이드 인되는 오프캔버스 드로어(`RoomOffcanvas`)를 제공하여, 현재 페이지 맥락을 유지한 채 룸 상세 정보 확인 및 실시간 타임슬롯 예약을 즉시 진행할 수 있도록 UX 혁신.

## 주요 변경 사항

### 1. 고객 레이아웃 너비 확장 (`app/(customer)/layout.tsx`, `components/site-nav.tsx`)
- `CustomerLayout`의 `maxWidth`를 `640px`에서 `1280px` (`max-w-[1280px]`)로 확장.
- 상단 네비게이션 헤더 컨테이너 또한 데스크톱에서 `1280px`에 맞춰 정렬.

### 2. 지도 전체보기 모드 탑재 (`components/kakao-branch-map.tsx`)
- 카카오 지도 헤더에 "전체보기 / 축소" 버튼 탑재.
- 전체보기 모드 활성화 시 지도 높이를 최대 `600px`(`h-[440px] sm:h-[520px] lg:h-[600px]`)로 확장하고, `map.relayout()` 및 `setCenter()`를 자동 동기화하여 시원한 지도 탐색 제공.

### 3. 반응형 룸 카탈로그 그리드 (`components/book-room-catalog.tsx`)
- 넓어진 데스크톱 화면에 맞춰 룸 목록을 모바일 1열, 태블릿 2열, 데스크톱 3열 카드 그리드로 배치.
- 룸 카드 클릭 시 `onSelect` 이벤트 핸들러를 통해 해당 룸의 오프캔버스를 오픈.
- SPA 딥링크 연동: URL 쿼리 파라미터(`?room={id}`)와 양방향 동기화하여 새로고침 시에도 오프캔버스가 유지되고, 브라우저 뒤로가기(`popstate`) 시 자연스럽게 닫힘.

### 4. 오프캔버스 룸 상세 & 실시간 예약 드로어 (`components/room-offcanvas.tsx`)
- 우측에서 부드럽게 슬라이드 인되는 반응형 드로어 UI (`max-w-[560px] md:max-w-[640px] lg:max-w-[720px]`).
- 룸 상세 정보(실시간 사진, 2단계 폴백, 정원, 면적, 시간당 금액, 편의시설 칩) 제공.
- 드로어 내부에 실시간 타임슬롯 예약 컴포넌트(`BookingStep`)를 통합하여, 날짜/패키지/시간대 선택 및 견적 산출 후 곧바로 결제 단계로 전환 가능.
- 웹 접근성 준수: 배경 딤 클릭 시 닫기, `ESC` 키 입력 시 닫기, `overflow: hidden` 스크롤 잠금, `role="dialog"`, `aria-modal="true"`.

### 5. 룸 카드 컴포넌트 확장 (`components/room-card.tsx`)
- `onSelect?: (room: RoomCardData) => void` prop 추가.
- `onSelect` 전달 시 인터랙티브 `<button>`으로 동작하여 오프캔버스를 오픈하고, 미전달 시 기존처럼 `<Link href="/book/[roomId]">`로 동작하여 하위 호환성 유지.

## 검증 및 테스트 결과

- `tests/room-offcanvas.test.tsx` (6건): 오프캔버스 렌더링, 룸 스펙/사진 노출, 닫기 버튼/배경 클릭/ESC 키 이벤트, `BookingStep` 인터페이스 연동 검증.
- `tests/book-room-catalog.test.tsx` (3건): 반응형 룸 그리드 렌더링, 카드 클릭 시 드로어 오픈 및 닫기 인터랙션 검증.
- `tests/room-card.test.tsx` (14건): `onSelect` 지원 및 기존 링크/이미지 폴백/스펙 라벨 전원 검증 통과.
- 전체 40개 테스트 파일, 426개 테스트 100% 통과.
- `npx tsc --noEmit`: 정적 타입 검사 오류 0건.
- `npm run build`: Turbopack 프로덕션 빌드 성공 (린트 경고 0건, 에러 0건).
