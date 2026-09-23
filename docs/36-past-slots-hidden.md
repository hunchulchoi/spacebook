# 예약 시간 선택 — 지난 시간 칩 비표시

## 배경

예약 플로우의 시간 칩 선택기(`BookingStep`, 룸 상세 오프캔버스 및 `/book/[roomId]` 공용)에서 이미 지난 시간대가 취소선+disabled 버튼으로 렌더링되어 목록이 길고 지저분해 보였음. 사용자 요청으로 지난 시간은 아예 표시하지 않기로 결정.

## 변경 사항

### `lib/slots.ts`

- `Slot` 인터페이스에 `past: boolean` 추가 — `nowMs` 기준 슬롯 종료 시각이 지났으면 true (`end <= nowMs`).
- `taken`에는 기존처럼 past도 포함 — 선택 로직(`selectionFromChips`, `expandToMin`, `dragPick`)의 인덱스 정합성 유지를 위해 배열에서 제거하지 않고 플래그만 추가.

### `components/booking-step.tsx`

- 시간 칩 렌더링 시 `s.past`인 슬롯은 DOM에서 스킵 — `data-chip-idx`가 배열 인덱스를 그대로 참조하므로 드래그/키보드 내비/자동확장 로직 무영향.
- 오늘 칩이 전부 지났으면 "오늘은 예약 가능한 시간이 없습니다" 안내 문구 표시.
- 예약된 미래 슬롯은 기존처럼 disabled 취소선 칩으로 표시 유지 (지난 시간만 숨김).
- 패키지(Day/Overnight) 모드 버튼은 기존처럼 시간 경과 시 disabled — 고정 상품이라 숨기지 않음.

## 검증 및 테스트

- `tests/slots.test.ts`: `past` 플래그 검증 2건 (종료 시각=now 경계 포함, nowMs 미지정 시 전부 false).
- `tests/booking-step.test.tsx`: 지난 칩 미렌더링 + 미래 칩 렌더링, 예약된 미래 칩은 disabled 유지, 전부 경과 시 안내 문구.
- 전체 43개 파일 476개 테스트 중 475개 통과 — `tests/uploads.test.ts`의 MinIO 403 1건은 stash 상태에서도 동일하게 재현되는 기존 환경 이슈로 본 변경과 무관.
