# 배포 — 태그 기반 Portainer 재배포

## 프로세스

- `main`에 커밋/푸시는 개발 이력만 갱신한다 — 배포 트리거가 아님.
- `v*` 형식 태그 푸시 시 최신 태그 기준으로 배포된다.
- 배포가 완료되면 Portainer가 스택을 자동 재배포(redeploy)한다.

## 릴리스 절차

```bash
git tag v0.x.y          # 최신 태그 = 배포 단위
git push origin v0.x.y  # 또는 git push --tags
```

태그는 `v*` 패턴(semver 권장: `v0.1.0`, `v0.2.0` …)만 배포 대상이다.
태그 없이 커밋만 올라간 변경은 배포되지 않는다.

## 주의

- 이전 태그를 다시 밀어도 "최신 태그" 기준으로만 배포된다 — 롤백은 새
  태그(`v0.x.y+1`) 또는 리버트 커밋 + 새 태그로 처리한다.
- 배포 전 `npm test` / `npm run build` 통과를 확인한다(배포 대상은 태그
  시점의 커밋이므로 태그 전에 검증 필수).

## 트러블슈팅

### `npm run build` 실패 — `Cannot find module 'playwright'`

`scripts/screenshot-*.ts`가 `playwright`를 import하는데 `--no-save`로만
설치돼 있으면 Portainer의 `npm ci`에서 빠져 `next build` 타입체크가
실패한다(TS2307). devDependency로 선언돼 있어야 하며, 이미지 빌드에서는
`PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1`로 브라우저 다운로드를 건너뛴다
(Dockerfile deps 스테이지 참조). 로컬 재현: clean worktree에서
`npm ci && npm run build`.
