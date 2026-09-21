# M3 — 현장 +1시간 연장 (이슈 #25)

진행 중(confirmed/in_use)이고 아직 종료 전인 예약을, 다음 시간대가
비어 있을 때 한 번의 확인으로 정확히 1시간 연장한다.

## 모델

- 자격: `status ∈ {confirmed, in_use}` && `endAt > now`. 취소/차단 행은
  불가.
- 새 종료 = `endAt + 1h`. 상한(`extensionEndCapMs`, `lib/slots.ts`)은
  `moveBooking`과 같은 규칙: 예약 시작이 속한 KST 영업일의
  `closeHour`까지. 자정을 넘는 overnight 예약은 익일 `openHour`까지만.
- 충돌: 델타 구간 `[endAt, endAt+1h)`에 대해 #24와 동일한 대칭 버퍼
  규칙을 적용 — `s < ex.end + buf && ex.start < e + buf`. 즉 다음
  예약의 앞쪽 청소 버퍼까지 비어 있어야 연장 가능하고, 연장분 뒤의
  자기 버퍼도 다음 예약을 침범하면 안 된다.
- 연장료 = `hourlyPrice + extraPersonFeeHourly × max(0, party −
  min(4, capacity))` — `lib/pricing.ts`의 `extensionFee`가
  `feeBreakdown`과 같은 기준 인원/초과인원 단가를 쓴다. **보증금은
  재과금하지 않는다**(기존 보증금이 연장분까지 커버).
- 패키지 예약도 동일하게 시간제 1시간분을 가산한다(패키지 정액은
  그대로 유지, 마진 요금만 추가).

## 구현

- `lib/extend-booking.ts` (신규):
  - `extensionInfo(db, bookingId, now)` — 읽기 전용 미리보기. UI가
    새 종료/추가 요금/버퍼를 미리 보여주기 위한 것이며, 쓰기 없음.
  - `extendBooking(db, {bookingId, expectedEndAt, expectedFee, actor,
    now})` — 단일 트랜잭션. **잠금 순서: 룸 advisory xact lock 먼저,
    그 다음 예약 행 `FOR UPDATE`** — 생성/차단 writer가 advisory를
    먼저 잡으므로 행 먼저 잡으면 40P01 교착이 생긴다. 같은 순서를
    `cancelBooking`/`moveBooking`에도 적용.
  - 멱등 가드: `expectedEndAt`가 주어지면 현재 `endAt`와 정확히
    일치해야 한다 — 큐에 쌓인 중복 제출이 +2h로 적재되는 것을 막는다.
    `expectedFee`가 주어지면 재계산된 연장료와 일치해야 한다 — 미리보기
    가격이 변동됐을 때 조용히 다른 금액을 청구하지 않는다. 둘 다
    불일치 시 `stale`.
  - 충돌 시 원본 행은 그대로(UPDATE 전에 반환). 비협력 writer의 raw
    겹침이 배타 제약(23P01)을 터뜨리거나 잔여 교착(40P01)이 나도
    `conflict`로 변환 — drizzle가 드라이버 에러를 `.cause`로 래핑하므로
    양쪽을 언랩한다.
  - 반환 코드: `invalid | not_found | not_active | ended | stale |
    closed | conflict`.
  - 게스트 토큰: `signExtendToken`/`verifyExtendToken` —
    `HMAC-SHA256(bookingId|endAt|fee|exp)` + `timingSafeEqual`.
    `EXTEND_TOKEN_SECRET` 사용, 미설정 시 `LOOKUP_CODE_SECRET` 폴백,
    프로덕션에서 둘 다 없으면 부팅 시 throw. TTL 10분.
- `lib/buffer-rules.ts` (신규) — `BUFFER_CHOICES`, `bufferOk`,
  `occupiedEnd`, `bufferConflicts`, `freeGaps` 순수 함수를
  `lib/buffer.ts`에서 분리. 클라이언트 컴포넌트가 DB 드라이버를
  번들에 끌어오지 않고 같은 규칙을 쓰기 위함(`buffer.ts`는
  re-export로 호환 유지).

## UI

- 어드민 그리드 상세 패널 — `extensionPreview()`가 서버와 동일 규칙으로
  사전 판정해, 가능한 예약에만 `+1시간 연장 · ₩N` 버튼을 노출한다.
  **델타가 자정을 넘으면 버튼을 숨긴다** — 그리드가 fetch한 당일
  행만으로는 익일 이웃을 볼 수 없어 미리보기가 불완전해지기 때문
  (서버 검증은 그대로 적용). 확인 모달은 기존 종료 → 새 종료, 추가
  요금, 연장 후 총액, 버퍼 안내를 보여주고 `expectedEndAt`+
  `expectedFee`를 함께 제출한다. 실패는 모달 안에 `role=alert`로
  인라인 표시하고 `router.refresh()`로 최신 상태를 다시 읽는다.
  Esc 닫기 지원.
- 게스트 confirm 페이지 — `confirmed`와 `in_use` 모두 허용(현장 연장의
  주 사용 시점). 서버가 `extensionInfo`를 계산하고 성공 시
  `signExtendToken`으로 단기 토큰을 발행해 `ExtendCard`에 내려준다.
  카드는 `bookingId + endAt + fee + token`을 액션에 제출 — 토큰이
  예약/종료/요금/만료에 바인딩되므로 URL만으로 임의 금액을 쓸 수 없다.
  자격이 없으면 버튼 대신 사유 문구, 실패 시 확인 상태를 유지한 채
  인라인 에러를 보여준다.
- 어디에도 `alert`/`confirm`/`prompt`를 쓰지 않는다.

## 검증

- `tests/extend-booking.test.ts` (11 tests) — 성공(+1h/요금/총액/감사),
  초과인원 요금, 다음 시간 점유 충돌, 다음 예약 버퍼 침범 충돌,
  마감 초과, 종료/취소 예약 거절, 미리보기 비파괴, 충돌 시 원본 보존,
  `expectedEndAt` 재제출 `stale`, `expectedFee` 불일치 `stale`,
  overnight cap(익일 openHour까지만), 토큰 round-trip/변조/만료.
- 브라우저 E2E — 어드민: 상세 패널 +1h 버튼 → 확인 모달 → DB 반영
  (endAt/totalPrice/updatedBy), 경쟁 예약 삽입 후 확정 시 인라인 충돌
  메시지 + 원본 보존. 게스트: 카드 → 확인 → 완료 배너 + 금액 갱신.

## 알려진 한계

- 연장은 정확히 1시간 고정, 반복 적용 가능(매번 재검증).
- `extensionInfo`는 비트랜잭션 미리보기 — 표시와 확정 사이에 상태가
  바뀔 수 있으므로 확정은 항상 `extendBooking`의 트랜잭션 검증이
  최종 판정한다(`expectedEndAt`/`expectedFee`가 어긋나면 `stale`).
- 연장료는 `totalPrice`에 합산되지만 별도 결제 캡처 수단이 없다 —
  이후 취소 시 환불 로직이 `totalPrice − 보증금`을 기준으로 하므로
  미수 연장료가 환불 대상에 포함될 수 있다. MVP에서는 운영상
  합계로 간주하고, 결제 캡처/정산 분리는 후속 이슈로 넘긴다.
