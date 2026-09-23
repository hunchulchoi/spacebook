import Link from "next/link";
import { asc, eq, and, lte, gt, ne, inArray } from "drizzle-orm";
import { createDb, schema } from "@/db";
import { type RoomAvailability } from "@/components/room-card";
import { BookRoomCatalog } from "@/components/book-room-catalog";
import { BookEntryHeader } from "@/components/book-entry-header";
import { KakaoBranchMap, type BranchMapItem } from "@/components/kakao-branch-map";
import { formatBranchKoreanName } from "@/lib/branches";

export const dynamic = "force-dynamic";

export function availabilityOf(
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
  searchParams: Promise<{ branch?: string; room?: string }>;
}) {
  const db = createDb();
  const branches = await db
    .select()
    .from(schema.branches)
    .orderBy(asc(schema.branches.createdAt));

  const allRooms = await db
    .select({ branchId: schema.rooms.branchId })
    .from(schema.rooms);
  const roomCounts = new Map<string, number>();
  for (const r of allRooms) {
    roomCounts.set(r.branchId, (roomCounts.get(r.branchId) ?? 0) + 1);
  }

  const { branch: branchParam, room: roomParam } = await searchParams;
  const branch =
    branches.find((b) => b.id === branchParam) ?? branches[0];
  const showBranchChips = branches.length > 1;

  const branchKoreanName = branch ? formatBranchKoreanName(branch.name) : "";

  const mapBranches: BranchMapItem[] = branches.map((b) => ({
    id: b.id,
    name: formatBranchKoreanName(b.name),
    address: b.address,
    phone: b.phone,
    latitude: b.latitude,
    longitude: b.longitude,
    roomCount: roomCounts.get(b.id) ?? 0,
  }));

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
            lte(schema.slotBookings.startAt, now),
            gt(schema.slotBookings.endAt, now),
            ne(schema.slotBookings.status, "cancelled"),
          ),
        )
    : [];

  return (
    <div className="space-y-6">
      <BookEntryHeader
        title="공간 예약"
        subtitle={
          branch ? `${branchKoreanName}의 룸을 선택하세요.` : "지점을 선택하세요."
        }
      />

      {branches.length > 0 && (
        <KakaoBranchMap
          branches={mapBranches}
          selectedBranchId={branch?.id}
          kakaoJsKey={
            process.env.KAKAO_JS_KEY || process.env.NEXT_PUBLIC_KAKAO_JS_KEY
          }
        />
      )}

      {showBranchChips && (
        <div
          role="group"
          aria-label="지점 선택"
          className="flex gap-2 overflow-x-auto pb-1"
        >
          {branches.map((b) => {
            const on = b.id === branch?.id;
            const kName = formatBranchKoreanName(b.name);
            return (
              <Link
                key={b.id}
                href={`/book?branch=${b.id}`}
                aria-current={on ? "true" : undefined}
                className={`flex min-h-[44px] shrink-0 items-center rounded-chip border px-4 py-2 text-[13px] font-medium transition-all duration-300 [transition-timing-function:cubic-bezier(0.16,1,0.3,1)] hover:scale-[1.02] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 ${
                  on
                    ? "border-accent bg-accent-soft text-accent"
                    : "border-border bg-surface text-muted hover:text-ink"
                }`}
              >
                {kName}
              </Link>
            );
          })}
        </div>
      )}

      {rooms.length === 0 ? (
        <p className="break-keep rounded-card border border-border bg-surface p-6 text-center text-[14px] text-muted">
          {branch
            ? "이 지점에 등록된 룸이 없습니다."
            : "등록된 지점이 없습니다."}
        </p>
      ) : (
        <BookRoomCatalog
          branchName={branchKoreanName}
          initialSelectedRoomId={roomParam}
          rooms={rooms.map((r) => ({
            id: r.id,
            name: r.name,
            capacity: r.capacity,
            sizeM2: r.sizeM2,
            hourlyPrice: r.hourlyPrice,
            extraPersonFeeHourly: r.extraPersonFeeHourly,
            openHour: branch?.openHour ?? 9,
            closeHour: branch?.closeHour ?? 22,
            photoUrl: r.photoUrl,
            amenities: r.amenities,
            bufferMinutes: r.bufferMinutes,
            availability: availabilityOf(
              activeBookings.filter((b) => b.roomId === r.id),
            ),
          }))}
        />
      )}
    </div>
  );
}
