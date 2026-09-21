# M2 — 스마트 출입 패스: 도어락 PIN + 알림톡 mock (이슈 #21)

## 구현

- `db/schema.ts` + `drizzle/0011_access_passes.sql` — `access_passes`
  테이블: `booking_id`(unique), `scheduled_at`(입실 30분 전),
  `status`(pending|sent|failed), `sent_at`, `resend_count`,
  `last_attempt_at`, `updated_by`. PIN 평문은 저장하지 않는다.
- `lib/access-pass.ts`:
  - `derivePin(bookingId)` — HMAC-SHA256(`ACCESS_PIN_SECRET`,
    `pin:{bookingId}`) 상위 4바이트 → 4자리. 테이블 유출만으로는
    PIN을 알 수 없고, bookingId에 바인딩되므로 다른 예약의 PIN은
    절대 통과하지 않는다. production에서 env 미설정 시 throw,
    `.env.example` 문서화.
  - `sendAlimtalkMock` — 실 프로바이더 미호출. 메시지에 룸명·
    이용 시간·만료 시각·PIN 포함. 전화번호가 `0000`으로 끝나면
    결정적 실패(`mock_provider_rejected`). 로그 라인은 마스킹된
    PIN(`****`)과 마스킹된 번호만 남긴다.
  - `ensureAccessPass` — confirmed 예약에 패스 1건 보장
    (bookingId unique → 멱등). `createBooking` 트랜잭션 안에서
    호출해 예약과 동시에 스케줄된다.
  - `deliverDuePass` — `pg_advisory_xact_lock(hashtext(bookingId))`
    하에 pending && due인 패스를 mock 발송 → sent/failed +
    `last_attempt_at`. 스케줄러가 없는 MVP이므로 confirm 페이지
    렌더 시점에 lazy 호출된다. 취소된 예약은 발송하지 않는다.
  - `resendAccessPass` — 같은 lock 안에서 `last_attempt_at` 기준
    60초 쿨다운 검사 후 재발송. `resend_count` 증가 +
    `updated_by` 기록(감사). 동시 재발송 요청은 직렬화돼 한 건만
    통과한다.
  - `verifyAccessPin` — 유효 구간 `[scheduled_at, end_at]` 외에는
    `not_due`/`expired`, 구간 내 비교는 `timingSafeEqual`. 취소·차단
    예약이나 미발송(`sent` 아님) 패스는 구간 안에서도 `invalid`.
    비UUID bookingId는 DB 접근 전 거부, UUID는 소문자 정규화 후
    HMAC(대소문자 무관).
- `lib/move-booking.ts` — 이동/리사이즈 시 같은 트랜잭션에서
  `scheduled_at`을 새 시작 −30분으로 갱신하고 발송 상태를 `pending`으로
  리셋(시간 정보가 바뀌므로 새 안내가 재발송되도록).
- `lib/lookup.ts` — 코드 검증 성공 시 게스트의 confirmed 예약들에 대해
  due 패스를 lazy 발송(건당 격리 — 발송 실패가 조회를 깨지 않음).
  confirm 페이지 방문 없이도 조회 경로에서 발송이 일어난다.
- `app/(customer)/book/confirm/[id]/page.tsx` — 예약 로드 후
  `deliverDuePass`를 lazy 호출하고 패스 상태를 렌더한다. PIN 평문은
  서버가 `sent` + 유효 구간일 때만 prop으로 내려보낸다.
- `app/(customer)/book/confirm/[id]/actions.ts` — `resendPassAction`
  서버 액션. 비문자열/비UUID 입력은 DB 접근 전 거부.
- `components/access-pass-card.tsx` — Warm Ops 카드 + 뱃지
  (발송 예정/완료/실패/만료). 실패 시 재발송 버튼, 쿨다운/실패는
  인라인 토스트. 네이티브 alert/confirm/prompt 미사용.

## 부가 수정

- `lib/create-booking.ts` — 동시 더블서밋의 패자가 커밋 타이밍에
  따라 `23505`(idempotency unique) 대신 `23P01`(exclusion overlap)을
  받는 레이스 수정. catch에서 idempotencyKey로 승자를 먼저 조회한 뒤
  없을 때만 conflict를 반환한다.

## 한계

- 실 알림톡 발송은 mock — 스케줄러가 없어 발송은 confirm 페이지 렌더
  또는 게스트 조회(verifyLookupCode) 시점에 lazy하게 일어난다.
  게스트가 어느 경로도 열지 않으면 발송되지 않는다(PoC 합의 범위).
- confirm 페이지는 예약 UUID 소유로 인증을 대신한다 — MVP는 어드민을
  포함해 인증 계층이 없는 구조와 동일한 신뢰 경계. URL 유출 시 PIN
  열람·재발송이 가능하므로 운영 단계에서는 조회 인증 세션이나 서명
  토큰 게이팅이 필요하다.
- `verifyAccessPin`은 lib API로만 존재 — 실제 도어락 단말 연동이나
  PIN 입력 UI는 범위 밖. docs/07 Step 5의 QR/와이파이/지도 링크도
  이 이슈 범위 밖이다.
- PIN은 예약 단위로 고정(재발송·이동 시 동일 PIN). PIN 로테이션은
  미구현.

## 검증

- `tests/access-pass.test.ts` 12건: PIN 유도 결정성/바인딩, mock
  메시지 내용·결정적 실패·마스킹, 패스 스케줄(−30분), 멱등 생성,
  due 전 pending 유지/due 시 sent·failed, 재발송 쿨다운+감사,
  유효 구간(not_due/invalid/expired/타 예약 PIN), no_pass.
- 전체 스위트 270 tests, lint, tsc 클린.
- 브라우저: 15분 후 시작 예약 → confirm 페이지에서 lazy 발송 →
  "발송 완료" + PIN 4자리 + 만료 시각 표시. 실패 접미사 번호 예약 →
  "발송 실패" + 재발송 버튼 → 클릭 시 "N초 후 다시 시도" 토스트.
- 스크린샷: `docs/assets/m2-access-pass-pin.png`,
  `docs/assets/m2-access-pass-failed.png`.
