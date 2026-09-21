# 벤치마킹 분석 & 현대적 공간대여 UX·데이터 모델

> **프로젝트**: 공간대여 예약 홈페이지 리뉴얼 (위시켓 158456)  
> **기준 시점**: 2025 ~ 2026년 모던 공간대여 플랫폼 표준  
> **벤치마킹 대상**: 스페이스클라우드(SpaceCloud), 아워플레이스(Hourplace), 피어스페이스(Peerspace), 네이버 예약

---

## 1. 동종업계 선도 플랫폼 벤치마킹 분석

| 플랫폼 | 핵심 특징 | 장점 및 벤치마킹 포인트 | 본 프로젝트 도입 방향 |
| :--- | :--- | :--- | :--- |
| **스페이스클라우드** (국내 1위) | • 시간제(96%) vs 패키지(데이/올나잇) 듀얼 예약<br>• 바로결제(즉시 확정) 필터<br>• 최소 대여시간(2~3시간) 룰 | • 모바일 최적화 시간 칩 선택 UX<br>• 이용 목적별(연습/파티/회의) 패키지 단위 간편 결제 | **[시간제 / 패키지] 듀얼 탭 토글**, **최소 대여시간(2시간) 자동 보정** 및 칩 선택기 채택 |
| **아워플레이스** (촬영/스튜디오 1위) | • 상세 시설/기자재 메타데이터 제공<br>• 입실 전 도어락/출입 안내 자동 발송<br>• 엄격한 취소/환불 단계별 규정 | • 예약 확정 후 무인 출입(도어락 PIN) 안내 연동<br>• 공간 상세 스펙(평수, 채광, 구비 장비) 직관적 시각화 | **무인 운영 출입증(입실 30분 전 PIN 공개)** 및 **공간 시설 칩(태그)** 모델 도입 |
| **Peerspace** (글로벌 표준) | • 인원별/시간대별 실시간 요금 브레이크다운<br>• 게스트 체크아웃(비회원 즉시 결제)<br>• 청소/원상복구 보증금 정책 | • 결제 화면에서 기준 인원 초과금 투명 산정<br>• 회원가입 허들 없는 3단계 초간편 예약 | **기준 인원 초과금 실시간 계산기** 및 **게스트 체크아웃(이름+전화번호)** 채택 |
| **네이버 예약** (국내 예약 표준) | • 당일 잔여 슬롯 퀵 픽(Quick Pick)<br>• 카카오 알림톡/네이버 알림 자동 트리거<br>• 시각적 취소 환불 안내 | • 복잡한 과정 없는 원터치 예약<br>• 예약 번호 + 전화번호로 원클릭 내역 조회 | **시각적 환불 타임라인 게이지** 및 **비회원 1초 간편 조회** 채택 |

---

## 2. 배제한 레거시/구형 UX (Strictly Excluded)

> 구형 솔루션이나 오래된 웹사이트의 관행을 철저히 배제하여 전환율을 극대화합니다.

* ❌ **연/월/일/시/분 드롭다운 셀렉트박스 다중 클릭**: 90년대 관공서식 `<select>` 태그 배제. 모바일 터치 친화적 슬라이딩 날짜 칩 및 시간 칩으로 대체.
* ❌ **시간 선택 시 화면 깜빡임/전체 새로고침**: 페이지 리로드 없이 클라이언트 상태(React/Next.js)에서 슬롯 즉시 반응.
* ❌ **예약 전 강제 회원가입 및 과도한 개인정보 요구**: 주소, 주민번호, 성별 등 불필요한 입력 폼 전면 배제. 게스트는 `성명 + 휴대폰 번호` 2개 필드만으로 3초 만에 완료.
* ❌ **브라우저 기본 경고창 (`window.alert`, `window.confirm`)**: 모바일 브라우저 렌더링을 깨뜨리고 흐름을 끊는 네이티브 팝업 금지. 세련된 인앱 Toast 및 Modal 컴포넌트만 사용.
* ❌ **조잡한 비주얼 & 눈이 피로한 다크모드/네온 컬러**: 과도한 그라디언트나 무거운 스큐어모피즘 배제. 절제된 웜 뉴트럴 캔버스(Warm Ops) 기반 단일 Teal 액센트 유지.
* ❌ **스크롤 10장에 달하는 텍스트 약관 나열**: 고객이 읽지 않고 분쟁이 발생하는 텍스트 약관 대신, 단계별 타임라인 인디케이터로 시각화.

---

## 3. 신규 도입 핵심 모던 UX 사양

### ① [시간제 vs 패키지] 듀얼 예약 모드 셀렉터
* **시간 단위 예약 (Hourly)**: 1시간 단위 슬롯 칩 선택. 최소 이용 시간(예: 2시간) 미달 시 인라인 툴팁 안내 및 다음 슬롯 자동 선택 제안.
* **패키지 단위 예약 (Package)**: 호스트가 설정한 인기 타임 블록 원탭 선택.
  * `[주간 데이 패키지]` (10:00 ~ 17:00 / 7시간 정액)
  * `[야간 올나잇 패키지]` (19:00 ~ 익일 08:00 / 13시간 정액)
  * `[숏 패키지 / 미팅룸 3시간]` (오전/오후 블록)

### ② 모바일 연속 시간 칩 & 터치 제스처
* 가로 스크롤 날짜 칩 (`오늘`, `내일`, `9.22 (화)`...)
* 슬롯 상태의 직관적 시각 구분:
  * `예약 가능`: 화이트 서피스 + 보더
  * `선택됨`: 웜 옵스 Teal (#0F766E) + 반전 텍스트
  * `선택 범위 내`: 소프트 Teal (#CCFBF1)
  * `예약 마감 / 청소 중`: 음영 처리 및 클릭 비활성화 (#E7E5E4)

### ③ 실시간 인원 & 요금 브레이크다운 계산기
* 공간별 **기준 인원 (Base Capacity)** 및 **최대 인원 (Max Capacity)** 명시.
* 모바일 스티키 하단 바에서 `인원 카운터 (+ / -)` 변경 시:
  * `기본 대여료 (시간/패키지 단가 × 시간)`
  * `초과 인원 요금 (초과 N명 × 시간 × 초과 단가)`
  * `시설/청소 보증금 (퇴실 점검 후 자동 반환 안내)`
  * `최종 결제 금액`이 실시간으로 100% 투명하게 산출.

### ④ 공간 상세 스펙 & 편의시설 칩 (Amenities Badge)
* 이용 목적에 따른 직관적 태그:
  * `👥 권장 4인 / 최대 8인` · `📐 36㎡ (11평)`
  * `📶 초고속 기가 Wi-Fi` · `📽️ 4K 빔프로젝터 & 100인치 스크린`
  * `🎹 야마하 전자피아노` · `🔇 방음 도어 & 흡음 마감`
  * `❄️ 냉난방기` · `🚻 층내 전용 화장실` · `🚗 건물 내 무료 주차`

### ⑤ 무인 운영 스마트 출입증 (Access Pass UX)
* 서울 7개 지점의 효율적인 무인 운영을 위한 안전한 도어락 안내:
  * **예약 확정 즉시**: 지점 위치, 상세 오시는 길, 주차 팁 안내
  * **입실 30분 전**: 예약 확인 페이지 및 카카오 알림톡으로 **[도어락 임시 비밀번호 4~6자리]** 보안 해제 및 활성화
  * **퇴실 15분 전**: 분리수거, 전열기기 OFF, 도어락 잠금 체크리스트 안내 푸시

### ⑥ 시각적 환불 규정 타임라인 (Visual Refund Timeline)
* 텍스트 대신 직관적인 진행형 바(Bar) 제공:
  ```text
  [결제완료] ──── [이용 8일 전: 100% 환불] ──── [3일 전: 50% 환불] ──── [2일 전~당일: 환불 불가]
                               ▲
                      (현재 시점: 100% 환불 가능)
  ```

### ⑦ 비회원 1초 간편 예약 조회
* 로그인 없이 홈 상단 [예약 조회] 클릭 → `휴대폰 번호 + 예약번호 6자리` 입력으로 즉시 출입증 열람, 예약 변경/취소 접수.

---

## 4. 운영자(Admin) 핵심 운영 UX 사양

### ① 청소/정비 버퍼 타임 (Turnaround Buffer)
* 고객 예약 사이 `15분 ~ 30분` 정비 시간을 시스템이 자동 차단 슬롯으로 삽입.
* 이전 고객의 퇴실 지연이나 다음 고객의 조기 입실로 인한 트러블 원천 차단.

### ② 원클릭 긴급 슬롯 차단 (Quick Block)
* 설비 수리, 정기 소독, 호스트 지인 사용 시 관리자 타임그리드에서 드래그하여 `[긴급 점검]`, `[청소/환기]`, `[운영 차단]` 원클릭 처리.

### ③ 현장 이용 시간 연장 (Extension)
* 다음 슬롯이 비어 있을 때, 관리자 화면에서 원클릭으로 1~2시간 연장 등록 및 추가 요금 모바일 결제 링크 자동 발송.

---

## 5. PostgreSQL 데이터 모델 추가 스키마

```sql
-- 1. 공간/룸 확장 스펙
ALTER TABLE rooms ADD COLUMN min_booking_hours INTEGER DEFAULT 2;
ALTER TABLE rooms ADD COLUMN turnaround_buffer_minutes INTEGER DEFAULT 15;
ALTER TABLE rooms ADD COLUMN base_capacity INTEGER DEFAULT 4;
ALTER TABLE rooms ADD COLUMN max_capacity INTEGER DEFAULT 8;
ALTER TABLE rooms ADD COLUMN extra_person_fee_hourly INTEGER DEFAULT 5000;
ALTER TABLE rooms ADD COLUMN hourly_rate_weekday INTEGER DEFAULT 20000;
ALTER TABLE rooms ADD COLUMN hourly_rate_weekend INTEGER DEFAULT 25000;
ALTER TABLE rooms ADD COLUMN amenities JSONB DEFAULT '[]'::jsonb;
ALTER TABLE rooms ADD COLUMN area_sqm NUMERIC(5, 2);
ALTER TABLE rooms ADD COLUMN area_pyeong NUMERIC(4, 1);
ALTER TABLE rooms ADD COLUMN access_guide TEXT;
ALTER TABLE rooms ADD COLUMN door_lock_type VARCHAR(30) DEFAULT 'keypad';

-- 2. 패키지 요금제 테이블 (신규)
CREATE TABLE room_packages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id UUID REFERENCES rooms(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL, -- e.g., '올나잇 패키지', '주간 데이 패키지'
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    price INTEGER NOT NULL,
    applicable_days VARCHAR(20) DEFAULT 'all', -- 'weekday', 'weekend', 'all'
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 3. 예약 트랜잭션 확장
ALTER TABLE bookings ADD COLUMN booking_type VARCHAR(20) DEFAULT 'hourly'; -- 'hourly', 'package'
ALTER TABLE bookings ADD COLUMN party_size INTEGER DEFAULT 1;
ALTER TABLE bookings ADD COLUMN base_price INTEGER NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN extra_person_fee INTEGER DEFAULT 0;
ALTER TABLE bookings ADD COLUMN deposit_amount INTEGER DEFAULT 0;
ALTER TABLE bookings ADD COLUMN total_amount INTEGER NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN buffer_start_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE bookings ADD COLUMN buffer_end_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE bookings ADD COLUMN door_lock_pin VARCHAR(20);
ALTER TABLE bookings ADD COLUMN pin_revealed_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE bookings ADD COLUMN guest_lookup_token VARCHAR(32);
ALTER TABLE bookings ADD COLUMN refund_tier_percent INTEGER;

-- 4. 슬롯 수동 차단 테이블 (점검/호스트사용)
CREATE TABLE room_slot_blocks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id UUID REFERENCES rooms(id) ON DELETE CASCADE,
    start_at TIMESTAMP WITH TIME ZONE NOT NULL,
    end_at TIMESTAMP WITH TIME ZONE NOT NULL,
    reason VARCHAR(50) NOT NULL, -- 'maintenance', 'cleaning', 'host_use'
    note TEXT,
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
```
