# M2 — Guest checkout + mock pay + confirmation (이슈 #11)

## 구현

- `lib/checkout.ts`: 순수 검증 — 이름 ≥2자, 휴대폰 010 형식, 시간 구간 유효, 인원 1..100, roomId UUID. `normalizePhone` 숫자만.
- `lib/create-booking.ts`: 트랜잭션 — 전화번호로 고객 재사용/생성 → idempotency_key 재조회(더블서브밋 멱등) → `slot_bookings` confirmed insert. 결과 유니온 `ok | conflict(23P01) | invalid | error`.
- 스키마: `slot_bookings.idempotency_key` + 부분 유니크 인덱스 `slot_bookings_idem_uq` (0005).
- Server action `checkout/actions.ts`: 성공 시 `redirect(/book/confirm/:id)`.
- `components/checkout-form.tsx`: 이름/전화 + 요약(일시/인원/금액) + `₩xx 결제하기`. 충돌·검증 실패 → 인앱 토스트(`components/toast.tsx`), 스텝 유지. 네이티브 다이얼로그 없음.
- `book/[roomId]/checkout/page.tsx`: searchParams(start/end/party) 검증 + 룸 로드 + 가격 재계산(서버). 잘못된 파라미터/초과 인원 → 404.
- `book/confirm/[id]/page.tsx`: 예약번호(앞 8자리)+지점/룸/일시/인원/금액.
- BookingStep "다음" → checkout 링크(소프트 네비, start/end/party 전달).

## 설계 결정

- 가격 서버 재계산 — 클라이언트 조작 방지.
- idempotency_key 클라이언트 생성(UUID) → 폼 마운트 시 1회 생성, 같은 폼 재제출 = 같은 키.
- 결제는 mock — PG 연동은 이슈 범위 밖.
- drizzle 에러 래핑: 실제 pg code는 `e.cause.code`.

## 검증

- `npm test` → 73/73 (checkout 검증 8 + createBooking DB 7 + 폼 렌더 5 추가)
- dev 서버: checkout 200(파라미터), 404(없음), room step 200
- `tsc --noEmit`, `eslint` clean
