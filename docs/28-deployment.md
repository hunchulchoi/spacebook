# 배포 — Portainer GitOps (webhook 기반)

## 실제 동작 (2026-09-28 갱신)

Portainer 스택 `spacebook` (id 15) 설정:

- **Repository reference: `refs/heads/main`** — 태그가 아니라 main 브랜치를 추적
- **Auto-update: webhook + `ForceUpdate=true` + `ForcePullImage=true`**
  (2026-09-28 변경) — Forgejo repo webhook (id 8, push, `refs/tags/v*` 필터)이
  Portainer 스택 webhook (`/api/stacks/webhooks/<uuid>`) 을 호출하면
  커밋 해시가 같아도 무조건 pull + build + 재배포한다.
- 이전에는 `ForceUpdate=false`라 커밋 해시가 바뀌지 않으면 재배포를
  스킵했다 (같은 커밋에 태그만 추가 → hash 동일 → 아무 일도 안 일어남).
  그래서 태그 push가 "됐다 안됐다"로 보였던 것.

즉 배포 트리거는 **`v*` 태그 push**다. 배포 대상은 항상 main HEAD이므로
커밋 push 후 태그를 붙이는 순서가 표준 절차다.

### Forgejo webhook 설정 이력

`portainer.devfor.link`는 Tailscale CGNAT(100.81.112.127)로 resolve되어
Forgejo 기본 `webhook.ALLOWED_HOST_LIST=external`에 막혔었다.
choi-mini-s의 Forgejo에 `ALLOWED_HOST_LIST=external,100.64.0.0/10`을
추가해 해결 (2026-09-23). tailnet 대역 전체 허용으로 향후 다른 서비스
웹훅도 동일하게 동작한다.

검증 메모: webhook 수동 POST(204) → pull → build(캐시) → deploy 성공 확인.
docs-only 커밋은 `.dockerignore`로 build context가 동일해 이미지 캐시가
그대로 hit하고 컨테이너는 재생성되지 않는다 — 정상 no-op 배포다.
push 자동 트리거가 안 되면 Forgejo repo → Settings → Webhooks →
Recent Deliveries에서 실패 사유를 확인할 것.

## 릴리스 절차

```bash
git push origin main                  # main에 새 커밋 (이것만으론 배포 안 됨)
git tag v0.x.y && git push origin v0.x.y   # ← 리빌드 트리거
```

태그는 "어떤 커밋이 배포됐는지" 추적하는 표시이자 배포 트리거이다. 실제
배포 대상은 항상 main HEAD이므로, main push 후 태그를 붙이는 순서가
자연스럽다. `v*`가 아닌 태그는 필터에 걸려 트리거되지 않는다.

## 수동 재배포

- Portainer UI → Stacks → spacebook → **Pull and redeploy**
- 또는 스택 webhook URL에 `POST` (204 응답 = 수락)

## 배포 검증

```bash
# 컨테이너 재생성 시각 확인
docker inspect spacebook-app-1 --format '{{.State.StartedAt}}'
# Portainer 배포 로그
docker logs portainer --since 10m | grep -iE 'spacebook|stack'
```

## 배포 전 체크

- `npm test` 통과 (DB 의존 테스트는 컨테이너 네트워크 외부에서 스킵됨)
- `npm run build` 통과 — clean worktree에서 `npm ci && npm run build`로
  재현하면 lockfile 누락 의존성도 잡힌다

## 트러블슈팅

### `npm run build` 실패 — `Cannot find module 'playwright'`

`scripts/screenshot-*.ts`가 `playwright`를 import하는데 `--no-save`로만
설치돼 있으면 Portainer의 `npm ci`에서 빠져 `next build` 타입체크가
실패한다(TS2307). devDependency로 선언돼 있어야 하며, 이미지 빌드에서는
`PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1`로 브라우저 다운로드를 건너뛴다
(Dockerfile deps 스테이지 참조). 로컬 재현: clean worktree에서
`npm ci && npm run build`.
