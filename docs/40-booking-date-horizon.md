# 40. 예약 날짜 범위 확장 — 14일 날짜 스트립

## 배경

기존 예약 플로우는 "오늘 / 내일" 2개 버튼만 제공했다. 사용자 피드백:

> "오늘 내일만 되나 이런 느낌이 직관적이지 않을까"

Trip.com 등 예약 서비스의 날짜 선택 UX처럼, 예약 가능 범위를 넓히고
각 날짜의 예약 가능 여부를 한눈에 보여주는 방식으로 변경.

## 변경 사항

### `lib/availability.ts`

- `BOOKING_HORIZON_DAYS = 14` 상수 추가 — 오늘부터 +13일까지 예약 가능.
- `kstDayStarts(now, days)` — KST 자정 UTC-ms 배열을 `days`개 반환
  (기존 2-튜플 → 가변 배열).
- `bookingWindow(now, days = BOOKING_HORIZON_DAYS)` — `dayStarts` 가변
  배열 + 마지막 날 +32h(overnight 패키지 꼬리)까지 쿼리 범위.

### `GET /api/rooms/[roomId]/availability`

- `?days=N` 파라미터 (1..14로 클램프, 기본 14).
- 응답 `dayStarts`가 2개 → N개 배열로 확장. 기존 클라이언트는
  배열 첫 요소만으로 rollover를 판정하므로 호환 유지.

### `components/booking-step.tsx`

- `dayStartsUtcMs: number[]` — 길이 제한 없음.
- 날짜 선택 UI: 오늘/내일 토글 → **가로 스크롤 날짜 스트립**.
  - 각 칩: 상단 라벨(오늘/내일/요일) + `M/D` + 가능 여부 도트.
  - 도트: `hasFreeRunMs`로 해당 날 영업시간 내 연속 2시간 이상 빈
    구간이 있으면 초록(`bg-slot-available-ink`), 마감이면 회색
    (`bg-border`). 당일은 현재 시각 이후만 판정.
  - `data-day-idx`, `data-available`, `aria-label="오늘 · 1/6"` 부여.
- `?day=N` — 0..horizon-1 범위의 인덱스. 범위 밖 값은 오늘(0)로 폴백.
- 자정 rollover 판정: `dayStarts[0]` + 배열 길이 비교로 단순화.

### 호출부

- `app/(customer)/book/[roomId]/page.tsx` — 튜플 분해 대신 배열 직접 전달.
- `RoomAvailabilityInfo.dayStartsUtcMs` — `[number, number]` → `number[]`.
- `book-room-catalog.tsx` — API 응답 매핑 캐스트 제거.

## 설계 결정

- **14일 범위**: 위시켓 과제 규모에서 충분한 예약 리드타임. 서버는
  마지막 날 overnight 꼬리까지 한 번의 쿼리로 커버.
- **스트립 vs 캘린더 그리드**: 모바일 1열 레이아웃에서 가로 스크롤
  스트립이 세로 공간을 덜 차지하고, 칩 수(14)가 적어 스크롤 부담도 작음.
- **날짜별 가능 여부 도트**: 시간 칩을 렌더하기 전에 마감 날짜를 알 수
  있어 불필요한 클릭을 줄임. 판정은 검색 API와 동일한 `hasFreeRunMs`
  (연속 2시간 = 최소 예약 단위) 재사용.
- **배열 길이 자유화**: API `?days=`와 prop이 독립적이라 향후 범위
  조정이 상수 하나로 끝남.

## 검증

- 신규 `tests/availability-window.test.ts` (4) + booking-step 스트립
  테스트 (2) + no-reload 날짜 상호작용 테스트 (3) + 라우트 `?days=` (1).
- 전체 521/523 통과 — 실패 2건은 랜딩 히어로 이미지 관련 사용자 진행 중
  작업(무관). tsc/eslint 클린, `next build` 성공.
