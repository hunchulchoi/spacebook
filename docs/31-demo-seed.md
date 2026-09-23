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

## 구성

- `lib/demo-data.ts` — 순수 생성기. `mulberry32` seeded RNG로 결정적.
  - 룸별 독립 RNG 스트림(`seed + index·φ`) — 룸 추가/스킵이 다른 룸 결과를
    바꾸지 않음
  - 시간대 예약: 30분 정렬, 2~4시간(최소 2시간 규칙 준수), 주중보다 주말 밀도↑
  - 패키지: day(10:00–17:00) ~8%, overnight(19:00→익일 08:00) ~4%,
    고정 인터벌 정확히 일치
  - 버퍼: `bufferConflicts`로 기존+생성 예약 모두에 대해 룸의
    `bufferMinutes` 간격 확보
  - 상태: past→`confirmed`, 현재 진행→`in_use`, ~6%→`cancelled`
    (refundRate 0/50/100 + refundAmount), ~5%의 룸-일에 `blocked`
    (blockReason + 공유 blockBatchId)
  - 가격: `feeBreakdown`과 동일 로직 — 추가인원 요금·보증금 포함
  - `existing`(DB 기존 예약)과 `skipDays`(이미 시드된 룸-일) 입력을 피해서 생성
- `scripts/seed-demo.ts` — DB 연결 어댑터. 룸+기존 예약 조회 → 생성 →
  `DEMO_CUSTOMERS`(16명, 010-5500-00NN) upsert → 청크 삽입.

## 멱등성

- 예약 키: `demo:{roomId}:{startIso}` → `idempotency_key` 부분 유니크
  인덱스로 중복 삽입 방지
- 룸-일 단위 스킵: `demo:` 키가 이미 있는 룸-일은 생성 자체를 건너뜀 →
  재실행 시 사실상 no-op(비어 있던 룸-일만 보충)
- 주의: `cancelled` 데모 행도 스킵 판정에 포함된다(취소 행만 남은 룸-일은
  재생성되지 않음)

## 검증

- `tests/demo-data.test.ts` 10개 — 결정성, 30분 정렬, ≥2h/영업시간,
  패키지 인터벌+정액가, 버퍼 규칙(기존 예약 포함 전 쌍 검사),
  인원/요금 일관성, 상태 믹스+환불 필드, 키 유일성, skipDays 동작
- 실DB 실행 확인: 416건 삽입(한 번의 클린 런 기준), 재실행 시 0건,
  겹침 쌍 0 (exclusion constraint와 무충돌)

## 주의

- 데모 고객 전화번호는 `010-5500-00NN` 대역 — 실 데이터와 구분 가능
- 데모 예약은 `idempotency_key LIKE 'demo:%'`로 식별/정리 가능:
  `DELETE FROM slot_bookings WHERE idempotency_key LIKE 'demo:%'`
- `updatedBy='seed-demo'`로 감사 컬럼에 표시됨
