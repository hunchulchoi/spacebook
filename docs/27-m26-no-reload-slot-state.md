# M26 — 슬롯 선택 = 클라이언트 상태 전환 (문서 리로드 금지)

이슈: SPACEBOOK-26 `[Meta] No full page reload on slot selection`

## 목표

슬롯 선택·변경·드래그가 항상 클라이언트 상태 전환이며, 문서 리로드가
발생하지 않음을 보장한다.

## 구현

### 1. 단일 클라이언트 상태 모델 (`components/booking-step.tsx`)

`mode(시간제/패키지) · dayIdx · picked[] · party · liveBookings ·
note/tooShort` 하나의 상태 그래프로 요약·요금·가용성이 모두 파생된다.
서버 컴포넌트는 최초 스냅샷만 전달하고 이후 상호작용은 전부 인플레이스.

### 2. URL 동기화 — History API 전용

- 커밋(칩 탭/드래그 확정, 모드·날짜 전환) → `history.pushState`
- 진행 중 드래그·인원 증감 → `history.replaceState` (히스토리 오염 방지)
- `popstate` → `applyUrlState()`가 URL에서 mode/day/party/start/end를
  읽어 칩 인덱스로 복원. 복원 불가(점유·비연속·파싱 실패) 시 인라인
  복구 안내: "이전 선택을 복원할 수 없습니다 — 시간을 다시 선택해 주세요"
- 공유 링크(`?start=&end=`)도 마운트 시 동일 경로로 복원됨

### 3. 가용 현황 인플레이스 갱신

- `GET /api/rooms/[roomId]/availability` → `{ serverNow, bookings[] }`
  (페이지와 동일한 2일 윈도우, `lib/availability.ts`로 공유)
- 트리거: 수동 `↻ 새로고침` 버튼 + window focus + 30초 인터벌(visible 시)
- 로딩: 버튼 `aria-busy` + "예약 현황 확인 중…" (aria-live)
- 실패: 공유 `pushToast` 에러 토스트 (customer layout에 `ToastHost` 마운트)
- 갱신으로 내 선택이 무효화되면 충돌 안내 + `다음` 비활성화
  (picked 칩이 taken으로 뒤집힌 경우도 포함)

## 검증

- `tests/booking-no-reload.test.tsx` (jsdom, 7건):
  pagehide/unload/beforeunload 미발생 + History API만으로 URL 갱신,
  popstate 복원/복구 안내, refresh의 인플레이스 칩 패치·aria-busy·토스트
- 라이브 계측 (`scripts/screenshot-m26.ts`, headless chromium):
  칩 선택→URL `?start=…&end=…` 갱신 동안 `pagehide:0 / unload:0`
- 증빙: `docs/assets/m26-slot-selection.png`, `m26-availability-refresh.png`
  → MinIO `evidence/m26/*`

## 결정 사항

- 탭 1회 = 히스토리 1엔트리(push). 드래그 중간값은 replace로 묶어
  back이 "마지막 커밋 단위"로 동작하도록 함
- 스크롤·포커스·입력값 보존: 칩 버튼 DOM 재사용으로 포커스 유지,
  별도 scroll 조작 없음. 이름/전화번호는 다음 단계(checkout) 입력값 —
  본 페이지 상태 전환과 무관하게 유지됨
