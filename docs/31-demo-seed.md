# 데모 데이터 시드 — 한 달치 예약

## 목적

시연/개발용으로 오늘 기준 **-14일 ~ +16일(약 한 달)** 분량의 예약 데이터를
모든 룸에 생성한다. 관리자 그리드·예약 목록·통계가 실제 운영처럼 보이도록
현실적인 분포를 따른다.

## 사용법

```bash
npm run db:seed-demo            # 기본 seed=20260922
DEMO_SEED=7 npm run db:seed-demo  # 다른 배치
```

사전 조건: 룸이 존재해야 한다(`npm run db:seed` 등). 룸이 없으면 아무것도
하지 않고 종료.

2026-09-23부터 기본 룸 시드는 댄스·연기·뮤지컬·보컬·악기 연습실을 생성한다. 기존 A룸/B룸은 ID와 예약을 유지한 채 표시 정보만 갱신한다. 기존 개발 DB의 8개 공간 표시 정보 변경 및 실제 사진 업로드 절차는 [공연 연습 공간 콘셉트 적용](32-performance-practice-spaces.md)을 참조한다.

## 구성

- `lib/demo-data.ts` — 순수 생성기. `mulberry32` seeded RNG로 결정적.
  - 룸-일별 독립 RNG 스트림(`hash(seed, roomId, kstDayStart)`) — 룸/일
    추가·스킵·재정렬이 다른 룸-일의 결과를 바꾸지 않음
  - 룸 전체 점유 목록(`busy`)에 생성분을 누적 — overnight 꼬리(익일 08:00
    종료)가 다음 날 배치에도 반영됨 (openHour≤8 지점 포함 안전)
  - 시간대 예약: 30분 정렬, 2~4시간(최소 2시간 규칙 준수), 주중보다 주말 밀도↑
  - 패키지: day(10:00–17:00) ~8%, overnight(19:00→익일 08:00) ~4%,
    고정 인터벌 정확히 일치
  - 버퍼: `bufferConflicts`로 기존+생성 예약 모두에 대해 룸의
    `bufferMinutes` 간격 확보
  - 상태: past→`confirmed`, 현재 진행→`in_use`(취소 대상 제외),
    ~6%→`cancelled`(refundRate 0/50/100 + refundAmount), ~5%의 룸-일에
    `blocked`(blockReason + 공유 blockBatchId)
  - 가격: `feeBreakdown`과 동일 로직 — 추가인원 요금·보증금 포함
  - `existing`(DB 기존 예약)과 `skipDays`(이미 시드된 룸-일) 입력을 피해서 생성
- `scripts/seed-demo.ts` — DB 연결 어댑터. 룸+기존 예약 조회 → 생성 →
  `DEMO_CUSTOMERS`(16명, 010-5500-00NN) upsert → **룸-일 단위 트랜잭션**
  삽입 — 크래시/충돌 시 그 룸-일은 전부 없는 상태로 남아 다음 실행이
  재시도할 수 있다(부분 시드가 영구 스킵되는 것을 방지).

## 멱등성

- 예약 키: `demo:{roomId}:{startIso}` → `idempotency_key` 부분 유니크
  인덱스로 중복 삽입 방지
- 룸-일 단위 스킵: `demo:` 키가 이미 있는 룸-일은 생성 자체를 건너뜀.
  룸-일 독립 RNG라 스킵이 다른 날의 출력을 바꾸지 않고, 비어 있던
  룸-일은 동일한 결과를 재생성 → 재실행 시 완전한 no-op(실DB 확인: 두
  번째 실행 generated 0)
- 주의: `cancelled` 데모 행도 스킵 판정에 포함된다(취소 행만 남은 룸-일은
  재생성되지 않음)

## 검증

- `tests/demo-data.test.ts` 13개 — 결정성, 30분 정렬, ≥2h/영업시간,
  패키지 인터벌+정액가, 버퍼 규칙(기존 예약 포함 전 쌍 검사, openHour=8
  overnight 교차일 케이스 포함), 인원/요금 일관성, 상태 믹스+환불 필드,
  키 유일성, skipDays/부분 스킵 결정성/재실행 수렴
- 실DB 실행 확인: 클린 런 382건 삽입, 재실행 generated 0/inserted 0,
  겹침 쌍 0 (exclusion constraint와 무충돌)

## 주의

- 데모 고객 전화번호는 `010-5500-00NN` 대역 — 실 데이터와 구분 가능
- 데모 예약은 `idempotency_key LIKE 'demo:%'`로 식별/정리 가능:
  `DELETE FROM slot_bookings WHERE idempotency_key LIKE 'demo:%'`
- `updatedBy='seed-demo'`로 감사 컬럼에 표시됨
