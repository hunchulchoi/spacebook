# 배포 — Portainer GitOps (webhook 기반)

## 실제 동작 (2026-09-23 검증)

Portainer 스택 `spacebook` (id 15) 설정을 확인한 결과:

- **Repository reference: `refs/heads/main`** — 태그가 아니라 main 브랜치를 추적
- **Auto-update: webhook** (`Interval` 비어있음 = 폴링 없음)
- 웹훅 URL: Portainer UI → Stack → spacebook → Webhook 에서 확인
  (`/api/stacks/webhooks/<uuid>` — 외부 노출/커밋 금지)
- 커밋 해시가 바뀌지 않으면 Portainer가 재배포를 스킵한다
  (같은 커밋에 태그만 추가 → pull 후 hash 동일 → 아무 일도 안 일어남)

즉 **태그 푸시만으로는 리빌드되지 않는다**. 배포 트리거는 main에 새
커밋이 들어오는 것이다 (Forgejo 측 webhook이 Portainer webhook을 호출하는
경우 push 즉시, 아니면 Portainer UI의 Redeploy / webhook URL 수동 호출).

## 릴리스 절차

```bash
git push origin main                  # main에 새 커밋 → (webhook 설정 시) 자동 재배포
git tag v0.x.y && git push origin v0.x.y   # 태그는 배포 단위 표시용 마커
```

태그는 "어떤 커밋이 배포됐는지" 추적하는 표시다. 실제 배포 대상은 항상
main HEAD이므로, main push 후 태그를 붙이는 순서가 자연스럽다.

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
