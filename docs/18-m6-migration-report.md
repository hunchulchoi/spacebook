# M6 — 레거시 데이터 대사 리포트 PoC (이슈 #17)

## 구현

- `fixtures/legacy-ledger.csv`: 100행 레거시 원장 샘플.
  컬럼 `legacy_id,branch,room,guest,start,end,amount` — 모든
  대사 키 유니크, 3개 지점·복수 룸·날짜/시간/금액 분산.
- `lib/migration-report.ts`:
  - `parseLedgerCsv` — 자체 RFC 4180 토크나이저(따옴표 필드, `""`
    이스케이프, CRLF). 미종료 따옴표 감지, 필드 수 != 헤더 수 거부,
    KST 시각을 분 단위까지 검증(존재하지 않는 벽시계 시각 거부),
    `"30,000"` 같은 천 단위 콤마 금액 허용. 빈 파일/헤더-only는
    에러로 보고하고 조용한 빈 대사를 만들지 않음. 행 단위 에러를
    모아 계속 파싱.
  - `ledgerKey` — (지점·룸·시작·종료·금액)이 이행된 예약의 동일성
    키. `reconcile`은 멀티셋 대사: 중복 키는 잔여 수량만큼 누락으로
    보고.
  - 결과: legacy/new 건수·금액·차이, matched, matchRate,
    `clean`(누락 0 AND 초과 0 — 일치율 100%여도 extra가 있으면
    false), 지점별 집계. 지점 `status`는 건수/금액 합계가 아니라
    실제 missing/extra 행 존재 여부로 판정 — 상쇄 불일치가
    "일치"로 오표시되지 않음.
- `app/(admin)/admin/migration/page.tsx`:
  - fixture를 서버에서 읽어 `confirmed`/`in_use` 예약과 대사
    (cancelled/blocked는 원장 대상 아님).
  - 요약 카드(건수·일치·일치율·금액 합계·차이 — 차이 0 아니면
    conflict 경고색), 지점별 대사 테이블, 누락/초과 목록 각
    최대 50건 + `… 외 N건` 잔여 표기. 자정을 넘는 예약은 종료
    날짜까지 표기해 시간 역전 표기 방지.
  - 파일 로드 실패는 파싱 에러와 구분해 전용 배너로 표시하고
    대사를 실행하지 않음. Warm Ops 토큰만, 네이티브 dialog 없음.
- `scripts/import-legacy-sample.ts` (`npm run db:import-legacy`):
  fixture를 신규 DB에 적재하며 의도적 결함 주입(10건 skip +
  10건 금액 변경) — 리포트의 mismatch 경로를 실제로 재현.
  실행 결과 예: `inserted=90 existing=0 defects: skipped=10 altered=10`.

## 한계

- PoC는 신규 DB 조회를 `BOOKINGS_EXPORT_LIMIT`(50,000건) 안에서
  메모리 대사 — 프로덕션 이행 시 MinIO 수신 + 스트리밍 파서로 교체.
- fixture 날짜는 고정이고 시드 데이터는 실행일 기준 — 자동 일치를
  목적으로 하지 않고 `db:import-legacy`로 대사 대상을 적재함.
- 실제 마이그레이션 실행/고객 데이터 정합성 정리는 범위 밖.

## 검증

- `npm test` → 189/189 (M6 신규 20: 파싱 엣지·멀티셋·상쇄 불일치·
  clean 플래그·실제 fixture 로드+self-reconcile·DB 페이지 렌더)
- 3-에이전트 리뷰 반영: 100행 fixture, 지점별 키 단위 대사,
  미종료 따옴표/필드 수/분 검증/콤마 금액, 파일 로드 실패 구분,
  잘림 건수 표기, 오버나이트 표기, 금액 차이 경고색
- dev `/admin/migration` 200 — 일치 80건/80%, 누락 20·초과 15 표시,
  tsc/lint clean
