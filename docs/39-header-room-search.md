# 헤더 연습실 검색 — 종류/인원/날짜 필터

## 배경

고객이 지점을 모르는 상태에서도 조건(종류, 인원, 날짜)으로 연습실을 찾을 수 있도록 헤더에 통합 검색을 추가. 결과 클릭 시 해당 지점 페이지(`/branch/<slug>?room=<id>`)로 이동해 바로 예약 플로우로 이어진다.

## 변경 사항

### 스키마 — `rooms.type` (`drizzle/0016_common_viper.sql`)

- `text NOT NULL DEFAULT 'etc'` 컬럼 추가. 값은 `PracticeRoom.discipline`에서 옴: `dance | acting | musical | vocal | instrument | etc`.
- `practiceRoomValues`/`planPracticeRoomUpdates`에 `type` 전파 → 시드·동기화 스크립트가 함께 저장. 개발 DB는 `db:migrate` + `db:sync-practice-rooms --apply`로 8개 데모 룸에 반영 완료.

### `lib/room-search.ts` (신규)

- `ROOM_TYPES` + `roomTypeLabel` — 종류 필터 라벨 (댄스/연기/뮤지컬/보컬/악기/기타).
- `parseKstDayStartMs` — `YYYY-MM-DD`를 KST 자정으로 엄격 파싱 (불가능한 날짜 null).
- `roomDayWindowMs` — 지점 영업시간 윈도우. `closeHour <= openHour`면 익일 마감으로 처리.
- `hasFreeRunMs` — 당일 윈도우에 연속 **2시간 이상**(최소 예약 단위) 빈 구간이 있는지 판정. 실제 예약은 양방향 청소 버퍼를 먹이고, `blocked`는 버퍼 없음(예약 스텝과 동일 규칙), `cancelled`는 무시.
- `roomMatchesFilters` — 이름 부분검색 + 타입 일치 + 수용인원 이상.

### `GET /api/rooms/search` (신규)

- 파라미터: `q`(이름 부분), `type`, `party`(최소 수용), `date`(KST `YYYY-MM-DD`, malformed → 400).
- 룸×지점 조인 후 필터. `date`가 있으면 매칭 룸들의 윈도우 합집합 범위로 예약을 한 번에 조회해 룸별 `available` 계산.
- `branchSlug`는 전체 지점 목록에 `assignBranchSlugs`를 적용해 산출 — 필터 결과 부분집합과 무관하게 `/branch/[slug]` 라우트와 동일한 slug.
- `no-store`.

### `components/header-search.tsx` + 네비 연결

- 헤더 우측에 검색 토글(돋보기/X). 패널은 `role="search"` — 데스크톱은 헤더 아래 드롭다운, 모바일은 상단 풀너비.
- 필터: 검색어 `input[type=search]`, 종류/인원 `select`, 날짜 `input[type=date]`(기본값 오늘 KST). 변경마다 250ms 디바운스로 검색.
- 결과 행: 썸네일 + 이름 + `지점 · 종류 · 최대N명 · N㎡ · 가격` + 날짜 선택 시 `예약 가능/마감` 배지. 클릭 시 `/branch/<slug>?room=<id>` 이동 + 패널 닫힘.
- Esc/바깥 클릭 닫기, 오픈 시 검색어 자동 포커스.
- `SiteNav`에 `search` prop 추가 — 고객 레이아웃만 켬(관리자 헤더에는 미표시).

## 검증 및 테스트

- `tests/room-search.test.ts`: 라벨/날짜 파싱/윈도우/`hasFreeRunMs`(버퍼·block·cancelled 규칙 포함)/필터 매칭 — 14건.
- `tests/room-search-route.test.ts`: 실DB fixture로 slug·가용성·type/party/q 필터·잘못된 날짜 400 — 4건.
- `tests/header-search.test.tsx`: 토글/필터 렌더/결과 링크/파라미터 전송/마감 배지/빈 결과/Esc 닫기 — 7건.
- `tests/shell.test.tsx`: `search` prop on/off 시 토글 표시 여부.
- 전체 **47개 파일 511개 테스트 통과**, `tsc --noEmit`·eslint 클린.
