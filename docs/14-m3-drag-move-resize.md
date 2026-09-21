# M3 — Drag move + resize booking (이슈 #13)

## 구현

- 스키마 0007: `slot_bookings.updated_at`, `updated_by` 감사 스텁.
- `lib/move-booking.ts`: 트랜잭션 — `FOR UPDATE` 잠금 → 취소 예약 거부 →
  지점 영업시간(KST, open~close) 서버 검증 → 자기 자신 제외 overlap 사전검사
  (우호적 conflict; exclusion 제약이 최종 방어선) → 가격 재계산
  (hours×hourlyPrice, blocked는 0원 유지) → start/end/price/audit 갱신.
  23P01→conflict.
- `actions.ts`: `moveBookingAction` — 성공/충돌/미존재 메시지 매핑.
- `lib/drag.ts` 순수 로직: `dragModeForCell`(1셀 예약은 move 전용),
  `clampMove`/`clampResize`(영업시간 클램프), `overlapsAny`(클라이언트 사전 충돌).
- `components/admin-day-grid.tsx` 드래그:
  - pointerdown은 pendingRef에만 기록 → 6px 이동 시에만 drag 활성화
    (짧은 탭 = 클릭 → 상세 드로어 유지, 레이스 없음).
  - pointerenter로 hover 추적 → 고스트 프리뷰(accent ring), 영업시간 밖은 클램프.
    충돌 위치는 `slot-conflict` 토큰 링으로 표시.
  - pointerup → 충돌 시 즉시 토스트 거부, 아니면 인앱 확인 모달
    (기존/변경 시간 + 재계산 금액 + 차액 표기; blocked는 금액 행 숨김).
  - pointercancel → 드래그 취소. 테이블 이탈 시 hover 리셋.
  - 드롭 후 click은 suppressClickRef로 억제. select-none. Esc 취소.
- 클릭(짧은 탭)은 여전히 상세 드로어.

## 제약

- 같은 룸 내 이동만 (룸 간 이동은 미지원).
- 30분 단위 스냅 — 셀 그리드와 일치.
- 모바일 터치: 스크롤 제스처는 pointercancel로 드래그를 취소
  (touch-none 미적용 — 셀 위에서 페이지 스크롤 허용).

## 검증

- `npm test` → 119/119
  - `lib/drag.ts` 13케이스: 모드 판정(1셀 move 전용), 클램프, overlap
  - moveBooking DB 8케이스: 이동(start/end/감사 assert)/리사이즈/충돌/
    자기겹침 허용/취소 거부/정렬 거부/영업시간 밖 거부/blocked 0원
  - DnD 상호작용은 순수 로직 단위테스트로 커버(jsdom 미도입) — 수동 dev 검증 병행
- dev `/admin/grid` 200, `tsc --noEmit`/`eslint`/`next build` clean
- 3-에이전트 리뷰 지적 반영: 1셀 move 불가 버그, 클릭 레이스, 충돌 고스트,
  pointercancel, blocked 가격, 영업시간 서버 검증
