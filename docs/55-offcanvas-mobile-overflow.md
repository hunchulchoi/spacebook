# 55. 모바일 예약 드로어 24px 넘침 (이슈 #52)

`components/room-offcanvas.tsx` — 390px에서 패널이 x=24에서 시작해
414px까지 나가 오른쪽 테두리·닫기 버튼이 잘렸다.

## 원인

```tsx
<div className="fixed inset-y-0 right-0 flex max-w-full pl-6 sm:pl-10">
  <aside className="... w-screen max-w-[560px] ...">
```

컨테이너가 `pl-6`(24px) gutter를 가지고 aside가 `w-screen`을 쓰면
gutter가 박스 밖으로 튀어나간다 — aside 너비(뷰포트 전체) + 왼쪽
패딩 24px = viewport + 24px.

## 수정

- 컨테이너가 뷰포트 폭을 소유: `w-screen justify-end` (+ `pl-6` gutter).
- aside는 남은 박스를 채움: `w-full` + 기존 `max-w-[560/640/720px]` —
  데스크톱 최대 폭은 그대로 유지하면서 오른쪽 정렬.
- 컨테이너가 뷰포트 전체를 덮으므로 `pointer-events-none` +
  aside `pointer-events-auto` — 빈 영역 클릭이 backdrop의 닫기로
  통한다 (codex 리뷰: 이거 없으면 배경 클릭 닫기 회귀).
- `translateX(100%)` 슬라이드는 aside 자기 너비 기준이라 폭 변경과
  무관하게 패널만큼 밀려 완전히 숨는다(agy 지적 검토 → 무결).

결과: 390px에서 패널이 x=24~390 안에 들어오고(366px), 데스크톱의
gutter·최대폭 동작은 그대로다.

## 테스트 — `tests/room-offcanvas.test.tsx`

- aside가 `w-screen`이 아니라 `w-full`인지, 컨테이너가 `w-screen` +
  `justify-end`인지 회귀 단언.

전체 635 통과 · lint/tsc 클린.
