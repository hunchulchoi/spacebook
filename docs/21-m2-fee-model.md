# M2 — 실시간 인원수·요금 breakdown + 패키지 요금 (이슈 #20)

## 요금 모델 (`docs/07` 명세)

- **공간 대여료**: 시간제는 `시간 × hourly_price`; 패키지는 정액
  (Day 10:00–17:00 = 120,000원 / Overnight 19:00–익일 08:00 =
  150,000원).
- **추가 인원 요금**: 기준 `min(4, capacity)`인 초과분 ×
  `rooms.extra_person_fee_hourly`(기본 5,000원) × 시간.
  패키지는 고정 시간(7h/13h) 기준.
- **시설 보증금**: 30,000원 정액 — `totalPrice`에 포함하되 퇴실
  점검 후 환불. 취소 시에는 점검 대상이 없으므로 전액 환불.
- **1인당 부담**: `round(total / party)` — 표시용(원 단위 반올림).

명세 예시 검증: 20,000×3h + 5,000×2명×3h + 30,000 = **120,000원**.

## 구현

- `lib/pricing.ts` — `feeBreakdown`(rentalFee/extraPersonFee/deposit/
  total/perPerson), `PACKAGE_PRICE`, `packageHours`,
  `matchesPackageInterval`(KST 날짜 기준 패키지 고정 구간 정확 일치
  검증). 클라이언트·서버가 같은 순수 함수를 공유.
- `db/schema.ts` + `drizzle/0010_rooms_extra_fee.sql` —
  `rooms.extra_person_fee_hourly` (NOT NULL DEFAULT 5000).
- `components/booking-step.tsx` — 인원 스테퍼(기본값 기준 4인,
  capacity 상한), sticky bar에 대여료/인원/보증금 breakdown과
  1인 요금, checkout 링크에 `mode` 전달. 패키지 카드에 정액
  가격·시간 표기. 칩 탭 로직은 `lib/slots.ts`의 `nextChipPick`
  순수 함수 — 범위 확장 시 인덱스 중복 없음(이전 concat 버그로
  연속성 검증 실패하던 것 수정).
- `checkout/page.tsx` — `mode`(hourly/day/overnight 외 404),
  30분 정렬·24h 상한, `party > capacity` 404, 패키지는 고정
  구간 정확 일치만 허용 → `feeBreakdown` 재계산 후 폼에 전달.
- `components/checkout-form.tsx` — 공간 대여료/추가 인원/보증금
  행 + "보증금은 퇴실 점검 후 전액 환불" 안내. `mode`를
  `submitBooking`에 전달.
- `lib/create-booking.ts` — 서버 재계산(클라이언트 총액 불신),
  패키지 구간 불일치 시 `invalid` 거부.
- `lib/move-booking.ts` — 동일 모델 재가격. 패키지는 이동/리사이즈
  시 고정 구간을 벗어나므로 시간제로 재계산됨(의도적). 익일로 넘어
  가는 예약은 종료 시각을 익일 오픈 시각까지 허용.
- `lib/cancel-booking.ts` — 환불은 대여 부분에만 티어 적용,
  보증금은 전액 반환(점검은 이용 완료 후에만 해당).
- `components/admin-day-grid.tsx` — 이동 확인창 금액을
  `feeBreakdown`으로 계산해 `moveBooking` 저장값과 일치.
  패키지 예약 이동 시 "시간제로 재계산됩니다" 경고. 취소 확인창
  예상 환불액도 동일 공식(보증금 전액 반환).
- URL 파라미터 `party`는 capacity로 클램프 — 불가능한 인원이
  표시되지 않음.

## 한계

- `slot_bookings`에 mode를 저장하지 않음 — 패키지 예약은 구간
  형태로만 식별(`matchesPackageInterval`). 이동 시 시간제 전환은
  확인창 경고로 커버.
- 보증금은 `totalPrice` 안에 포함되며 별도 컬럼이 없음 — 환불
  로직이 `DEPOSIT_KRW`를 떼어 계산. 결제 PG 연동 시 분리 고려.
- 패키지 예약의 익일 이동은 지점 영업시간(익일 오픈) 상한으로만
  제한 — 요일/휴무일 개념은 미구현.

## 검증

- `npm test` → 258/258. 신규: pricing 9(명세 예시, 기준 인원,
  capacity 클램프, 정액 패키지, 패키지 초과 인원, 룸별 단가),
  `nextChipPick` 6(전후 확장·중복 없음·경계 축소·taken fallback),
  create-booking 패키지 정액/초과 인원/구간 불일치 거부/모드 거부,
  move overnight 허용+익일 오픈 초과 거부+party>4 재가격,
  cancel 보증금 전액 반환(0% 티어 포함).
- `tsc --noEmit`, `npm run lint` — 클린.
- 3-에이전트 리뷰(codex + agy; `agent` CLI는 3회 타임아웃으로
  미수렴): 보증금 환불 분리, 패키지 이동 시 정액 소실 경고,
  패키지 가격 미표기, checkout 사전 검증 누락, overnight 이동
  불가 버그, capacity falsy 폴백, 기본 인원.
- Playwright e2e: 칩 연속 선택(10:00→12:00 → 10:00–12:30),
  6명 시 `대여료 50,000 + 인원 25,000 + 보증금 30,000 = 105,000`,
  Day 패키지 `120,000 + 30,000 = 150,000`, checkout 페이지 동일
  breakdown + 환불 안내, `?party=99` 클램프, 잘못된 mode/구간 404 —
  `docs/assets/m2-booking-step-summary.png`,
  `docs/assets/m2-fee-breakdown.png`.
