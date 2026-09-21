# M3 — Cancel booking from grid/detail (이슈 #14)

## 구현

- `lib/refund.ts`: 환불 정책 순수함수 — KST **캘린더** D-diff 기준
  (wall-clock ms 아님): D-8 이상 100%, D-3~D-7 50%, D-2~당일~이용 후 0% (docs/07).
- `lib/cancel-booking.ts`: 트랜잭션 — `FOR UPDATE` 잠금 → cancelled/미존재 거부 →
  status=cancelled + updatedAt/updatedBy 감사 + `refund_rate`/`refund_amount`
  적용 티어 저장 (마이그레이션 0008). exclusion 제약이 cancelled를 제외하므로
  슬롯 즉시 해제. blocked 슬롯은 환불 0으로 해제만. 이미 종료된 예약(end<=now)은
  `ended`로 거부 — 정산 이력 오염 방지.
- `actions.ts`: `cancelBookingAction` — 환불율/금액 반환, 에러 메시지 매핑.
- `components/refund-gauge.tsx`: 100/50/0 3단계 타임라인, 현재 구간만
  토큰 컬러로 점등 (100% available / 50% inuse / 0% conflict).
- `admin-day-grid.tsx`: 상세 드로어에 환불 뱃지 스텁(현재 N% 환불 가능/불가) +
  "예약 취소" 버튼 → 인앱 확인 모달 (시간 + RefundGauge + 예상 환불액) →
  확정 시 서버 액션 → 토스트(환불액/율) + router.refresh.
  blocked 슬롯은 "차단 해제" 모달로 분기(게이지/환불액 미노출).
  돌아가기 → 드로어 복귀. pending 중 Esc/백드롭/돌아가기 잠금.
  모달의 환불율은 표시용 "예상"치 — 확정 시 서버가 최신 DB 기준으로 재계산해 반환.

## Known limitation

- admin 서버 액션 인증/권한 미구현 — 프로젝트 전체에 auth 레이어가 아직 없음.
  별도 auth 이슈에서 일괄 처리 필요.

## 검증

- `npm test` → 133/133
  - refund 5케이스: KST 캘린더 경계(D-8 자정/늦은시각, D-3, 당일, 이용 후)
  - cancelBooking DB 8케이스: 취소+감사+티어저장 / 해제 후 재예약 /
    blocked 해제 / 50% 티어 / 종료 거부 / in_use 취소 / 동시취소 1건만 /
    not_found·invalid
  - RefundGauge 마크업 테스트
- dev `/admin/grid` 200, tsc/lint clean
