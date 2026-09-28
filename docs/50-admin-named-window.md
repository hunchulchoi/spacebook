# 50. 어드민 링크 — named 창으로 열기

## 배경

> "admin누르면 named 새창으로 열리게 해줘"

고객 헤더의 "어드민" 내비 항목(문서 45)은 같은 탭에서 `/admin`으로
이동했다. 어드민 화면을 고객 예약 흐름과 분리된 별도 창에서 운영하려는
요청. 매번 새 탭이 아니라 **이름이 지정된 창 하나**를 재사용하는 방식.

## 변경

- `lib/nav.ts` `NavItem`에 `target?: string` 추가. 어드민 항목에
  `target: "spacebook-admin"` 지정.
- `components/site-nav.tsx`: 데스크톱 헤더 내비와 모바일 하단 탭바
  모두 `target={item.target}`을 `<Link>`에 전달.
- 새 창 동작은 `aria-label="어드민 — 새 창으로 열기"`로 스크린리더에
  안내. `target`이 없는 항목은 기존 aria 동작 그대로.

`target="spacebook-admin"`은 브라우저 named-window 동작: 첫 클릭은
새 창(탭), 이후 클릭은 그 창을 재사용해 탭이 계속 늘어나지 않는다.

## 테스트

`tests/shell.test.tsx`에 1건 추가:

- 어드민 링크에 `target="spacebook-admin"` (데스크톱+모바일 2곳),
  다른 내비 링크에는 target 없음, "새 창" 안내 존재.
