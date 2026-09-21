import { PACKAGES, type PackageKey } from "@/lib/slots";

/**
 * Booking fee model (docs/07-mobile-booking-ux Step 3) — shared by the
 * booking step (client), the checkout page (server), and
 * create/move booking writes so the displayed total always equals
 * the stored totalPrice.
 *
 * - rentalFee      = hourly: round(hours × hourlyPrice)
 *                    package: flat PACKAGE_PRICE (day ₩120,000 /
 *                    overnight ₩150,000)
 * - extraPersonFee = max(0, party − min(BASE_HEADCOUNT, capacity))
 *                    × hours × room.extraPersonFeeHourly (₩5,000 기본)
 *                    — packages use their fixed duration as hours
 * - deposit        = flat ₩30,000, refundable after checkout inspection
 * - total          = rentalFee + extraPersonFee + deposit
 * - perPerson      = round(total / party) — display share, 원 단위 반올림
 */
export const BASE_HEADCOUNT = 4;
export const DEPOSIT_KRW = 30_000;
export const PACKAGE_PRICE: Record<PackageKey, number> = {
  day: 120_000,
  overnight: 150_000,
};

export type PriceMode = "hourly" | PackageKey;

export interface FeeBreakdown {
  rentalFee: number;
  extraPersonFee: number;
  deposit: number;
  total: number;
  perPerson: number;
}

/** Package duration in hours (drives the extra-person fee). */
export function packageHours(key: PackageKey): number {
  const p = PACKAGES[key];
  return p.daySpan * 24 + p.endHour - p.startHour;
}

export function feeBreakdown(input: {
  hours: number;
  hourlyPrice: number;
  partySize: number;
  mode?: PriceMode;
  capacity?: number;
  extraFeePerHour?: number;
}): FeeBreakdown {
  const mode = input.mode ?? "hourly";
  const hours =
    mode === "hourly" ? input.hours : packageHours(mode as PackageKey);
  const rentalFee =
    mode === "hourly"
      ? Math.round(input.hours * input.hourlyPrice)
      : PACKAGE_PRICE[mode as PackageKey];
  const base = Math.min(BASE_HEADCOUNT, input.capacity ?? BASE_HEADCOUNT);
  const extra = Math.max(0, input.partySize - base);
  const extraPersonFee = Math.round(
    extra * hours * (input.extraFeePerHour ?? 5_000),
  );
  const total = rentalFee + extraPersonFee + DEPOSIT_KRW;
  const perPerson = Math.round(total / Math.max(1, input.partySize));
  return {
    rentalFee,
    extraPersonFee,
    deposit: DEPOSIT_KRW,
    total,
    perPerson,
  };
}

/**
 * Marginal 1h extension charge (issue #25) — same per-hour model as
 * feeBreakdown (base headcount = min(4, capacity), per-person extra fee),
 * but no deposit re-charge: the existing deposit already covers the stay.
 */
export function extensionFee(input: {
  hourlyPrice: number;
  extraPersonFeeHourly?: number | null;
  partySize?: number;
  capacity?: number;
}): number {
  const base = Math.min(BASE_HEADCOUNT, input.capacity ?? BASE_HEADCOUNT);
  const extra = Math.max(0, (input.partySize ?? 1) - base);
  return (
    input.hourlyPrice + extra * (input.extraPersonFeeHourly ?? 5_000)
  );
}

const KST = 9 * 3600_000;
const DAY = 24 * 3600_000;

/**
 * Whether `start`/`end` exactly match package `key`'s fixed interval on
 * the KST day containing `start` — server-side check so a package price
 * can't be claimed for arbitrary times.
 */
export function matchesPackageInterval(
  key: PackageKey,
  start: Date,
  end: Date,
): boolean {
  const p = PACKAGES[key];
  const kstDayUtc =
    Math.floor((start.getTime() + KST) / DAY) * DAY - KST;
  const ps = kstDayUtc + p.startHour * 3600_000;
  const pe = kstDayUtc + (p.daySpan * 24 + p.endHour) * 3600_000;
  return start.getTime() === ps && end.getTime() === pe;
}
