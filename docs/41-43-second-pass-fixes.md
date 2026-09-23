# 41–43. 2차점검 버그 수정 — 원장 대사, branch fallback, 패키지 비활성 사유

Plane 이슈 #41, #42, #43 (2차점검 P1/P2) 보완 작업.

## #41 — /admin/migration 원장 파일 읽기 실패

### 원인

`Dockerfile`의 `run` 스테이지가 `.next`, `public`, `node_modules`, `db` 등만
복사하고 `fixtures/`를 누락 — 배포 컨테이너에 `fixtures/legacy-ledger.csv`가
없어 `readFile`이 항상 실패했다.

### 변경

- `Dockerfile`: `COPY --from=build --chown=node:node /app/fixtures ./fixtures`
  추가 — 번들 fixture가 프로덕션 이미지에 포함.
- `lib/migration-report.ts`: `ledgerFilePath()` 추가.
  `LEGACY_LEDGER_PATH` 환경 변수로 원장 경로를 재지정 가능
  (빈 문자열은 미설정 취급 — compose `${VAR:-}` 주입 대비).
- `app/(admin)/admin/migration/page.tsx`: 경로를 `ledgerFilePath()`에서
  해석하고, 읽기 실패 시 해결 경로 + 조치 안내(기본 경로 확인 /
  `LEGACY_LEDGER_PATH` 지정)를 표시.
- `compose.yaml`: 선택 변수 `LEGACY_LEDGER_PATH` 패스스루 + 주석.
- `.env.example`: 변수 문서화.

### 운영자 사용법

실제 레거시 원장 대사: CSV를 컨테이너에 마운트한 뒤 Portainer 스택 변수에
`LEGACY_LEDGER_PATH=/마운트/경로.csv` 설정.

## #42 — /book?branch=bogus 가 강남점으로 조용히 대체됨

### 원인

`app/(customer)/book/page.tsx`가
`branches.find(b => b.id === branchParam) ?? branches[0]`로
매칭 실패 시 첫 지점(강남)으로 무조건 fallback했다.

### 변경

- `?branch` 파라미터가 **있는데** 매칭이 안 되면 redirect 대신 지점 선택
  안내 카드 렌더링: "지점을 찾을 수 없습니다" + 전 지점 링크 목록.
- 매칭 대상을 id + slug/한글명(`findBranchBySlug`)으로 확장 —
  `/book?branch=잠실` 같은 자연스러운 딥링크도 동작.
- 안내 링크에 `?room` 보존: 요청된 room이 속한 지점 링크에만
  `?room=`을 붙여 딥링크 의도를 살림.
- 파라미터 없는 `/book` 진입은 기존처럼 첫 지점으로 redirect (진입점 역할).

## #43 — Day 패키지 비활성 사유 미표시

### 원인

`components/booking-step.tsx`의 `packageBlocked`가 boolean만 반환해
disabled 버튼에 이유를 달 수 없었다.

### 변경

- `packageStatus` 메모: 패키지별 `{ blocked, reason }` 계산.
  - 시작 시간 경과 → `시작 시간(HH:MM)이 지났습니다`
  - 시간대 중복 예약 → `해당 시간대에 다른 예약이 있습니다`
- 모드 토글 아래 비활성 패키지 사유를 인라인 표시
  (`aria-label="패키지 선택 불가 안내"`), "다른 날짜를 선택해 보세요" 힌트 포함.
- URL 복원(`?mode=day`)으로 차단된 패키지가 선택된 경우 패키지 패널의
  문구도 동일 사유로 교체 (기존에는 항상 "예약이 있어" 문구만 표시).

## 테스트

- `tests/book-branch-map.test.tsx` +3: slug 매칭, bogus → 안내 카드,
  `?room` 소유 지점 링크 보존.
- `tests/booking-step.test.tsx` +3: 중복 예약 사유, 시작 시간 경과 사유,
  정상 시 안내 미표시.
- `tests/booking-no-reload.test.tsx`: 기존 느슨한 텍스트 셀렉터
  (`/다른 예약|다시 확인/`)가 새 안내 문구와 중복 매칭 →
  `/방금 다른 예약|다시 확인/`으로 구체화.
- `tests/migration-report.test.ts` +4: `ledgerFilePath` 기본값/오버라이드/
  빈 값, 페이지 오류 경로 안내 문구, Dockerfile fixtures COPY 보장.

## 검증

- `npm test` — 541 passed
- `npm run lint` — 신규 경고 없음
- `tsc --noEmit` — clean

## 3-에이전트 리뷰 반영

codex / cursor-agent / agy 리뷰 후 반영한 사항:

- `?branch` 해석 순서를 `/branch/[slug]`와 동일하게 정렬
  (id → 할당 slug → 이름 별칭) — 중복 정규화 이름에서도 생성 링크가
  올바른 지점으로 해석
- 지점 0개 + bogus `?branch` 조합은 "등록된 지점이 없습니다"로 처리
  (빈 선택 목록 방지)
- 패키지 패널의 `reason` null/undefined 방어 — `"선택할 수 없습니다"`
  폴백으로 "null" 문자열 출력 방지
- `LEGACY_LEDGER_PATH` 공백-only 값은 미설정 취급
- 테스트 보강: 에러 UI의 해결 경로 assert, 정확한 `(HH:MM)` 사유 문구
  매칭, Overnight 중복/경과 케이스, URL 복원된 차단 패키지의 패널 문구,
  점 포함 한글 지점명, 빈 `?branch=` 처리

리뷰에서 기각/보류한 지적:

- 컨테이너 절대 경로가 어드민 오류 UI에 노출 — 어드민 전용 화면이며
  조치 안내에 경로 표시가 필요해 유지
- `packageBlocked` 파생 메모 단순화 — diff 최소화를 위해 유지
  (기능 동일)
