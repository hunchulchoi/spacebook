# M5 — 어드민 예약 테이블 + CSV export (이슈 #16)

## 구현

- `lib/admin-bookings.ts`:
  - `parseBookingFilters` — branch(uuid)/status(enum)/from·to(YYYY-MM-DD) 정규화.
    잘못된 값은 드롭, from>to 역전 시 스왑.
  - `fetchBookingRows` — rooms/branches inner join + customers left join.
    날짜 필터는 overlap 의미론: `endAt > from(KST 00:00)` AND `startAt < to+1일`.
    자정을 넘는 예약이 양쪽 날짜에 모두 잡힘. 정렬 `startAt desc, id desc`
    (결정적 — 페이지와 export 쿼리가 항상 같은 순서).
  - `csvCell` — RFC 4180 이스케이프 + 수식 인젝션 가드
    (`= + - @`가 첫 non-blank 문자면 `'` 접두, 선행 공백/탭/제어문자 포함).
  - `bookingsToCsv` — 헤더 `id,room,start,end,guest,status,amount`.
    room은 `[지점명] 룸명` 병기(동명 룸 구분), status는 UI와 같은 한글 라벨,
    시각은 KST `YYYY-MM-DD HH:mm`.
- `app/(admin)/admin/bookings/page.tsx`:
  - 지점 칩(전체 지점 포함), 상태 칩(전체+4종), 날짜 범위 GET 폼 —
    모두 URL 쿼리 기반이라 공유/새로고침에 안전. 필터 변경 시 page 리셋.
  - 오프셋 페이지네이션 (100건/페이지, +1건 프robe로 다음 페이지 유무 판단,
    count 쿼리 불필요).
- `app/(admin)/admin/bookings/export/route.ts`:
  - 같은 `parseBookingFilters`+`fetchBookingRows`를 돌려 CSV 스트림 —
    필터가 같으면 목록과 항상 일치(AC). 페이지네이션 없이 전체 필터 결과
    (안전 상한 50,000건).
  - UTF-8 BOM(Excel 한글 깨짐 방지), `Content-Disposition: attachment`,
    `Cache-Control: no-store`. 파일은 MinIO에 저장하지 않고 스트림 전송.
- `components/admin-bookings-table.tsx`: Warm Ops 뱃지 상태표,
  `caption`+`role=group` a11y, 네이티브 dialog 없음.

## 한계

- 대량 데이터(5만건+) export 시 메모리에 전체 CSV 조립 — MVP 범위 내 허용.
- 페이지네이션은 이전/다음만 (번호 점프 없음).

## 검증

- `npm test` → 169/169 (신규 27: 필터 파싱/CSV 이스케이프/인젝션 가드/
  테이블 렌더/DB 쿼리/페이지네이션/route-level CSV==목록 일치)
- 3-에이전트 리뷰 반영: 결정적 정렬+id tiebreak, 페이지네이션,
  overlap 날짜 필터, 선행공백 인젝션 가드, route 테스트, a11y caption
- dev `/admin/bookings` 200, `/admin/bookings/export` BOM+첨부 헤더 확인,
  tsc/lint clean
