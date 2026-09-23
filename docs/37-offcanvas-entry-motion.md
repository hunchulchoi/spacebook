# 룸 상세 오프캔버스 진입 애니메이션

룸 상세 패널이 열릴 때 오른쪽 바깥에서 제자리로 380ms 동안 부드럽게 이동하며, 불투명도도 90%에서 100%로 전환한다. 배경 스크림은 260ms 동안 투명에서 현재 테마의 스크림 색으로 페이드 인한다. 시스템에서 동작 줄이기를 설정한 경우 두 애니메이션을 끈다. 닫기 동작은 즉시 닫히며 이 변경은 진입 애니메이션에만 적용한다.

## 구현

- `components/room-offcanvas.tsx`: 패널과 스크림에 진입 애니메이션 클래스를 연결한다.
- `app/globals.css`: 애니메이션 키프레임과 `prefers-reduced-motion` 처리를 정의한다.
- `tests/room-offcanvas.test.tsx`: 진입 방향, 스크림 페이드, 감소된 움직임 설정의 우선순위, 닫힐 때 지연 포커스 취소, 키보드 포커스 순환을 검증한다.

## 검증

- `npm test -- --run tests/room-offcanvas.test.tsx`
- 전체 Vitest 및 Next.js production build
