/**
 * Booking fee model — shared by the booking step (client), the
 * checkout page (server), and create/move booking writes so the
 * displayed total always equals the stored totalPrice.
 *
 * - subtotal   = duration(h) × hourlyPrice, rounded to 원
 * - cleaning   = flat ₩5,000 per booking
 * - service    = 5% of subtotal, rounded to 원
 * - discount   = 10% of subtotal when duration ≥ 7h (day/overnight
 *                packages and any long stay), rounded to 원
 * - total      = subtotal + cleaning + service − discount
 * - perPerson  = round(total / headcount) — display share, 원 단위 반올림
 */
export const CLEANING_FEE_KRW = 5_000;
export const SERVICE_FEE_RATE = 0.05;
export const LONG_STAY_MIN_HOURS = 7;
export const LONG_STAY_DISCOUNT_RATE = 0.1;

export interface FeeBreakdown {
  subtotal: number;
  cleaningFee: number;
  serviceFee: number;
  discount: number;
  total: number;
  perPerson: number;
}

export function feeBreakdown(input: {
  hours: number;
  hourlyPrice: number;
  partySize: number;
}): FeeBreakdown {
  const subtotal = Math.round(input.hours * input.hourlyPrice);
  const serviceFee = Math.round(subtotal * SERVICE_FEE_RATE);
  const discount =
    input.hours >= LONG_STAY_MIN_HOURS
      ? Math.round(subtotal * LONG_STAY_DISCOUNT_RATE)
      : 0;
  const total = subtotal + CLEANING_FEE_KRW + serviceFee - discount;
  const perPerson = Math.round(total / Math.max(1, input.partySize));
  return {
    subtotal,
    cleaningFee: CLEANING_FEE_KRW,
    serviceFee,
    discount,
    total,
    perPerson,
  };
}
