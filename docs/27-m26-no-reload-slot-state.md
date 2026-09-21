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
  · 드래그 진행 중에는 URL을 쓰지 않음 — 중간 프레임이 확정 엔트리를
    덮어쓰고 pointerup에서 상태 불변으로 push가 누락되는 버그 방지
    (`dragRef` 가드 + `commitSeq`로 커밋 시 강제 동기화)
- 하이드레이션 게이트: 첫 `applyUrlState` 적용 전에는 URL을 쓰지 않음 —
  공유 링크 `?start&end`가 마운트 시 지워지는 레이스 방지
- `popstate` → `applyUrlState()`가 URL에서 mode/day/party/start/end를
  읽어 칩 인덱스로 복원. 복원 시에도 `commitPick` 경로로 최소 2시간
  검증(공유/조작된 URL의 30분 선택은 확장 또는 `tooShort` 차단).
  복원 불가(점유·비연속·파싱 실패) 시 인라인 복구 안내
- 공유 링크(`?start=&end=`)도 마운트 시 동일 경로로 복원됨

### 3. 가용 현황 인플레이스 갱신

- `GET /api/rooms/[roomId]/availability` → `{ serverNow, dayStarts,
  bookings[] }` + `Cache-Control: no-store` (페이지와 동일한 2일 윈도우,
  `lib/availability.ts`로 공유)
- 트리거: 수동 `↻ 새로고침` 버튼 + window focus + 30초 인터벌(visible 시)
  · focus/visibilitychange 동시 발생·연타는 in-flight dedupe으로 1회만
- 로딩: 버튼 `disabled` + `aria-busy` + "예약 현황 확인 중…" (aria-live)
- 실패: 수동 새로고침만 에러 토스트, 백그라운드 폴링 실패는 무음 처리
  (customer layout에 `ToastHost` 마운트)
- 자정 rollover: `dayStarts`가 바뀌면 인덱스 기반 선택이 다른 시각을
  가리키는 것을 막기 위해 선택 초기화 + 인라인 안내
- 갱신으로 내 선택이 무효화되면 충돌 안내 + 요약바에 마감된 범위 유지
  + `다음` 비활성화 (picked 칩이 taken으로 뒤집힌 경우도 포함)
- `다음` 비활성 시 `tabIndex=-1` + click preventDefault — 키보드로
  비활성 CTA 진입 불가

## 검증

- `tests/booking-no-reload.test.tsx` (jsdom, 14건):
  pagehide/unload/beforeunload 미발생 + History API만으로 URL 갱신,
  실제 `history.back()` 복원(드래그 커밋 포함), popstate 복구 안내,
  공유 링크 하이드레이션, 2시간 미만 복원 차단, 패키지 모드 복원,
  refresh 인플레이스 패치·aria-busy·토스트·dedupe·무음 실패·자정 rollover
- `tests/availability-route.test.ts` (3건): uuid 가드 404, 응답
  shape/`no-store`, 미지 룸 빈 목록
- 라이브 계측 (`scripts/screenshot-m26.ts`, headless chromium):
  칩 선택→URL `?start=…&end=…` 갱신 동안 `pagehide:0 / unload:0`
  (assert 내장 — 위반 시 비정상 종료)
- 증빙: `docs/assets/m26-slot-selection.png`, `m26-availability-refresh.png`
  → MinIO `evidence/m26/*`
- 3에이전트 리뷰 반영: 드래그 중 URL 오염·pointerup push 누락(codex),
  하이드레이션 전 URL 덮어쓰기(agent), 2h 최소 복원 우회·이중 fetch·
  백그라운드 토스트 남발·자정 rollover·no-store·키보드 접근성(agy)

## 결정 사항

- 탭 1회 = 히스토리 1엔트리(push). 드래그 중간값은 replace로 묶어
  back이 "마지막 커밋 단위"로 동작하도록 함
- 스크롤·포커스·입력값 보존: 칩 버튼 DOM 재사용으로 포커스 유지,
  별도 scroll 조작 없음. 이름/전화번호는 다음 단계(checkout) 입력값 —
  본 페이지 상태 전환과 무관하게 유지됨
