import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { createDb, schema } from "@/db";

export const dynamic = "force-dynamic";

export default async function RoomBookingPage({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const { roomId } = await params;
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      roomId,
    )
  ) {
    notFound();
  }
  const db = createDb();
  const [room] = await db
    .select()
    .from(schema.rooms)
    .where(eq(schema.rooms.id, roomId));

  if (!room) notFound();

  return (
    <div className="rounded-card border border-border bg-surface p-6 shadow-card">
      <h1 className="text-[22px] font-semibold text-ink">{room.name}</h1>
      <p className="mt-1 text-[14px] text-muted">
        최대 {room.capacity}명 · {room.hourlyPrice.toLocaleString("ko-KR")}
        원/시간
      </p>
      <p className="mt-4 text-[14px] text-muted">
        시간 선택 단계는 M2 다음 이슈에서 구현됩니다.
      </p>
    </div>
  );
}
