# M3 — Admin realtime day grid (이슈 #12)

## 구현

- `lib/grid.ts`: 순수 로직 — `buildDayGrid(rooms×시간 셀)`, `cellStatus` (overlap → status, 우선순위 in_use > confirmed > blocked), cancelled 제외.
- `app/(admin)/admin/grid/page.tsx`: `?branch=&day=` 쿼리. 지점 칩(2개 이상일 때만), KST 자정 기준 일자 오프셋, 룸 목록 + 당일 겹치는 활성 예약 조회(고객명 leftJoin). 지점 없으면 빈 상태.
- `components/admin-day-grid.tsx`: `role=grid` 테이블 — 행=룸, 열=시간(1h). 셀 상태별 Warm Ops 토큰 색 (available/booked/in_use/blocked). 셀 버튼 aria-label `룸 HH:MM 상태`.
  - 빈 셀 클릭 → 생성 모달 / 예약 셀 클릭 → 우측 상세 드로어(role=dialog).
  - 15초 `router.refresh()` 폴링 — 풀 리로드 없이 라이브 갱신.
  - 범례 + 전날/다음날 네비.
- `components/admin-create-modal.tsx`: 생성 모달 — 예약/차단 토글, 종료시간 select(30분 단위, 마감까지), 예약 시 이름/전화/인원. 성공 → refresh + 닫기, 충돌 → 인라인 에러.
- `app/(admin)/admin/grid/actions.ts`: `createBlock`(blocked 슬롯) + `adminCreateBooking`(createBooking 재사용, 결제 없음). `lib/admin-slot.ts` blockSlot — 23P01 → conflict.

## 설계 결정

- 폴링(15s) 선택 — SSE 대비 단순, RSC refresh로 서버 데이터 재사용.
- 셀 클릭은 <button> — 키보드 접근 + aria-label로 상태 전달.
- 차단 슬롯은 customer 없이 status=blocked — exclusion constraint가 겹침 차단.

## 검증

- `npm test` → 91/91 (grid 로직 8 + 그리드 SSR 5 추가)
- dev 서버 `/admin/grid` 200, 셀 aria-label 확인
- `tsc --noEmit`, `eslint` clean
