# 57 — spacebook.devfor.link Cloudflare Tunnel 연결 + v0.2.20 배포

## 개요

`spacebook.devfor.link`를 `pianist` Cloudflare Tunnel(51dea0da-ca10-4671-87d4-f604f41f75bb)
에 연결하고, 태그 push로 Portainer 리빌드를 트리거해 sablier 연동까지 end-to-end 검증했다.

## 경로

```
브라우저 → Cloudflare edge → cloudflared (tunnel: pianist)
  → https://localhost:443 (Traefik, noTLSVerify)
  → middlewares: crowdsec-bouncer → global-ratelimit → sablier-spacebook
  → spacebook-app-1:3000
```

## 변경 사항

### 1. DNS

```bash
cloudflared tunnel route dns 51dea0da-ca10-4671-87d4-f604f41f75bb spacebook.devfor.link
```

→ `spacebook.devfor.link` CNAME → `<tunnel-id>.cfargotunnel.com` (proxied) 생성.

### 2. cloudflared ingress (`~/.cloudflared/config.yml`)

다른 `*.devfor.link` 서비스와 동일 패턴으로 마지막에 추가:

```yaml
- hostname: spacebook.devfor.link
  service: https://localhost:443
  originRequest:
    noTLSVerify: true
```

수정 후 `docker restart cloudflared` — 4개 커넥션 재등록 확인.
변경 전 `config.yml.bak-<timestamp>` 백업 유지.

### 3. 태그 push 리빌드

```bash
git tag v0.2.20 && git push origin main v0.2.20
```

→ Forgejo repo webhook (`refs/tags/v*` 필터) → Portainer 스택 webhook
→ `ForceUpdate` 빌드+재배포 → `spacebook-app-1` 생성 (docs/28 참조).

### 4. sablier

별도 변경 없음 — `sablier-spacebook` 미들웨어는 이미
`/home/choi/workspace/conf/traefik/dynamic.yml`에 `group: spacebook`으로
존재했고, compose 라벨(`sablier.enable`, `sablier.group`)도 기존 그대로.
터널이 Traefik(443)을 거치므로 sablier 웨이크업 플로우가 자동 적용된다.

## 검증

| 항목 | 결과 |
|---|---|
| 컨테이너 배포 | `spacebook-app-1` healthy |
| Traefik 라우팅 (local Host 헤더) | 200 |
| 공개 경로 (`--resolve`로 CF edge 강제) | `GET /` → 307 → `/book` → 200 |
| sablier 웨이크 | 컨테이너 stop 상태 요청 → 200 wakeup 페이지 → 컨테이너 자동 start → healthy → `/book` 200 |

## 주의 — 로컬 resolver NXDOMAIN 캐시

CNAME 생성 직후 이 머신(및 동일 ISP resolver 27.100.128.98 / 164.124.101.2
사용자)은 `spacebook.devfor.link` NXDOMAIN 네거티브 캐시가 남아 있을 수 있다.
SOA negative TTL 만료 후 자연 해소. 외부 resolver(1.1.1.1 등)·일반 클라이언트는
영향 없음. 즉시 검증 필요 시 `curl --resolve spacebook.devfor.link:443:104.21.62.106`.

## 2026-10-26 Node.js 보안 패치

- Dockerfile의 deps/build/run 베이스를 `node:26.12.1-alpine`으로 고정했다.
- 같은 Node.js 메이저 안에서 보안 패치 버전을 적용한다.
- 이미지 리빌드 후 실제 컨테이너의 `node --version`과 서비스 상태를 확인한다.
- 검증: 고정 베이스의 `node --version` → `v26.12.1`; `git diff --check` 통과. 전체 앱 빌드는 배포 리빌드에서 확인한다.

### 추가 운영 의존성 보안 패치

- Next.js를 같은 메이저의 `15.5.28`으로 고정하고, SWC·이미지 처리 의존성의 잠금 버전을 함께 갱신했다.
- Next.js 15가 요구하는 취약 PostCSS는 `next`에만 적용되는 `postcss: 8.5.28` override로 교체했다.
- `--package-lock-only --ignore-scripts`로 갱신했다. 테스트를 추가하거나 실행하지 않았으며, 최종 앱 빌드는 Portainer 재배포에서 확인한다.
- 갱신 후 `npm audit --omit=dev`: critical 0 / high 0 / moderate 4건.
- 남은 moderate는 MinIO의 전이 의존성 체인이며, 감사 도구가 제안하는 이전 MinIO 메이저로의 다운그레이드는 적용하지 않았다.
