import { createDb } from "@/db";
import {
  parseBookingFilters,
  fetchBookingRows,
  bookingsToCsv,
  csvFilename,
} from "@/lib/admin-bookings";

export const dynamic = "force-dynamic";

/**
 * CSV export of the visible bookings list — runs the same query as
 * /admin/bookings with the same search params, so rows always match.
 * BOM prefix keeps Excel from mangling UTF-8 Korean cells.
 * Files are streamed to the client; nothing is persisted to MinIO.
 */
export async function GET(req: Request) {
  const sp = Object.fromEntries(new URL(req.url).searchParams.entries());
  const rows = await fetchBookingRows(createDb(), parseBookingFilters(sp));
  const csv = "\uFEFF" + bookingsToCsv(rows);

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${csvFilename()}"`,
      "Cache-Control": "no-store",
    },
  });
}
