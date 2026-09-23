# 카카오 지도 미표시 및 마커 가시성 수정

## 배경

`/book` 페이지의 카카오 지도가 실제 지도로 렌더링되지 않고 폴백 뷰("서울 주요 지점 안내")만 표시되는 문제와, 지도는 뜨지만 일부 지점 마커가 보이지 않는 문제가 보고됨.

## 원인 분석

### 1. 지도 미표시 — 배포 컨테이너에 `KAKAO_JS_KEY` 미주입

- `app/(customer)/book/page.tsx`가 서버 컴포넌트에서 `process.env.KAKAO_JS_KEY`를 읽어 `kakaoJsKey` prop으로 전달.
- 그러나 `compose.yaml`의 `app.environment` 목록에 `KAKAO_JS_KEY`가 없어, Portainer 스택 환경변수에 값을 등록해도 컨테이너로 주입되지 않았음.
- 배포 페이지(`spacebook.devfor.link/book`)의 RSC 페이로드에서 `kakaoJsKey: "$undefined"` 확인.
- `kakaoJsKey`가 undefined이면 SDK 로딩 effect가 early-return하여 `sdkLoaded`가 영구적으로 `false` → 폴백 뷰만 표시.

### 2. 마커 가시성 — 고정 줌 레벨로 인한 뷰포트 이탈

- 지도 초기화가 선택 지점 중심 `level: 7` 고정이었음.
- 지점들이 서울 전역에 분산(강남~홍대 약 10km)되어 level 7 뷰포트 밖으로 마커가 밀려남.
- `CustomOverlay` 자체는 정상 생성되나 화면 밖에 위치.

## 변경 사항

### `compose.yaml`

- `app.environment`에 `KAKAO_JS_KEY: ${KAKAO_JS_KEY:-}` 추가.
- 선택 변수(`:-` 기본값)로 처리해 미설정 시에도 스택 배포가 실패하지 않음.
- 참고: `NEXT_PUBLIC_KAKAO_JS_KEY`는 Docker 빌드 시점에 인라인되므로 Portainer 런타임 변수로 주입 불가 — 서버 컴포넌트에서 런타임에 읽는 `KAKAO_JS_KEY` 방식이 정합.

### `components/kakao-branch-map.tsx`

- `Window.kakao` 타입 선언에 `LatLngBounds`, `Map.setBounds(bounds, paddingTop, paddingRight, paddingBottom, paddingLeft)` 추가.
- `fitAllBranches()` 헬퍼로 모든 지점 좌표를 `LatLngBounds.extend` 후 `map.setBounds(bounds, 64, 48, 64, 48)` — 오버레이 라벨(yAnchor 1.2)이 잘리지 않도록 패딩 적용. 지점 1개 이하면 `false` 반환해 기존 `center + level 7` 유지.
- 적용 시점: 지도 최초 생성 + 접기/펼치기·전체보기 토글 시 `relayout()` 후에도 재적용(리뷰 반영 — 기존에는 `setCenter(선택지점)`만 호출해 bounds가 풀리며 가장자리 마커가 화면 밖으로 나가는 문제가 있었음). 지점 선택 변경 시에는 `panTo` 유지.
- **중복 좌표 오프셋**: 좌표 없는 지점들이 서울시청 폴백 좌표에 겹쳐 클릭 불가능해지는 문제 → 동일 좌표 마커를 0.0012°(약 130m)씩 오프셋 배치.
- **SDK 부분 실패 방어**: 스크립트 `load` 이벤트가 발생해도 `window.kakao.maps`가 없으면(잘못된 키/미등록 도메인) `sdkLoaded`를 `false`로 유지해 선택 가능한 폴백 뷰가 계속 표시되도록 수정. 기존에는 `sdkLoaded=true`로 세팅돼 빈 지도 영역만 남았음.
- 기존 `<script>` 태그 재사용 경로의 `load` 리스너에 cleanup 추가 (StrictMode 리마운트 중복 호출 방지).

## 검증 및 테스트

- `tests/kakao-branch-map.test.tsx`:
  - 기존 SDK mock에 `LatLngBounds`/`setBounds` 추가, bounds 호출 + 패딩 인자 검증.
  - 신규 테스트: 모든 지점 좌표 `bounds.extend`/`setBounds` 검증, 접기·펼치기 후 bounds 재적용, 동일 폴백 좌표 마커 오프셋, SDK 스크립트 로드 후 `kakao.maps` 부재 시 폴백 유지.
- 전체 40개 테스트 파일, 435개 테스트 통과. `tsc --noEmit` 0건, eslint 0건.
- 코드 리뷰(codex, cursor-agent) 지적사항 반영 완료. `agy`는 쿼터 초과로 리뷰 불가.

## 배포 체크리스트

1. Portainer > Stacks > Environment variables에 `KAKAO_JS_KEY` 등록.
2. 스택 재배포 후 `/book`의 RSC 페이로드에서 `kakaoJsKey`가 실제 값인지 확인.
3. 카카오 디벨로퍼스 콘솔: **JavaScript 키** 사용 여부 + 앱 > 플랫폼 > Web에 `https://spacebook.devfor.link` 도메인 등록 여부 확인.
