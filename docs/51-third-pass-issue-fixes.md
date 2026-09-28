# 51. 3차점검 이슈 보완 — #46~#50

배포된 spacebook.devfor.link의 3차점검 이슈(Plane #46~#50)를 일괄 보완.
모두 모바일(~390px) 노출 문제 + 룸 카드 배지 의미 오류.

## #47 [P1] 모바일 타임그리드 헤더 겹침

`components/admin-day-grid.tsx` 헤더가 한 줄 `flex justify-between`이라
390px에서 "실시간 타임/그리드"가 중간에 끊기고 알림 안내·날짜 이동이
겹쳤다.

- 헤더 `flex flex-wrap ... gap-x-3 gap-y-2` — 좁으면 두 줄로.
- 제목·알림 안내 `break-keep` — 단어 중간 줄바꿈 방지.
- 컨트롤 묶음도 `flex-wrap`.

## #46 [P1] 예약 드로어 패키지 라벨 깨짐 + 사유 가려짐

`components/booking-step.tsx`

- 예약 방식 버튼(시간제/Day/Overnight 패키지)에 `break-keep` —
  "Overnight 패/키지" 중간 끊김 방지.
- 루트 `pb-28`(112px) → `pb-36`(144px). 하단 고정 요약 바가
  `bottom: 48px + safe-area`에 높이 ~80px이라 112px 패딩으론 마지막
  ~16px이 스크롤해도 드러나지 않았다. 비활성 사유가 그 영역에 걸침.

## #48 [P2] 모바일 지도 헤더 버튼 세로 깨짐

`components/kakao-branch-map.tsx`

- 헤더 타이틀 블록 `min-w-0`, 버튼 묶음 `shrink-0` — 제목이 줄바꿈되고
  버튼이 눌리지 않게.
- "전체지점"/"지도 접기" 버튼에 `whitespace-nowrap` — 한 글자씩
  세로로 쌓이던 것 방지.

## #49 [P2] 레거시 대사 표 지점명 한 글자씩 줄바꿈

`app/(admin)/admin/migration/page.tsx` 지점별 대사 표의 지점 `<td>`에만
`whitespace-nowrap`이 없었다(th·숫자 셀은 있음). nowrap 추가 —
`overflow-x-auto` 래퍼 안이라 표가 넓어지면 가로 스크롤로 처리.

## #50 [P2] 저녁 슬롯 남아 있는데 룸 카드 "예약 완료"

원인: `availabilityOf`가 "지금 예약이 겹치면 booked"라서,
예: 14:00–20:00 예약 중일 때 20:00–22:00이 비어 있어도 "예약 완료".

변경 — 배지는 "지금 예약 가능한가"를 의미하도록:

- `lib/room-search.ts` `remainingFreeRunMs()` 추가 — 오늘 룸 영업
  윈도우에서 `now` 이후 ≥2h 연속 공실 여부(청소 버퍼 반영, 기존
  `hasFreeRunMs` 규칙 그대로).
- `lib/availability.ts` `availabilityOf(statuses, remainingFree)` —
  blocked > in_use 는 기존과 동일(지금 점유 상태 우선), 그 외에는
  잔여 공실 유무로 available/booked 판정.
- `branch/[slug]/page.tsx` — 예약 쿼리를 "now 겹침"에서 오늘 윈도우
  (+48h, 오버나이트 꼬리 포함)로 확장하고 룸별 잔여 공실 계산.

| 상황 | 배지 |
|---|---|
| blocked 겹침 | 이용 불가 |
| in_use 겹침 | 이용 중 |
| 오늘 ≥2h 공실 있음 | 예약 가능 |
| 오늘 남은 공실 없음 | 예약 완료 |

## 테스트

- `admin-grid.test.tsx` — 헤더 `flex-wrap` + h1 `break-keep` 회귀
- `booking-step.test.tsx` — 모드 버튼 `break-keep`, `pb-36+`
- `kakao-branch-map.test.tsx` — 두 버튼 `whitespace-nowrap`
- `migration-report.test.ts` — 지점 `<td>` nowrap (DB 렌더)
- `room-card.test.tsx` — `availabilityOf` 새 우선순위 + `remainingFreeRunMs` 4케이스

전체 606 통과 · lint/tsc 클린.
