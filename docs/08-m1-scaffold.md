# M1 — Next.js + Postgres + Warm Ops 스캐폴드 (SPACEBOOK-7)

## 산출물

| 항목 | 내용 |
|---|---|
| 프레임워크 | Next.js 15 (App Router, Turbopack) + React 19 + Tailwind v4 |
| ORM | Drizzle ORM + postgres.js (`db/schema.ts`, `db/index.ts`) |
| 테이블 | `branches`, `rooms`, `customers`, `slot_bookings` |
| 중복예약 방지 | `drizzle/0001,0003` — `btree_gist` + `EXCLUDE USING gist (room_id WITH =, tstzrange(start_at,end_at) WITH &&) WHERE status IN ('confirmed','in_use','blocked')` |
| 무결성 제약 | `drizzle/0002` — `end_at > start_at`, status CHECK, `slot_bookings(branch_id,room_id)→rooms(branch_id,id)` 복합 FK, 수치 CHECK(capacity>0, price≥0, 시간 0~24) |
| 디자인 | `app/globals.css` — Warm Ops 토큰 전량 CSS 변수 + Tailwind `@theme` 매핑 (`bg-accent`, `text-muted`, `rounded-card`, `bg-slot-available-bg` 등) |
| 스토리지 | `lib/storage.ts` — MinIO 클라이언트. `MINIO_*` 우선, `S3_*`/`AWS_*` 폴백. `uploadObject()`는 버킷 자동 생성 + 공개 URL 반환 |
| 시드 | `scripts/seed.ts` — 지점 1(강남), 룸 2(A/B), 내일 샘플 예약 3건. 멱등(재실행 안전) |
| 테스트 | `tests/` — vitest 14개: exclusion/CHECK/FK 통합 테스트(실DB) + storage env 파싱/업로드 단위 테스트 |

## 명령어

```bash
npm run dev          # 개발 서버
npm run db:migrate   # 마이그레이션 (DATABASE_URL 필요)
npm run db:seed      # 시드
npm test             # vitest
npm run lint         # eslint
```

## 설계 결정

- **Exclusion constraint를 DB에서 강제** — 동시성 경합 시에도 중복 예약 불가. cancelled 상태는 partial index 조건에서 제외해 재예약 허용.
- **커스텀 마이그레이션** — exclusion constraint는 drizzle DSL 미지원 → `0001` SQL 수동 작성 + journal 등록.
- **MINIO_* env** — 이슈 명세 이름 사용, 기존 S3_/AWS_ env와 호환.
- **네이티브 다이얼로그 금지** — `window.alert/confirm/prompt` 미사용(테마 규칙).

## 검증

- `npm test` → 14/14 통과 (겹침 거부 confirmed/in_use/blocked, 인접 허용, 다른 룸 허용, cancelled 허용, 0길이 거부, 잘못된 status 거부, branch↔room 불일치 거부)
- `npm run dev` → `/` 200, `npx tsc --noEmit`·`npm run lint` → clean
- 시드 실행 → 지점 1, 룸 2, 예약 3 생성 확인 (재실행 멱등)

## 3-에이전트 리뷰 반영 (codex / cursor-agent / agy)

- status 자유텍스트 → CHECK로 enum 강제, `blocked`를 exclusion 대상에 포함
- `end_at > start_at` CHECK (빈 범위 exclusion 우회 차단)
- branch↔room 불일치 → 복합 FK로 차단
- seed 비멱등 → 지점/룸/고객/예약별 존재 확인 + KST 고정
- MinIO: putObject size 전달, ensureBucket 경합 허용, URL 정규화(기본 포트 생략/선행 슬래시 제거/encodeURI)
- `text-white` → `text-surface`, Pretendard CDN 로드
- `createDb` globalThis 싱글턴 (HMR 커넥션 누수 방지)

## 알려진 한계

- 통합 테스트는 `DATABASE_URL` 필요 — 없으면 skip. CI에는 전용 테스트 DB 또는 testcontainers 필요.
