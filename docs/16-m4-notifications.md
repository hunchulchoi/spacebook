# M4 — Browser Notification + shared toast (이슈 #15)

## 구현

- `lib/dedupe.ts`: 60초 윈도우 키 dedupe (`Dedupe.check`).
- `lib/notify.ts`:
  - `diffBookings(prev, next)` — 스냅샷 diff → new/cancelled/changed/removed
    이벤트 (status + startMs/endMs 모두 비교). 첫 스냅샷(null)은 알림 없음.
  - 그리드 쿼리는 cancelled 행도 포함(셀 표시는 무시) — 취소가 `cancelled`
    이벤트로 정확히 감지됨. 날짜/지점 전환 시 스냅샷 리셋 → 알림 폭발 방지.
  - Dedupe에 만료 키 pruning — 장시간 세션 메모리 누수 방지.
  - `osNotify` — Notification API, granted일 때만 발행,
    `tag=booking-<id>`로 OS 중복 방지. 클릭 → `window.focus()` +
    `spacebook:focus-booking` CustomEvent 발행.
- `lib/toast-store.ts`: 공용 토스트 스토어 — `pushToast`/`dismissToast` +
  `useToasts` (useSyncExternalStore). `ToastHost`가 스택 렌더 + 자동 닫기.
- `admin-day-grid.tsx`:
  - 헤더 "알림 켜기" 버튼 — permission==='default' + 미요청일 때만 노출,
    1회 요청 후 숨김. denied 시 "알림 차단됨" 안내. 드래그 충돌도 OS 알림.
  - 알림 클릭 → 포커스 + 드로어; 해당 예약이 현재 화면에 없으면 안내 토스트.
  - 폴링 refresh로 bookings prop이 바뀌면 diff → dedupe →
    인앱 토스트(cancelled=error 톤) + OS 알림.
  - FOCUS_BOOKING_EVENT 수신 → 해당 예약 드로어 오픈.
  - 기존 로컬 toast state → `pushToast`로 전환(공용 스토어).

## 한계

- 이벤트 소스 = 15초 폴링 diff (SSE/push 미도입). 다른 탭/세션 변경도
  폴링 주기 내 감지됨. 실시간성 필요 시 후속 이슈에서 SSE 전환.
- Notification은 포그라운드 탭에서도 발행(권한 있으면) — spec 그대로.

## 검증

- `npm test` → 142/142 (dedupe 2 + diffBookings 7 — 시간변경/cancelled 우선)
- 3-에이전트 리뷰 반영: cancelled 쿼리 포함, day/branch 스냅 리셋,
  시간변경 diff, dedupe prune, 권한 1회, 토스트 우상단+닫기, ToastHost 레이아웃 이관
- dev `/admin/grid` 200, tsc/lint clean
