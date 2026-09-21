# M2 — 게스트 예약 조회: 전화번호 + 6자리 코드 (이슈 #22)

## 구현

- `/book/lookup` — 로그인 없이 휴대폰 번호 + 일회성 6자리 코드로
  예약 조회. 3단계 폼: 번호 입력 → 코드 입력 → 예약 목록.
- `db/schema.ts` + `drizzle/0009_lookup_codes.sql` — `lookup_codes`
  테이블: `phone`, `code_hash`, `expires_at`, `attempts`, `used_at`,
  `created_at` + phone 인덱스. 코드는 평문 저장 안 함.
- `lib/lookup.ts`:
  - `generateCode` — `crypto.randomInt`로 6자리 생성.
  - `hashCode` — HMAC-SHA256(`LOOKUP_CODE_SECRET`, `phone:code`).
    6자리 코드는 100만 개뿐이라 평문 SHA-256은 테이블 유출 시
    오프라인 크랙 가능 — production에서 env 미설정 시 throw.
    비교는 `timingSafeEqual`.
  - `requestLookupCode` — 5분 TTL, 60초 재발송 쿨다운.
    `pg_advisory_xact_lock(hashtext(phone))`으로 발급을 번호별
    직렬화(동시 재발송 시 최대 1건만 발급). 새 코드 발급 시 기존
    미사용 코드는 전부 `used_at` 처리 — superseded 코드 부활 방지.
    번호가 유효하면 예약 유무와 관계없이 항상 발급 성공
    (열거 방지). 실 SMS는 범위 밖 — 개발 환경에서만 `devCode` 반환.
  - `verifyLookupCode` — 발급과 같은 advisory lock 안에서
    조회·해시 비교·시도 증가·사용 처리를 한 트랜잭션으로 수행.
    병렬 요청이 `attempts=0`을 동시에 읽고 각자 해시를 시험해
    `MAX_ATTEMPTS`(5회)를 우회하는 경로 차단. 성공 UPDATE는
    `used_at IS NULL AND attempts < 5 AND expires_at > now`를
    조건으로 재검증해 단일 사용 + 만료/잠금 레이스 방어.
    실패 응답은 전부 `{invalid}` — 남은 시도 횟수 등 추가 필드는
    "이 번호에 live 코드 존재" 오라클이 되므로 미포함.
    성공 시 해당 번호 고객의 예약(지점·룸·시간·인원·상태·금액·
    예약자명)을 최신순 50건까지 반환.
- `app/(customer)/book/lookup/actions.ts` — 서버 액션.
  비문자열 페이로드는 DB 접근 전에 거부. production에서는
  `devCode`를 응답에서 제거.
- `components/lookup-form.tsx` — Warm Ops 카드/토스트.
  마스킹 표기(`010-****-0100`), wall-clock 기반 쿨다운 타이머
  (백그라운드 탭 드리프트 없음), 발송 시점의 번호를 `sentPhone`에
  고정해 pending 중 입력 변경으로 코드가 다른 번호에 귀속되는
  것을 방지, 재발송/번호 재입력 시 코드 입력 초기화, 결과 단계
  리셋 버튼. 네이티브 alert/confirm/prompt 미사용.
- `lib/booking-labels.ts` — `BOOKING_STATUS_LABEL`/`formatKst`를
  leaf 모듈로 분리해 클라이언트 번들이 drizzle을 끌어오지 않게 함
  (`lib/admin-bookings.ts`는 re-export 유지).
- `.env.example` — `LOOKUP_CODE_SECRET` 문서화.

## 한계

- 실 SMS 발송은 미구현(알림톡 모킹은 별도 이슈). 개발 환경은
  화면에 mock 코드를 표시하고, production에서는 `devCode`를
  비우므로 실 SMS 연동 전까지 프로덕션 조회는 불가 — MVP 합의.
- 호출자(IP) 단위 스로틀링은 없음 — 쿨다운은 번호 단위.
  인증/레이트리밋 인프라 도입 시 보강 필요.
- `lookup_codes` 행 정리(만료 레코드 삭제 잡)는 범위 밖 —
  행은 작고 만료 후 검증에 안 쓰임.

## 검증

- `npm test` → 233/233 (lookup 14: 코드 생성/HMAC 바인딩,
  서버 액션 입력 가드, 발급+쿨다운, 오답 시도 증가, 전체 플로우
  단일 사용, 예약 필드 반환, supersede, 동시 발급 직렬화, 만료,
  MAX_ATTEMPTS 잠금(정답도 차단), 병렬 오답 버스트 상한,
  잘못된 번호 형식)
- `npx tsc --noEmit`, `npm run lint` — 클린.
- 3-에이전트 리뷰(codex/agent/agy) 지적 반영: superseded 코드
  부활, 쿨다운/검증 비원자성, plain SHA-256, attemptsLeft 오라클,
  타이밍 비교, 입력 가드, 폼 상태 버그, 쿼리 limit.
- Playwright e2e: 번호 입력 → mock 코드 발급(쿨다운 표시) →
  오답 실패 → 정답 검증 → 예약 카드(지점·룸·KST 시간·인원·금액·
  상태 뱃지·상세 링크) 표시 — `docs/assets/m2-guest-lookup.png`.
