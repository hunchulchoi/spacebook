# 53. 예약 오프캔버스 — 타임그리드 툴팁 + 날짜 sticky

`components/booking-step.tsx`의 고객 시간 선택 표에 어드민 그리드
(docs/49)와 같은 패턴의 hover/focus 툴팁과 sticky 날짜 헤더를 적용.

## 셀 툴팁

- 표시 내용: `오늘/내일/요일 · M/D · HH:mm–HH:mm` + 상태 한 줄.
  - 예약 가능 / 선택됨 / 예약됨(— 다른 시간을 선택해 주세요) /
    지난 시간(— 선택할 수 없습니다)
  - 고객용이므로 예약자 정보는 표시하지 않는다 (어드민 툴팁과 차이).
- 트리거는 `<td>` — `disabled` 칩은 브라우저가 포인터 이벤트를
  신뢰성 있게 발생시키지 않아 버튼 대신 td에 hover 핸들러를 둔다.
  키보드는 버튼 `onFocus`/`onBlur` + `aria-describedby="book-cell-tip"`.
- `position: fixed` + `getBoundingClientRect` — 스크롤 래퍼 안에서
  잘리지 않게. 셀 위가 기본, 뷰포트 상단 140px 이내면 아래로 플립,
  좌우는 툴팁 반폭(122px)으로 클램프.
- 셀 식별자(`day`,`row`)만 저장하고 슬롯은 `daySlots`에서 렌더 시
  조회 — 예약 현황 새로고침이 데이터를 바꿔도 툴팁이 stale하지 않다.
- 해제 경로: pointerleave(td·래퍼), blur, pointerdown(드래그 시작),
  pointercancel, Escape(`onCellKeyDown`), 래퍼 onScroll,
  window scroll(capture)·resize. 드래그 진행 중에는 `dragRef`로 억제.
- `pointer-events-none`이라 드래그/클릭 선택을 가로채지 않는다.

## 날짜 헤더 sticky

- 그리드 래퍼를 `overflow-x-auto`에서 `overflow-auto max-h-[65vh]`로
  — 세로 스크롤 영역을 갖게 해 `thead`가 붙을 수 있게.
- `thead`의 날짜 `th` → `sticky top-0 z-20 bg-surface`.
- "시간" 코너 `th` → `sticky left-0 top-0 z-30` (좌·상단 동시 고정).
- 본문 시간 라벨 `th`는 기존 `sticky left-0 z-10` 유지.

주의: `overflow-x-auto`만 있으면 `overflow-y`가 auto로 계산되어
세로 sticky가 래퍼 안에서 먹지 않는다 — max-height로 세로 스크롤을
명시적으로 줘야 한다.

## 테스트 — `tests/booking-grid-tooltip.test.tsx`

- 자유 칩 hover → 날짜·시간·예약 가능
- 예약됨(disabled) 칩 hover → 예약됨
- 지난 슬롯 hover → 지난 시간
- 키보드 포커스 → 툴팁 + `aria-describedby` 연결
- pointerleave·Escape·scroll·pointerdown에서 해제
- thead th `sticky top-0`, 코너 `left-0`, 래퍼 `overflow-auto max-h-*`

전체 626 통과 · lint/tsc 클린.
