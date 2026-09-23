# 룸 스펙 칩 아이콘 — lucide-react 도입

## 배경

룸 카드와 룸 상세 오프캔버스의 스펙 칩(최대 N명, N㎡, 어매니티)이 텍스트만으로 렌더링돼 시각적 구분이 약했음. 공개 아이콘 세트를 사용해 각 칩 앞에 아이콘을 붙이기로 결정.

## 변경 사항

### 의존성

- `lucide-react@1.47.0` 추가 — 공개(ISC) 아이콘 세트, React 컴포넌트 + tree-shaking 지원.

### `lib/room-specs.ts` (신규)

- `RoomSpec = { label: string; Icon: LucideIcon }`
- `AMENITY_LABEL` — 기존 컴포넌트 2곳에 중복돼 있던 라벨 맵을 이곳으로 통합.
- `AMENITY_ICON` — 자유 텍스트 어매니티("전면 거울" 등)를 키워드 매칭으로 아이콘에 연결. 순서가 의미 있음("블루투스"가 "스피커"보다 먼저).
  - 최대 N명 → `Users`, N㎡ → `Ruler`
  - 거울 → `Frame`, 댄스 플로어 → `Footprints`, 블루투스 → `Bluetooth`, 스피커 → `Speaker`
  - 커튼 → `Blinds`, 블록 → `Box`, 조명 → `Lamp`, 피아노 → `Piano`, 마이크 → `Mic`
  - 방음 → `VolumeX`, 키보드 → `KeyboardMusic`, 드럼 → `Drum`, 기타/앰프 → `Guitar`
  - Wi-Fi → `Wifi`, 프로젝터 → `Projector`, 화이트보드 → `Presentation`, TV → `Tv`, 커피 → `Coffee`
  - 미매칭 → `Sparkles` 폴백
- `roomSpecs(room)` — `{capacity, sizeM2, amenities}`를 받아 칩 배열 반환.

### `components/room-card.tsx` / `components/room-offcanvas.tsx`

- 로컬 `AMENITY_LABEL`과 `specs` 문자열 배열을 제거하고 `roomSpecs()`로 교체.
- 칩 안에 `<Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0">` — 라벨이 스크린리더 텍스트로 충분하므로 아이콘은 장식 처리.

## 검증 및 테스트

- `tests/room-specs.test.ts` (신규): 고정 스펙 아이콘, 라벨 맵, 키워드 매칭, 폴백 아이콘.
- `tests/room-card.test.tsx`: 칩 5개 각각 svg + 라벨 순서 검증.
- `tests/room-offcanvas.test.tsx`: 칩 내부 `svg[aria-hidden]` 존재 검증.
- 전체 44개 파일 483개 테스트 중 482개 통과 — `uploads.test.ts` MinIO 403 1건은 stash 상태에서도 재현되는 기존 환경 이슈.
- `tsc --noEmit` 클린, eslint 클린.
- 사이드 이펙트: 로컬 dev DB에 `0015_room_photo_gallery` 마이그레이션이 미적용 상태였던 것을 발견해 `npm run db:migrate`로 적용 (해당 마이그레이션 파일이 미커밋 상태라 함께 커밋됨).
