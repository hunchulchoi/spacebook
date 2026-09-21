# M2 — 연속 시간칩 드래그 + 최소 2시간 가이드 (이슈 #23)

## 구현

- `lib/slots.ts`:
  - `MIN_BOOKING_SLOTS = 4` — 30분 × 4 = 최소 2시간.
  - `dragPick(anchor, hover, slots)` — pointerdown 앵커부터 hover
    칩까지 연속 범위. taken 칩은 넘을 수 없다: 드래그 방향 쪽 첫
    taken 칩 직전에서 클램프. 앵커가 taken/범위 밖이면 `[]`.
  - `expandToMin(picked, slots)` — 2시간 미만 선택을 결정적으로
    확장: 끝 경계를 먼저 다음 유효 경계까지 늘리고, 부족하면 시작을
    뒤로 당긴다. 양쪽 모두 불가하면 `{ok:false}` — 호출부가 원래
    선택을 유지하고 실패 사유를 인라인으로 안내한다. 입력이 비연속
    범위이거나 taken 칩을 포함하면 `{ok:false}`로 거절한다.
- `lib/checkout.ts` — 서버도 시간제 예약에 최소 2시간을 강제한다
  (`최소 2시간부터 예약할 수 있습니다`). 패키지는 고정 구간 검증
  (`matchesPackageInterval`)이 별도로 있으므로 면제.
- `components/booking-step.tsx`:
  - 칩 행에 `onPointerDown`(앵커 + 제스처 전 선택 기록) +
    window `pointermove`(`document.elementFromPoint`로 hover 칩
    조회 → `dragPick`) / `pointerup`(커밋) / `pointercancel`
    (터치 스크롤 탈취 — 미리보기를 버리고 제스처 전 선택 복원)
    리스너. window 추적으로 포인터가 칩 행 밖으로 벗어나도
    드래그가 유지된다. 드래그 종료 후 해제 칩에서 발생하는
    click은 인덱스+시간 윈도우로 억제해 tap 의미론과 충돌하지
    않는다.
  - 탭·드래그·터치 모두 `commitPick`을 거쳐 동일한 연속 범위 +
    최소 2시간 규칙을 적용한다. `elementFromPoint`가 클리핑된
    칩(가로 스크롤 밖)은 null을 반환하므로 자연스럽게 무시된다.
  - 키보드: 칩은 button이므로 Enter/Space로 기존 tap 의미론이
    그대로 동작하고, ArrowLeft/Right로 포커스를 다음/이전 사용
    가능 칩으로 이동한다(taken 칩은 건너뜀).
  - 인라인 가이드 `role="status"`: 자동 조정 시 결과 범위 전체를
    표시("최소 2시간 이용 — HH:MM–HH:MM로 자동 조정했습니다" —
    후방 확장 시 시작이 당겨지므로 끝 시각만 표시하면 오해를
    부른다), 확장 불가 시 경고 문구 + 다음 버튼 비활성(`tooShort`).
  - 모드/날짜 전환 시 선택·가이드·tooShort 초기화.
  - 네이티브 alert/confirm/prompt 미사용, 전체 페이지 리로드 없음
    (기존 `replaceState` URL 동기화 유지).

## 한계

- 터치에서 수평 드래그는 칩 행의 네이티브 가로 스크롤과 충돌할 수
  있다. 스크롤이 제스처를 탈취하면 `pointercancel`이 발생하고
  미리보기를 버리고 제스처 전 선택으로 복원한다(우발적 2시간
  예약 방지). tap-tap을 터치 등가 수단으로 유지한다(동일 결과).
- 최소 2시간은 시간제에만 적용 — 패키지는 고정 구간.
- 드래그 중 커밋 전 중간 선택은 로컬 state만 갱신; 확정 시점에만
  최소시간 규칙과 안내가 적용된다.

## 검증

- `tests/slots.test.ts` +10건: dragPick 정방향/역방향/동일 칩/
  taken 클램프/앵커 taken·범위 밖, expandToMin 무수정/전방 확장/
  후방 fallback/불가/빈 선택.
- `tests/checkout.test.ts` — 시간제 2시간 미만 거부 + 패키지 면제.
- 전체 스위트 284 tests, lint, tsc 클린.
- 브라우저: 마우스 드래그로 연속 범위 선택, 1시간 드래그 →
  2시간 자동 확장 + 가이드 문구, 예약 칩 클램프 + 후방 확장,
  탭 클릭도 동일하게 확장. 요약 바·가격 즉시 동기화.
- 스크린샷: `docs/assets/m2-chip-drag-expand.png`.
