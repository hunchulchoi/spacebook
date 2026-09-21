import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { createDb, schema } from "@/db";
import { CheckoutForm } from "@/components/checkout-form";
import {
  feeBreakdown,
  matchesPackageInterval,
  type PriceMode,
} from "@/lib/pricing";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function CheckoutPage({
  params,
  searchParams,
}: {
  params: Promise<{ roomId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { roomId } = await params;
  const sp = await searchParams;
  if (!UUID_RE.test(roomId)) notFound();

  const start = typeof sp.start === "string" ? sp.start : "";
  const end = typeof sp.end === "string" ? sp.end : "";
  const party = Number(typeof sp.party === "string" ? sp.party : "");
  const rawMode = typeof sp.mode === "string" ? sp.mode : "hourly";
  if (rawMode !== "hourly" && rawMode !== "day" && rawMode !== "overnight") {
    notFound();
  }
  const mode = rawMode as PriceMode;
  const s = Date.parse(start);
  const e = Date.parse(end);
  // same slot rules validateCheckout enforces at submit — reject early
  if (
    !Number.isFinite(s) ||
    !Number.isFinite(e) ||
    e <= s ||
    s % (30 * 60_000) !== 0 ||
    e % (30 * 60_000) !== 0 ||
    e - s > 24 * 3600_000 ||
    // customer-facing 2h minimum — same rule validateCheckout enforces
    (mode === "hourly" && e - s < 2 * 3600_000)
  ) {
    notFound();
  }
  if (!Number.isInteger(party) || party < 1) notFound();

  const db = createDb();
  const [room] = await db
    .select()
    .from(schema.rooms)
    .where(eq(schema.rooms.id, roomId))
    .limit(1);
  if (!room || party > room.capacity) notFound();

  // Package flat rates apply only to their exact fixed interval —
  // a client can't claim day/overnight pricing on arbitrary ranges.
  if (
    mode !== "hourly" &&
    !matchesPackageInterval(mode, new Date(s), new Date(e))
  ) {
    notFound();
  }

  // Same fee model the client shows — server recomputes, client
  // total is never trusted.
  const fees = feeBreakdown({
    hours: (e - s) / 3600_000,
    hourlyPrice: room.hourlyPrice,
    partySize: party,
    mode,
    capacity: room.capacity,
    extraFeePerHour: room.extraPersonFeeHourly,
  });

  return (
    <CheckoutForm
      roomId={room.id}
      roomName={room.name}
      startAt={new Date(s).toISOString()}
      endAt={new Date(e).toISOString()}
      partySize={party}
      mode={mode}
      fees={fees}
    />
  );
}
