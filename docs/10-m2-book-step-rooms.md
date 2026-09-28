# M2 — 모바일 예약 스텝: 지점→룸 칩 (SPACEBOOK-9)

## 산출물

| 항목 | 내용 |
|---|---|
| `/book` | 지점 칩(2개 이상일 때만 노출) + 룸 카드 리스트. 서버 컴포넌트, `force-dynamic` |
| `RoomCard` | `components/room-card.tsx` — 사진(MinIO URL), 이름, 최대 인원·㎡, 시간당 가격, 가용 뱃지, 편의시설 칩. 카드 전체가 `/book/[roomId]` 링크 = 1탭 선택 |
| `/book/[roomId]` | 룸 상세 placeholder (시간 선택은 #10) |
| 스키마 | `rooms` + `photo_url`, `size_m2`, `amenities text[]` (migration 0004) |
| 가용 뱃지 | 지금 점유(blocked > in_use) 우선, 그 외엔 배지 기간(오늘 잔여+내일) ≥2h 공실 유무로 available/booked — #50에서 변경, 구식 `confirmed→booked` 규칙 폐기 |
| Seed | A룸(6명/22㎡/wifi+projector+whiteboard), B룸(10명/45㎡/wifi+tv+speaker+coffee), MinIO public URL 사진 |

## AC 대조

- 룸 선택 ≤2탭: `/book`에서 카드 1탭 → `/book/[roomId]` ✓
- 칩: 사진·수용·가격·가용 뱃지·편의시설 전부 렌더 ✓
- 사진은 MinIO object URL (Postgres 바이너리 저장 없음) ✓
- Warm Ops 토큰, alert/confirm/prompt 없음 ✓

## 검증

- `npm test` → 32/32 (RoomCard 8개 + availabilityOf 우선순위)

## 3-에이전트 리뷰 반영

- `aria-pressed`(Link에 비표준) → `aria-current`; 목록 라벨 "룸 목록"으로 정정
- 인원/㎡도 스펙 칩으로 통합, 칩·뱃지 12px, 지점칩 44px + focus-visible
- overlap `lte` 경계, 빈 지점/빈 룸 empty state, `/book/[roomId]` UUID 검증 → 404
- seed: 기존 룸 스펙 항상 동기화, `MINIO_BUCKET` 폴백, 카드 img `alt=""`(중복 낭독 방지)
- dev `/book` → A룸·B룸·가격·Wi-Fi·예약 가능 렌더 확인
- `tsc --noEmit`, `eslint` → clean
