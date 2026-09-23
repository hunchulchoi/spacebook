# 지점 한글명 개편 및 카카오 지도 지점 선택기

## 배경 및 요구사항

- **지점명 한글화**: 영문/시드 형식(`spacebook-seed-gangnam`, `legacy-jamsil`, `legacy-hongdae`)의 지점명을 친근하고 직관적인 한글 지점명(`강남점`, `역삼점`, `잠실점`, `홍대점`)으로 일괄 개편.
- **카카오 지도 기반 지점 선택**: 고객이 서울 주요 권역의 지점 위치를 카카오 지도 상에서 한눈에 확인하고, 마커/오버레이를 클릭하여 즉시 해당 지점의 룸 예약으로 전환할 수 있도록 UX 개편.
- **보안 및 접근성**: `textContent` 및 네이티브 `button` 기반 오버레이 렌더링을 적용하여 저장형 XSS 취약점을 원천 차단하고 키보드 내비게이션/스크린 리더 지원.
- **모바일 최적화 및 복원력**: 모바일 환경에서 지도를 접고 펼칠 수 있는 인터랙션(`지도 접기`/`지도 펼치기`), 접기/재펼침 시 `relayout()` 지도 보정, SDK 미로딩/오프라인 환경에서도 동작하는 대화형 대체 뷰 지원.

## 주요 변경 사항

### 1. 데이터베이스 스키마 및 마이그레이션 (`db/schema.ts`, `drizzle/0014_branch_coordinates.sql`, `drizzle/meta/_journal.json`)
- `branches` 테이블에 `latitude`(위도)와 `longitude`(경도) 컬럼(`doublePrecision`) 추가.
- Drizzle 마이그레이션 저널(`0014_branch_coordinates`) 정합성 보장.
- 기존 DB 레코드 백필 UPDATE문 내장 및 `scripts/seed.ts` 동기화:
  - 강남점: 서울 강남구 테헤란로 1 (37.497952, 127.027619)
  - 역삼점: 서울 강남구 테헤란로 152 (37.500622, 127.036495)
  - 잠실점: 서울 송파구 올림픽로 300 (37.513261, 127.100134)
  - 홍대점: 서울 마포구 양화로 160 (37.556826, 126.923788)
  - 성수점, 종로점, 마포점 등 서울 주요 7개 거점 좌표 프리셋 구축.

### 2. 지점 헬퍼 모듈 (`lib/branches.ts`)
- `formatBranchKoreanName(name)`: 영문 레거시 지점명 자동 한글 변환 및 정규화.
- `isValidCoordinate(lat, lng)`: 위도(33~39) 및 경도(124~132) 대한민국 지리적 범위 및 유한수(Finite) 검증.
- `getBranchCoordinates(branch)`: 유효 좌표 검증 후 저장된 DB 좌표 반환, 비정상/결측치인 경우 권역 프리셋 및 서울 중심 좌표로 안전 폴백.
- `DEFAULT_BRANCH_LOCATIONS`: 서울 주요 7개 거점(강남, 역삼, 잠실, 홍대, 성수, 종로, 마포) 표준 위치 좌표 제공.

### 3. 카카오 지도 지점 선택기 (`components/kakao-branch-map.tsx`)
- Kakao Maps JavaScript API 안전 비동기 로딩 (`//dapi.kakao.com/v2/maps/sdk.js?autoload=false` 및 `kakao.maps.load()` 콜백 체인 보장).
- `CustomOverlay` 렌더링 시 `innerHTML` 대신 `textContent`를 사용한 네이티브 `button` 요소 생성으로 XSS 방지 및 키보드 접근성 확보.
- 지도 접기/재펼침 시 DOM 인스턴스를 유지하고 `map.relayout()` 및 `map.setCenter()`를 자동 호출하여 렌더링 깨짐 방지.
- 지점 전환 시 기존 마커 오버레이를 메모리에서 정리(`setMap(null)`) 후 재배치.
- 테스트/오프라인 환경을 위한 인터랙티브 폴백 지도 뷰(한강/서울 권역 맵 그래픽) 내장.

### 4. 예약, 확인, 조회 및 어드민 연동
- `/book`: 헤더 서브타이틀 및 지점 칩에 한글명 적용, `KakaoBranchMap` 상단 배치.
- `/book/confirm/[id]`, `/book/lookup`, 어드민 예약 테이블: `formatBranchKoreanName`을 적용하여 영문 지점명 노출 경로 완전 제거.
- `lib/migration-report.ts`: 레거시 대사 시 한글/영문 지점명 동등 비교 처리.

## 검증 및 테스트

- `tests/branches.test.ts`: 한글 변환, 좌표 검증(`isValidCoordinate`), 이상치/해외좌표 폴백, 유닛 테스트 (12건 통과).
- `tests/kakao-branch-map.test.tsx`: 카카오 지도 마커 렌더링, XSS 보안 검증, 접기/재펼침 `relayout` 수명주기, SDK 모의 테스트 (8건 통과).
- `tests/book-branch-map.test.tsx`: `/book` 페이지 서버 컴포넌트 지도 렌더링 및 지점 전환 통합 테스트 (2건 통과).
- 전체 38개 테스트 파일, 406개 테스트 100% 통과.
- `npx tsc --noEmit`: TypeScript 타입 오류 0건.
- `npm run build`: Turbopack 프로덕션 빌드 성공 (타입/린트 오류 0건).
