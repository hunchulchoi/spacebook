import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { createDb, schema } from "@/db";
import { CheckoutForm } from "@/components/checkout-form";
import { priceForSelection } from "@/lib/slots";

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
  const s = Date.parse(start);
  const e = Date.parse(end);
  if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) notFound();
  if (!Number.isInteger(party) || party < 1) notFound();

  const db = createDb();
  const [room] = await db
    .select()
    .from(schema.rooms)
    .where(eq(schema.rooms.id, roomId))
    .limit(1);
  if (!room || party > room.capacity) notFound();

  const totalPrice = priceForSelection(
    { start: new Date(s), end: new Date(e) },
    room.hourlyPrice,
  );

  return (
    <CheckoutForm
      roomId={room.id}
      roomName={room.name}
      startAt={new Date(s).toISOString()}
      endAt={new Date(e).toISOString()}
      partySize={party}
      totalPrice={totalPrice}
    />
  );
}
