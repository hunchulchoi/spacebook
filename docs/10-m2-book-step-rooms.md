# M2 — 모바일 예약 스텝: 지점→룸 칩 (SPACEBOOK-9)

## 산출물

| 항목 | 내용 |
|---|---|
| `/book` | 지점 칩(2개 이상일 때만 노출) + 룸 카드 리스트. 서버 컴포넌트, `force-dynamic` |
| `RoomCard` | `components/room-card.tsx` — 사진(MinIO URL), 이름, 최대 인원·㎡, 시간당 가격, 가용 뱃지, 편의시설 칩. 카드 전체가 `/book/[roomId]` 링크 = 1탭 선택 |
| `/book/[roomId]` | 룸 상세 placeholder (시간 선택은 #10) |
| 스키마 | `rooms` + `photo_url`, `size_m2`, `amenities text[]` (migration 0004) |
| 가용 뱃지 | 현재 시각과 겹치는 예약으로 계산: blocked > in_use > confirmed(booked) > available |
| Seed | A룸(6명/22㎡/wifi+projector+whiteboard), B룸(10명/45㎡/wifi+tv+speaker+coffee), MinIO public URL 사진 |

## AC 대조

- 룸 선택 ≤2탭: `/book`에서 카드 1탭 → `/book/[roomId]` ✓
- 칩: 사진·수용·가격·가용 뱃지·편의시설 전부 렌더 ✓
- 사진은 MinIO object URL (Postgres 바이너리 저장 없음) ✓
- Warm Ops 토큰, alert/confirm/prompt 없음 ✓

## 검증

- `npm test` → 30/30 (RoomCard 6개 신규: 사진/인원/㎡/가격/칩/뱃지/링크/alt)
- dev `/book` → A룸·B룸·가격·Wi-Fi·예약 가능 렌더 확인
- `tsc --noEmit`, `eslint` → clean
