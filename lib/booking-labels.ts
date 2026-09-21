import type { BookingStatus } from "@/db/schema";

/** Korean labels shared by the admin table, CSV export, and lookup cards. */
export const BOOKING_STATUS_LABEL: Record<BookingStatus, string> = {
  confirmed: "예약 확정",
  in_use: "이용 중",
  cancelled: "취소됨",
  blocked: "차단됨",
};

const KST = 9 * 3600_000;

/** `YYYY-MM-DD HH:mm` in Asia/Seoul — matches what the table displays. */
export function formatKst(d: Date): string {
  const k = new Date(d.getTime() + KST);
  const p = (n: number) => String(n).padStart(2, "0");
  return (
    `${k.getUTCFullYear()}-${p(k.getUTCMonth() + 1)}-${p(k.getUTCDate())}` +
    ` ${p(k.getUTCHours())}:${p(k.getUTCMinutes())}`
  );
}
