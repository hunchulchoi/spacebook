# M2 — 예약 스텝: 시간 칩 + 인원 (SPACEBOOK-10)

## 산출물

| 항목 | 내용 |
|---|---|
| 로직 | `lib/slots.ts` — 30m 칩 생성(`buildSlots`), half-open overlap(`rangesOverlap`), 연속 선택 병합(`selectionFromChips`), 패키지 정의(`PACKAGES`), 가격(`priceForSelection`, 30분 단위 과금) |
| UI | `components/booking-step.tsx` — 클라이언트 컴포넌트, 전체 선택 상태 로컬 유지(풀 리로드 없음) |
| 패키지 | Day 10:00–17:00, Overnight 19:00–익일 08:00 (스펙 정확히 일치) |
| 페이지 | `/book/[roomId]` — 서버에서 룸+지점(영업시간)+양일 예약 조회 후 props 전달. 잘못된 UUID → 404 |
| URL 상태 | `history.replaceState`로 `?room&mode&day&party&start&end` 동기화 |

## AC 대조

- Hourly vs Package 토글 ✓ (3버튼 segmented)
- 패키지 시간 정확 ✓ (Day 10–17, Overnight 19→익일 08)
- 슬롯 변경 시 클라이언트 상태만 갱신 ✓
- datetime select 없음 ✓ (테스트로 가드)
- 오늘/내일 토글 + 30m 가로 칩 + 인원 ± 스테퍼 + sticky 요약바 가격 갱신 ✓
- 가용성은 slot_bookings에서 파생 (taken 칩 disabled, 연속 선택이 taken 칩 넘으면 거부)

## 검증

- `npm test` → 53/53 (slots 9 + booking-step 6 신규)
- dev `/book/<room>` → 토글/칩/스테퍼/요약바 렌더 확인
- `tsc --noEmit`, `eslint` → clean

## 3-에이전트 리뷰 반영

- 🔴 패키지 overlap 게이트: Day/Overnight가 예약과 겹치거나 시작시각 경과 → 버튼 disabled + 충돌 안내
- 중간 칩 해제 → 비연속 상태 방지(엣지만 해제, 아니면 단독 재선택); 칩 확장 시 taken 칩 가로지르면 거부
- URL `?mode&day&party` 마운트 시 hydrate (`readInitFromUrl`)
- 과거 슬롯 disable (`nowMs`, 오늘 탭만), 패키지 시작 경과 시 블록
- `fmtMD` KST 이중 오프셋 제거; `priceForSelection` = duration×hourlyPrice
- selection `useMemo`로 effect thrash 제거

## 3-에이전트 리뷰 반영

- 🔴 패키지 overlap 게이트: Day/Overnight가 예약과 겹치거나 시작시각 경과 → 버튼 disabled + 충돌 안내
- 중간 칩 해제 → 비연속 상태 방지(엣지만 해제, 아니면 단독 재선택); 칩 확장 시 taken 칩 가로지르면 거부
- URL `?mode&day&party` 마운트 시 hydrate (`readInitFromUrl`)
- 과거 슬롯 disable (`nowMs`, 오늘 탭만), 패키지 시작 경과 시 블록
- `fmtMD` KST 이중 오프셋 제거; `priceForSelection` = duration×hourlyPrice
- selection `useMemo`로 effect thrash 제거
