# M1 — MinIO 업로드 API (이슈 #18)

## 구현

- `POST /api/uploads` — 서버 프록시 업로드.
  `multipart/form-data`: `kind=room-image|ledger-csv`, `file`.
  성공 시 `{ bucket, key, url }` 반환.
- `DELETE /api/uploads?key=` — 객체 정리. 앱이 발급한 키
  (`rooms/|<uuid>-<name>` / `imports/|<uuid>-<name>` 형태)만 허용 —
  prefix 루트, 수동 배치 객체, `..` 트래버설 모두 거부.
- `lib/uploads.ts`:
  - `UPLOAD_KINDS` — room-image 5MB jpeg/png/webp,
    ledger-csv 20MB csv. kind 조회는 `Object.hasOwn`으로
    `__proto__`/`constructor` 프로토타입 체인 공격 차단.
  - `validateUpload` — 크기 + MIME + 파일명 확장자 화이트리스트.
    `application/octet-stream`/빈 타입은 확장자 폴백.
  - `sniffContent` — 매직바이트 검증 (JPEG `FFD8FF`, PNG `89504E47`,
    WEBP `RIFF…WEBP`); CSV는 UTF-8 텍스트+NUL 없음 요구.
    MIME 스푸핑 방어.
  - `buildObjectKey` — `<prefix><uuid>-<sanitized>` 키, 확장자는
    kind 화이트리스트만 유지 (`x.html` → 확장자 제거).
- `app/api/uploads/route.ts` — Content-Length > 24MB는 body 파싱
  전 413 (formData 전체 버퍼링 방어). 에러 응답은 generic,
  상세는 서버 로그.
- `lib/storage.ts`:
  - `createStorageClient` 싱글턴 — 커넥션 풀 재사용.
  - `MINIO_PUBLIC_URL` env 폴백 추가 (`S3_PUBLIC_URL` 대체 가능).
  - `ensurePublicRead` — `rooms/*` 프리픽스에 public-read 정책을
    기존 버킷 정책에 병합. 반환된 object URL이 브라우저에서 실제로
    열림 (`<img>` 렌더 확인). `imports/*`는 비공개 유지.
  - `deleteObject` — 객체 삭제 헬퍼.
- `.env.example` — MINIO_ENDPOINT/ACCESS_KEY/SECRET_KEY/BUCKET +
  MINIO_PUBLIC_URL 문서화.

## 한계

- 앱 전체(어드민 그리드/목록 포함)에 인증이 없는 MVP — 업로드 API도
  같은 신뢰 경계. 프로덕션 전 admin 인증 도입 필요.
- `Content-Length`는 클라이언트 선언값 — 헤더 위조 시 per-file
  `file.size` 검증이 2차 방어. 완전한 스트리밍 제한은 범위 밖.
- 버킷이 이미 존재하면 `rooms/*` 공개 정책만 병합; 다른 정책 유지.

## 검증

- `npm test` → 219/219 (신규 30: 정책/키/스니핑/삭제 단위 +
  라우트 413·400·비멀티파트 + 실 MinIO 업로드→presigned GET→
  공개 GET 200→삭제 round-trip, finally 정리)
- 3-에이전트 리뷰(codex/agent/agy) 지적 전량 반영: 인증 문서화,
  공개 URL 보장, 사전 크기 제한, 매직바이트, uuid 키 패턴,
  프로토타입 체인, 확장자 이중 검증, 클라이언트 싱글턴
- curl e2e: POST → `{bucket,key,url}` → 공개 GET 200 → DELETE ok.
  룸 카드에 MinIO 이미지 렌더 확인 (스크린샷)
