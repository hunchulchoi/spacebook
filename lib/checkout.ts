export interface CheckoutInput {
  roomId: string;
  startAt: string; // ISO
  endAt: string; // ISO
  partySize: number;
  name: string;
  phone: string;
  idempotencyKey: string;
}

export interface CheckoutErrors {
  name?: string;
  phone?: string;
  time?: string;
  party?: string;
}

const PHONE_RE = /^01[0-9]-?\d{3,4}-?\d{4}$/;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function normalizePhone(phone: string): string {
  return phone.replace(/[^0-9]/g, "");
}

/** Returns null when input is valid. */
export function validateCheckout(input: CheckoutInput): CheckoutErrors | null {
  const errors: CheckoutErrors = {};
  if (!input.name || input.name.trim().length < 2) {
    errors.name = "이름을 2자 이상 입력하세요";
  }
  if (!PHONE_RE.test(input.phone.trim())) {
    errors.phone = "휴대폰 번호 형식이 올바르지 않습니다";
  }
  const s = Date.parse(input.startAt);
  const e = Date.parse(input.endAt);
  if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) {
    errors.time = "예약 시간이 올바르지 않습니다";
  }
  if (
    !Number.isInteger(input.partySize) ||
    input.partySize < 1 ||
    input.partySize > 100
  ) {
    errors.party = "인원이 올바르지 않습니다";
  }
  if (!UUID_RE.test(input.roomId)) {
    errors.time = "잘못된 예약 요청입니다";
  }
  return Object.keys(errors).length ? errors : null;
}
