# M3 — 청소 버퍼 15–30분 + 원클릭 긴급 차단 (이슈 #24)

## 모델

- 버퍼는 **파생 가용성**이다. 예약 레코드의 start/end는 그대로 두고,
  live 예약(confirmed/in_use)의 점유 구간을 `[start − buffer,
  end + buffer)`로 확장해 해석한다. `blocked` 행은 청소가 필요
  없으므로 자기 범위만 점유한다. 이력(booking row)을 변경하지 않는다.
- 대칭: 신규 예약은 앞 예약의 **뒤쪽 꼬리**와 다음 예약의 **앞쪽
  여유** 둘 다를 지켜야 한다(`s < ex.end + buf && ex.start < e + buf`).
  30분 슬롯 그리드에서 `[ex.start − buf, ex.start)` 칩은 어떤 유효
  예약에도 속할 수 없으므로 고객 칩/서버 검증이 같은 구간을 막는다.
- `rooms.buffer_minutes` — `CHECK (0, 15, 30)` (마이그레이션 0012).
- `slot_bookings.block_reason`, `block_batch_id` — 차단 사유와
  긴급 차단 배치 키(마이그레이션 0012/0013).
- 참고: 30분 정렬 슬롯 위에서는 15분과 30분 버퍼의 효과가 같다
  (`end+15`도 다음 30분 칩을 점유). 스펙상 두 선택지를 유지한다.

## 구현

- `lib/buffer.ts` (신규):
  - `bufferConflicts` / `occupiedEnd` / `freeGaps` — 순수 함수.
  - `lockRoom(tx, roomId)` — `pg_advisory_xact_lock`으로 방 단위
    쓰기 직렬화. `createBooking`, `moveBooking`, `emergencyBlock`,
    `blockSlot`, `cancelBooking`이 모두 이 락을 잡아 갭 계산/검증이
    경주하지 않는다.
  - `findBufferConflict(tx, …, excludeId?)` — 배타 제약은 raw 겹침만
    보므로 버퍼 확장 충돌은 트랜잭션 안에서 별도 검사.
  - `setRoomBuffer` — 0/15/30 외 거절, 존재하지 않는 룸 거절.
    버퍼를 키울 때 새 버퍼보다 좁은 기존 인접 예약 갭을 `affected`로
    반환 — 예약은 보존(AC)하고 운영자에게 인라인으로 알린다.
  - `emergencyBlock` — 지금(현재 30분 슬롯까지 포함, floor 스냅)부터
    오늘 마감까지 모든 빈 갭을 `blocked` 행으로 채운다. 기존 예약은
    갭을 분할하며 보존(`kept`). 사유/actor/시각/`block_batch_id` 감사.
    재실행 멱등, 배타 제약 위반(23P01)은 `conflict`로 변환.
  - `unblockBatch(batchId)` — 해당 배치의 `blocked` 행만 취소.
    호출자가 임의 id를 넘겨도 다른 차단/예약을 해제할 수 없다.
- `lib/create-booking.ts` — `lockRoom` 후 **트랜잭션 안에서**
  `bufferMinutes`를 재조회(트랜잭션 밖 select는 설정 변경과 경주해
  stale할 수 있음). 충돌 시 `conflict`.
- `lib/move-booking.ts` — 동일하게 lock + 검사(`excludeId`로 자기
  자신 제외). `blocked` 행 이동은 버퍼 검사를 건너뛴다.
- `lib/admin-slot.ts` / `lib/cancel-booking.ts` — 협력 락 추가.
- `lib/grid.ts` — `cellStatus`에 `buffer` 상태: 빈 셀 중 live 예약의
  `[end, end+buffer)` 꼬리에 들어가면 `buffer`.
- 어드민 그리드 (`components/admin-day-grid.tsx`):
  - 방 헤더에 버퍼 select — 변경 즉시 저장 + 성공/경고 토스트.
    `affected`가 있으면 영향 시간(HH:MM–HH:MM)을 인라인으로 나열.
  - `긴급 차단` 버튼은 오늘 보기에서만 노출.
  - 범례에 `청소 버퍼` 추가, 버퍼 셀은 dashed 보더 + `청소` 라벨.
    클릭 시 생성 모달 대신 버퍼 안내 토스트.
  - 차단 셀 상세 패널에 차단 사유 + 기록자 + 시각 표시.
  - Esc가 긴급 모달도 닫음.
- `components/admin-emergency-block.tsx` (신규) — 사유 입력 +
  인앱 확인 모달. 성공 시 차단된 갭과 유지된 예약을 시간으로 나열,
  `되돌리기`는 배치 id로 되돌림. 재시도 시 이전 오류 초기화.
  네이티브 dialog 미사용.
- 서버 액션 (`app/(admin)/admin/grid/actions.ts`) — 세 액션 모두
  경계에서 예외를 잡아 `{ok:false, message}`로 변환.
- 고객 페이지 (`components/booking-step.tsx`) — live 예약은
  `[start−buf, end+buf)`로 칩을 비활성화(서버와 동일 대칭 규칙 —
  패키지 `packageBlocked`도 같은 intervals를 쓰므로 자동 적용).
  `각 예약 후 N분 청소 버퍼가 적용됩니다` 안내 문구.

## 한계

- 긴급 차단은 오늘 잔여 시간만 커버. 미래 사전 차단은 기존
  `blockSlot` 경로.
- actor는 인증 계층이 없는 MVP 구조상 `"admin"` 리터럴로 기록된다
  (기존 move/cancel과 동일 신뢰 경계). 인증 도입 시 세션 id로 교체.
- 버퍼는 양방향 대칭 — 새 예약이 다음 예약 직전에 끝날 때도
  `end + buffer <= next.start`를 요구한다.
- 15분/30분은 30분 슬롯 그리드에서 동일한 차단 효과(상기).

## 검증

- `tests/buffer.test.ts` 19건: 순수 함수 경계(정확히 end+buffer 허용/
  부족 거절, blocked 꼬리 없음, buffer=0 raw 겹침), freeGaps,
  생성/이동 충돌·경계 허용, setRoomBuffer 검증+미존재 룸+affected,
  emergencyBlock 갭 분할·kept·사유 감사·멱등, unblockBatch 배치
  스코프·malformed/unknown 거절.
- `tests/booking-step.test.tsx` — 버퍼 칩 비활성 + lead-in 대칭
  (09:30 비활성/09:00 활성/꼬리 11:00 비활성/11:30 활성) + 안내 문구.
- `tests/grid.test.ts` — buffer 셀/차단 꼬리 없음.
- 전체 309 tests, `tsc --noEmit`, eslint 클린.
- 브라우저 E2E (legacy-jamsil, A룸 buffer=30):
  - 그리드에 20:30 `청소` 셀, 범례/버퍼 select/긴급 차단 버튼.
  - 버퍼 셀 클릭 → 생성 모달 대신 `…은 직전 예약의 청소 버퍼입니다`
    토스트.
  - B룸 긴급 차단 → 모달 → 22:00–23:00 `차단` 셀 + 결과 패널 →
    되돌리기 → 복원, DB에 cancelled + reason + actor + batch 유지.
  - 빈 갭 시 `차단할 빈 시간이 없습니다 — 기존 예약 1건은 유지:
    21:00–23:00` 인라인.
  - 고객 페이지(회의실2, buffer=30): 내일 15:00–16:00 예약 기준
    14:30(lead-in)·15:00·15:30·16:00(꼬리) 비활성, 14:00/16:30 활성.
- 스크린샷: Plane 첨부 (admin grid + customer page).
