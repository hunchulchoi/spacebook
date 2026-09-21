# 27 — Portainer 배포 (compose.yaml)

## 개요

`compose.yaml` + `Dockerfile`로 spacebook을 Portainer 스택으로 배포한다.
Portainer가 스택의 Environment variables를 `${VAR}`로 주입하므로
compose 파일은 `.env`를 읽지 않는다 (`env_file` 미사용).

- 공개 주소: https://spacebook.devfor.link (Traefik + Let's Encrypt)
- 앱 포트: 컨테이너 내부 3000 (호스트 포트 노출 없음)
- Sablier: `spacebook` 그룹 — 유휴 시 scale-to-zero, 접속 시 웨이크업 페이지

## 네트워크 (모두 external)

| 네트워크 | 실제 이름 | 용도 |
|---|---|---|
| traefik | `traefik_default` | Traefik 라우팅 |
| postgres | `postgres_default` | DB (`postgres:5432` 컨테이너) |
| minio | `minio_default` | S3 (`minio:9000` 컨테이너) |

서버에 이미 떠 있는 `postgres`, `minio`, `traefik`, `sablier` 컨테이너와
컨테이너 이름으로 통신한다.

## Portainer 변수

### 필수 (기본값 없음 — 미설정 시 스택 배포 실패)

- `DB_PASSWORD` — postgres spacebook 계정 비밀번호
- `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` — MinIO 키
- `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` — 위와 동일 값
- `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY` — 위와 동일 값
- `LOOKUP_CODE_SECRET` — 게스트 조회 코드 HMAC 시크릿
- `ACCESS_PIN_SECRET` — 접속 PIN 서명 시크릿

### 선택 (기본값 있음)

- `DB_USER=spacebook`, `DB_NAME=spacebook`, `DB_PORT=5432`
- `S3_BUCKET=spacebook`, `S3_PUBLIC_URL=https://s3.devfor.link`
- `S3_REGION=us-east-1`, `S3_FORCE_PATH_STYLE=true`
- `AWS_REGION=us-east-1`, `AWS_S3_BUCKET=spacebook`, `AWS_S3_FORCE_PATH_STYLE=true`
- `MINIO_BUCKET=spacebook`, `MINIO_PUBLIC_URL=https://s3.devfor.link`
- `EXTEND_TOKEN_SECRET=` — 미설정 시 `LOOKUP_CODE_SECRET` 사용
- `TRAEFIK_NETWORK`, `POSTGRES_NETWORK`, `MINIO_NETWORK` — 네트워크명 재정의용

## Traefik 라우팅

- 라우터 `spacebook`: `Host(\`spacebook.devfor.link\`)`, web+websecure, TLS (letsencrypt)
- 미들웨어 `sablier-spacebook@file` — `/home/choi/project/conf/traefik/dynamic.yml`에
  `group: spacebook`으로 추가됨 (file provider watch로 자동 반영)
- `traefik.docker.allownonrunning=true` — sablier가 멈춘 컨테이너도 라우팅 대상으로 인식
- `restart: "no"` — sablier가 stop/start를 관리하므로 자동 재시작 끔

## 컨테이너 기동 시

1. `npx drizzle-kit migrate` — DB 마이그레이션 자동 적용
2. `npm run start` — Next.js 프로덕션 서버 (포트 3000)
3. healthcheck: `GET /api/health` → `{ ok: true }`

## 로컬 검증

```bash
# 문법 검증만 (실행 아님). Portainer 변수 대신 쉘 env로 치환 테스트:
DB_PASSWORD=x S3_ACCESS_KEY_ID=x S3_SECRET_ACCESS_KEY=x \
AWS_ACCESS_KEY_ID=x AWS_SECRET_ACCESS_KEY=x \
MINIO_ACCESS_KEY=x MINIO_SECRET_KEY=x \
LOOKUP_CODE_SECRET=x ACCESS_PIN_SECRET=x \
docker compose -f compose.yaml config --quiet
```
