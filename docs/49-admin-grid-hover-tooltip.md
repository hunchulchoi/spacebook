# 49. 어드민 타임그리드 — 셀 hover 툴팁

## 배경

> "time grid에 hover했을때 내용 보여줘"

실시간 타임그리드(`/admin/grid`)의 셀은 30분 단위 · 높이 40px이라
예약 셀에 "N명" 정도만 표시된다. 예약자·시간대·금액을 보려면 셀을 클릭해
상세 드로어를 열어야 했다. hover(또는 키보드 포커)만으로 내용을 미리
볼 수 있게 툴팁을 추가했다.

## 변경

`components/admin-day-grid.tsx`

- `tip` state 추가: `{ roomId, startMs, x, top, bottom }` — hover/포커 중인
  셀의 식별자와 앵커 좌표. cell 객체가 아닌 식별자를 저장해 렌더 시
  `rows`에서 최신 셀을 재조회한다(폴링 갱신 후 stale 표시 방지).
- `anchorTip()`: `getBoundingClientRect()`로 셀 위치를 잡고 툴팁을
  **fixed 포지셔닝**으로 렌더. 그리드가 `overflow-x-auto` 컨테이너라
  셀 안에 absolute로 넣는 CSS 툴팁은 첫/마지막 행에서 잘리기 때문.
- 셀 버튼 핸들러:
  - `onPointerEnter` — 드래그 중이 아니면 툴팁 앵커. 드래그 중이면
    기존처럼 `hoverMs`(고스트 프리뷰)만 갱신하고 툴팁은 건너뜀.
  - `onPointerLeave` / `onBlur` / `onClick` — 툴팁 해제.
  - `onFocus` — 키보드 탐색(그리드 roving focus)에서도 동일하게 표시.
- window `scroll`(capture — 중첩 스크롤 컨테이너 포함)·`resize` 시
  툴팁 해제(좌표 어긋남 방지). `pointercancel`·`Escape`·컴포넌트
  이탈 시에도 해제.
- 드래그 시작(6px threshold 통과) 시 `setTip(null)` — 드래그 프리뷰와
  툴팁이 겹치지 않게 함. 렌더 조건은
  `tip && !drag && !overlayOpen` (드로어/모달과 동시 표시 금지).

### 툴팁 내용

| 셀 상태 | 표시 |
|---|---|
| confirmed / in_use | 룸명·상태 / 예약 시간대 / 예약자·인원·금액 |
| blocked | 룸명·차단됨 / 시간대 / 차단 사유(없으면 "운영 차단") |
| buffer | 룸명·청소 버퍼 / 시간대 / "직전 예약 청소 시간" |
| available / closed | 룸명·상태 / 셀 시간대 |

- 위치: 셀 위쪽(`top > 110px`일 때), 뷰포트 상단에 가까우면 아래쪽으로
  플립. 좌우는 ±128px(툴팁 반폭+여백)로 클램프해 가장자리 잘림 방지.
- `pointer-events-none` — 툴팁이 드래그/클릭을 가로채지 않음.
- `role="tooltip"`, 테마 토큰(`bg-surface`, `border-border`,
  `shadow-modal` 등)만 사용.

## 테스트

`tests/admin-grid-interaction.test.tsx`에 7건 추가:

1. 예약 셀 hover → 툴팁에 룸명·시간대·예약자·인원·금액, leave 시 해제
2. 빈 셀 hover → 룸명·셀 시간대·"예약 가능"
3. 드래그 진행 중 pointerEnter → 툴팁 미표시
4. 열린 툴팁 해제 경로 — 드래그 시작·scroll·Escape·pointercancel
5. 상세 드로어가 열리면 툴팁 미표시
6. 데이터 갱신(rerender) 후 툴팁이 최신 셀을 재조회 — stale 없음
7. buffer(청소 버퍼)·blocked(차단 사유) 셀 툴팁 내용

## 3-에이전트 리뷰 반영 (codex / cursor-agent / agy)

- **stale 데이터(높음)**: 툴팁이 cell 객체를 보관해 폴링 갱신 후에도
  옛 정보 표시 → `roomId+startMs`만 저장하고 렌더 시 `rows`에서
  live 조회. 셀이 사라지면 툴팁도 숨김.
- **드로어 겹침(높음)**: 툴팁 z-50 > 드로어 z-40 → 오버레이
  (selected/createAt/confirmMove/cancelTarget/extendTarget/emgRoom)
  열림 시 툴팁 억제 + 알림 클릭 핸들러에서 해제.
- **스크롤/resize 어긋남**: 그리드 가로 스크롤만 해제하던 것을 window
  scroll(capture, 중첩 스크롤 포함)·resize 리스너로 확장.
- **고착 경로**: `pointercancel`·`Escape`·컴포넌트 `onPointerLeave`에도
  `setTip(null)` 추가.
- **가장자리 클리핑**: 좌우 클램프 100px → 툴팁 반폭+여백 128px,
  `window.innerWidth` 폴백 포함.
- **a11y**: 툴팁 `id="grid-cell-tip"`와 셀 `aria-describedby` 연결.
