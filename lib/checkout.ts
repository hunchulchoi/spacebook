export interface CheckoutInput {
  roomId: string;
  startAt: string; // ISO
  endAt: string; // ISO
  partySize: number;
  name: string;
  phone: string;
  idempotencyKey: string;
  /** "hourly" (default) or a package key — packages are flat-priced. */
  mode?: string;
}

export interface CheckoutErrors {
  name?: string;
  phone?: string;
  time?: string;
  party?: string;
  request?: string;
  idempotency?: string;
}

// normalized digits only: 01x + 7-8 digits
const PHONE_RE = /^01[0-9]\d{7,8}$/;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function normalizePhone(phone: string): string {
  return phone.replace(/[^0-9]/g, "");
}

export interface CheckoutOpts {
  /** min duration for hourly bookings; default 2h per spec */
  minHoursMs?: number;
}

/** Returns null when input is valid. */
export function validateCheckout(
  input: CheckoutInput,
  opts: CheckoutOpts = {},
): CheckoutErrors | null {
  const errors: CheckoutErrors = {};
  if (!input.name || input.name.trim().length < 2) {
    errors.name = "이름을 2자 이상 입력하세요";
  }
  if (!PHONE_RE.test(normalizePhone(input.phone))) {
    errors.phone = "휴대폰 번호 형식이 올바르지 않습니다";
  }
  const s = Date.parse(input.startAt);
  const e = Date.parse(input.endAt);
  if (
    !Number.isFinite(s) ||
    !Number.isFinite(e) ||
    e <= s ||
    // slots are 30-min aligned
    s % (30 * 60_000) !== 0 ||
    e % (30 * 60_000) !== 0 ||
    // overnight package = 13h; cap total duration at 24h
    e - s > 24 * 3600_000
  ) {
    errors.time = "예약 시간이 올바르지 않습니다";
  }
  // spec: minimum 2 hours for hourly bookings (packages are exempt —
  // they carry fixed intervals validated by matchesPackageInterval).
  // Admin creates may set a lower floor via opts.minHoursMs.
  const isHourly = input.mode === undefined || input.mode === "hourly";
  const minMs = opts.minHoursMs ?? 2 * 3600_000;
  if (
    isHourly &&
    Number.isFinite(s) &&
    Number.isFinite(e) &&
    e - s > 0 &&
    e - s < minMs
  ) {
    errors.time = `최소 ${minMs / 3600_000}시간부터 예약할 수 있습니다`;
  }
  // an in-progress slot is still bookable (matches slot-chip rule: disabled
  // only when the slot has fully ended)
  if (Number.isFinite(e) && e <= Date.now()) {
    errors.time = "지난 시간은 예약할 수 없습니다";
  }
  if (!UUID_RE.test(input.idempotencyKey)) {
    errors.idempotency = "잘못된 예약 요청입니다";
  }
  if (
    !Number.isInteger(input.partySize) ||
    input.partySize < 1 ||
    input.partySize > 100
  ) {
    errors.party = "인원이 올바르지 않습니다";
  }
  if (!UUID_RE.test(input.roomId)) {
    errors.request = "잘못된 예약 요청입니다";
  }
  if (
    input.mode !== undefined &&
    input.mode !== "hourly" &&
    input.mode !== "day" &&
    input.mode !== "overnight"
  ) {
    errors.request = "잘못된 예약 요청입니다";
  }
  return Object.keys(errors).length ? errors : null;
}
