# 동종 플랫폼 벤치마킹 기반 공간 이미지 & 에셋 구축

> 2026-09-23 업데이트: 아래 회의·촬영 공간 이미지는 초기 시연 자산이다. 현재 공연 연습 공간 콘셉트와 적용 내역은 [32-performance-practice-spaces.md](32-performance-practice-spaces.md)를 참조한다.

> **프로젝트**: 공간대여 예약 홈페이지 리뉴얼 (위시켓 158456)  
> **벤치마킹 대상**: 스페이스클라우드(SpaceCloud), 아워플레이스(Hourplace), 피어스페이스(Peerspace)  
> **디자인 테마**: Warm Ops (캔버스 `#F7F5F2`, 서피스 `#FFFFFF`, 액센트 틸 `#0F766E`, 내추럴 오크 우드)

---

## 1. 벤치마킹 분석 및 비주얼 기획 의도

위시켓 공고(158456)는 서울 주요 7개 지점, 누적 5만 7천 건의 예약을 처리하는 시간/패키지 단위 공간대여 서비스입니다. 기존 레거시 시스템의 낡은 비주얼을 탈피하고, 2026년 모던 공간대여 시장 선도 플랫폼 수준의 신뢰감과 세련미를 제공하기 위해 동종 플랫폼의 대표 공간 유형을 벤치마킹하여 에셋을 구축했습니다.

| 벤치마킹 플랫폼 | 대표 공간 유형 | 비주얼 차별화 포인트 | Spacebook 적용 공간 |
| :--- | :--- | :--- | :--- |
| **스페이스클라우드** (국내 1위) | 비즈니스 미팅룸 / 회의실 | 채광 좋은 도심 뷰, 화이트보드, 정돈된 모던 회의 테이블 | **미팅룸 A** (`meeting-room-a.jpg`) |
| **Peerspace** (글로벌 표준) | 워크숍 / 세미나실 | 대형 4K 디스플레이, 흡음 우드 슬랫 월, 장시간 집중 가능한 인체공학 체어 | **세미나룸 B** (`seminar-room-b.jpg`) |
| **아워플레이스** (촬영/스튜디오 1위) | 감성 렌탈 스튜디오 / 라운지 | 전면 채광, 린넨 커튼, 크림 부클레 소파, 플랜테리어, 미드센추리 우드 | **스튜디오룸** (`studio-room.jpg`) |
| **네이버 예약 / 위워크** | 포커스 미팅 / 인터뷰룸 | 원형 오크 테이블, 감성 펜던트 조명, 북쉘프, 아늑한 분위기 | **포커스룸** (`focus-room.jpg`) |
| **플랫폼 메인 히어로** | 도심 뷰 복합 프리미엄 라운지 | 서울 도심(남산타워 뷰) 통창, 웜 옵스 딥 틸 포인트 체어, 개방감 | **랜딩 히어로** (`spacebook-hero.jpg`) |

---

## 2. 생성 및 배포된 에셋 명세

모든 이미지는 Warm Ops 디자인 가이드라인에 맞춰 워터마크, 텍스트, 브랜드 로고, 인물을 일절 배제한 고해상도 건축 인테리어 포토그래피로 제작되었습니다.

### 1) 파일 목록
* `public/spacebook-hero.jpg`: 랜딩 페이지 메인 히어로 전경 (서울 도심 통창 뷰, 약 381KB)
* `public/rooms/meeting-room-a.jpg` (호환키 `room-a.jpg`): 6인 회의실 (22㎡, 약 221KB)
* `public/rooms/seminar-room-b.jpg` (호환키 `room-b.jpg`): 10~12인 세미나룸 (45㎡, 약 235KB)
* `public/rooms/studio-room.jpg`: 감성 촬영 & 파티 스튜디오 (28㎡, 약 301KB)
* `public/rooms/focus-room.jpg`: 4인 집중 미팅룸 (18㎡, 약 218KB)
* `public/spacebook-demo-room.png`: 표준 데모 룸 (약 1.46MB)

2026-09-23 이미지 최적화: 모든 JPEG를 긴 변 최대 1,400px·품질 76으로 재압축하고 PNG 데모 사진을 1,400px로 축소했다. 14개 사진 총량은 9.77MB에서 4.80MB로 약 51% 감소했다. 동일한 스토리지 키에 업로드해 기존 룸 URL은 유지한다. 세부 내용은 [40-image-optimization.md](40-image-optimization.md)를 참조한다.

### 2) MinIO S3 및 로컬 이중화 구조 (`npm run assets:sync`)
* **멱등적 동기화 스크립트 제공**: `scripts/sync-assets.ts`를 통해 `npm run assets:sync` 1회 실행으로 모든 에셋 자동 업로드 및 검증
* **HTTPS 기본 적용**: Mixed Content 경고 및 308 Permanent Redirect 지연을 방지하기 위해 `https://s3.devfor.link`를 표준 공개 엔드포인트로 설정
* **Public Read 정책 자동화**: MinIO 버킷 `spacebook`의 `rooms/*` 및 `hero/*` 경로에 익명 GET 허용 정책 반영
* **클라이언트 2단계 방어적 폴백 (Zero Broken Image)**:
  1. 원본 이미지 실패 시: `/spacebook-demo-room.png`로 1차 폴백
  2. 데모 이미지마저 네트워크 에러 발생 시: `imgSrc = null` 처리하여 브라우저 엑박 없이 접근성 높은 `role="img"` DOM 플레이스홀더(`사진 준비 중`)로 graceful 전환
  3. `useEffect`를 통해 룸 선택/필터 전환 시 prop 변경 동기화 보장

---

## 3. 데이터베이스 및 시드 메타데이터 동기화

기존 레거시 이관 및 시드 데이터 중 `size_m2: 0` 또는 `photo_url: null`이었던 지점별 룸 데이터를 실제 스펙으로 안전하게 보강(비파괴적 백필):
* **강남점 (spacebook-seed-gangnam)**:
  * A룸: 6인 / 22㎡ / 15,000원/h / `meeting-room-a.jpg` / Wi-Fi, 프로젝터, 화이트보드
  * B룸: 10인 / 45㎡ / 25,000원/h / `seminar-room-b.jpg` / Wi-Fi, TV, 스피커, 커피머신
* **잠실점 (legacy-jamsil)**:
  * A룸: 4인 / 18㎡ / 10,000원/h / `focus-room.jpg` / Wi-Fi, 화이트보드, 커피머신
  * B룸: 8인 / 36㎡ / 18,000원/h / `seminar-room-b.jpg` / Wi-Fi, 프로젝터, 스피커
* **홍대점 (legacy-hongdae)**:
  * 회의실1: 6인 / 28㎡ / 12,000원/h / `studio-room.jpg` / Wi-Fi, 스피커, 커피머신
  * 회의실2: 8인 / 38㎡ / 20,000원/h / `meeting-room-a.jpg` / Wi-Fi, 프로젝터, 화이트보드, TV

---

## 4. 검증 결과

* `tests/demo-image.test.ts`: 모든 룸 및 히어로 이미지 파일 존재, JPEG 매직 넘버, 50KB 이상 검증 통과
* `tests/sync-assets.test.ts`: S3 에셋 맵 정의, 로컬 파일 바이너리 무결성 검증 통과
* `tests/landing-page.test.tsx`: 외부 placeholder 제거 및 `/spacebook-hero.jpg` 렌더링 검증 통과
* `tests/room-card.test.tsx`:
  - 1차 실패 시 `/spacebook-demo-room.png` 전환 테스트 통과 (jsdom + fireEvent)
  - 2차 실패 시 엑박 없이 '사진 준비 중' 텍스트 플레이스홀더 전환 테스트 통과
  - `room.photoUrl` 변경 시 상태 동기화 테스트 통과
* 전체 Vitest 테스트 34개 파일, 372개 테스트 케이스 전원 정상 통과 (Green)
