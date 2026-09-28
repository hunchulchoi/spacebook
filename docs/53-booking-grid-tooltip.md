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
- `createPortal(document.body)` + `position: fixed` —
  오프캔버스의 슬라이드 애니메이션이 `fill: both`라 transform이 남아
  `fixed`의 containing block이 패널로 바뀌는 함정을 회피한다.
  셀 위가 기본, 뷰포트 상단 140px 이내면 아래로 플립, 좌우는 툴팁
  반폭+마진(124px)으로 클램프.
- Escape는 툴팁이 열려 있을 때 window capture 리스너가 삼킨다 —
  오프캔버스의 Escape 닫기까지 도달하지 않게(codex 리뷰).
- taken/past 셀은 `td`에 `aria-label`로 상태를 노출한다 — 셀마다
  `tabIndex`를 주면 오프캔버스 포커스 트랩이 막힌 슬롯 수백 개를
  순회하게 돼서 키보드 순회 폭발이 생긴다(agent 리뷰).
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

### 알려진 한계

- 그리드가 자체 세로 스크롤(`max-h-[65vh]`)을 가지므로 오프캔버스 본문
  스크롤과 중첩된다 — 날짜 sticky가 작동하려면 필수 구조. 모바일 터치
  스크롤 타깃이 그리드/드로어 사이에서 갈리는 trade-off.
- 툴팁의 내용은 식별자 기반 live 조회라 새로고침 갱신은 반영되지만,
  좌표는 스크롤 시 해제 방식이라 스크롤 중 따라다니지 않는다.

## 테스트 — `tests/booking-grid-tooltip.test.tsx`

- 자유 칩 hover → 날짜·시간·예약 가능
- 예약됨(disabled) 칩 hover → 예약됨
- 지난 슬롯 hover → 지난 시간
- 키보드 포커스 → 툴팁 + `aria-describedby` 연결
- pointerleave·Escape·scroll·pointerdown에서 해제
- thead th `sticky top-0`, 코너 `left-0`, 래퍼 `overflow-auto max-h-*`
- 드래그 중 억제·선택됨 표시·Escape 전파 차단·taken 셀 aria-label

## 3-에이전트 리뷰 반영 (codex / cursor-agent / agy)

- 🔴 오프캔버스 잔존 transform이 fixed 툴팁 기준점을 바꿈 → body 포털
- 🔴 툴팁 Escape가 드로어 닫기로 전파 → window capture에서 삼킴
- 🟡 past/taken 셀 `tabIndex` → 포커스 트랩 폭발 → aria-label만
- 🟡 `hideCellTip` 드래그 가드·클램프 마진 정리
- 미채택: past 셀 hit area(빈 span이 h-7이라 실제로 존재),
  조건부 aria-describedby(툴팁 소멸 시 제거가 맞는 패턴),
  window 리스너 과잉(오프캔버스 닫힘 시 컴포넌트 언마운트)

전체 630 통과 · lint/tsc 클린.
