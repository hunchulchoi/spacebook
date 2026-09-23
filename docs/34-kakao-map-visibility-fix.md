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

- `Window.kakao` 타입 선언에 `LatLngBounds`, `Map.setBounds` 추가.
- 지도 최초 생성 시 지점이 2개 이상이면 `kakao.maps.LatLngBounds`에 모든 지점 좌표를 `extend`하고 `map.setBounds(bounds)`로 뷰포트를 맞춤 — 모든 마커가 초기 화면에 표시됨.
- 지점 선택 변경 시에는 기존 `panTo` 동작 유지 (줌 리셋 방지).
- 지점 1개일 때는 기존 `center + level 7` 유지 (단일 좌표 setBounds의 과도한 줌인 방지).

## 검증 및 테스트

- `tests/kakao-branch-map.test.tsx`:
  - 기존 SDK mock에 `LatLngBounds`/`setBounds` 추가, bounds 호출 검증.
  - 신규 테스트 "fits the map viewport to all branch coordinates so no marker is off-screen": 모든 지점 좌표가 `bounds.extend`에 전달되고 `setBounds`가 호출되는지 검증.
- 전체 40개 테스트 파일, 433개 테스트 통과. `tsc --noEmit` 0건.

## 배포 체크리스트

1. Portainer > Stacks > Environment variables에 `KAKAO_JS_KEY` 등록.
2. 스택 재배포 후 `/book`의 RSC 페이로드에서 `kakaoJsKey`가 실제 값인지 확인.
3. 카카오 디벨로퍼스 콘솔: **JavaScript 키** 사용 여부 + 앱 > 플랫폼 > Web에 `https://spacebook.devfor.link` 도메인 등록 여부 확인.
