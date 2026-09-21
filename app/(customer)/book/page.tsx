import Link from "next/link";
import { asc, eq, and, lt, gt, ne, inArray } from "drizzle-orm";
import { createDb, schema } from "@/db";
import { RoomCard, type RoomAvailability } from "@/components/room-card";

export const dynamic = "force-dynamic";

function availabilityOf(
  statuses: { status: string }[],
): RoomAvailability {
  if (statuses.some((b) => b.status === "blocked")) return "blocked";
  if (statuses.some((b) => b.status === "in_use")) return "in_use";
  if (statuses.some((b) => b.status === "confirmed")) return "booked";
  return "available";
}

export default async function BookPage({
  searchParams,
}: {
  searchParams: Promise<{ branch?: string }>;
}) {
  const db = createDb();
  const branches = await db
    .select()
    .from(schema.branches)
    .orderBy(asc(schema.branches.createdAt));

  const { branch: branchParam } = await searchParams;
  const branch =
    branches.find((b) => b.id === branchParam) ?? branches[0];
  const showBranchChips = branches.length > 1;

  const rooms = branch
    ? await db
        .select()
        .from(schema.rooms)
        .where(eq(schema.rooms.branchId, branch.id))
        .orderBy(asc(schema.rooms.name))
    : [];

  // availability = bookings overlapping "now" (excl. cancelled)
  const now = new Date();
  const roomIds = rooms.map((r) => r.id);
  const activeBookings = roomIds.length
    ? await db
        .select({
          roomId: schema.slotBookings.roomId,
          status: schema.slotBookings.status,
        })
        .from(schema.slotBookings)
        .where(
          and(
            inArray(schema.slotBookings.roomId, roomIds),
            lt(schema.slotBookings.startAt, now),
            gt(schema.slotBookings.endAt, now),
            ne(schema.slotBookings.status, "cancelled"),
          ),
        )
    : [];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[22px] font-semibold text-ink">공간 예약</h1>
        <p className="mt-1 text-[14px] text-muted">
          {branch ? `${branch.name}의 룸을 선택하세요.` : "지점을 선택하세요."}
        </p>
      </div>

      {showBranchChips && (
        <div
          role="group"
          aria-label="지점 선택"
          className="flex gap-2 overflow-x-auto pb-1"
        >
          {branches.map((b) => {
            const on = b.id === branch?.id;
            return (
              <Link
                key={b.id}
                href={`/book?branch=${b.id}`}
                aria-pressed={on}
                className={`shrink-0 rounded-chip border px-4 py-2 text-[13px] font-medium transition-colors ${
                  on
                    ? "border-accent bg-accent-soft text-accent"
                    : "border-border bg-surface text-muted hover:text-ink"
                }`}
              >
                {b.name}
              </Link>
            );
          })}
        </div>
      )}

      <ul role="list" aria-label="예약 가능한 룸" className="space-y-4">
        {rooms.map((r) => (
          <li key={r.id}>
            <RoomCard
              room={{
                id: r.id,
                name: r.name,
                capacity: r.capacity,
                sizeM2: r.sizeM2,
                hourlyPrice: r.hourlyPrice,
                photoUrl: r.photoUrl,
                amenities: r.amenities,
                availability: availabilityOf(
                  activeBookings.filter((b) => b.roomId === r.id),
                ),
              }}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
