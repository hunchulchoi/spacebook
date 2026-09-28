import { asc, and, lt, gt, ne, inArray } from "drizzle-orm";
import { notFound } from "next/navigation";
import { createDb, schema } from "@/db";
import {
  BranchExplorer,
  type ExplorerBranch,
} from "@/components/branch-explorer";
import { type CatalogRoomItem } from "@/components/book-room-catalog";
import {
  assignBranchSlugs,
  findBranchBySlug,
  formatBranchKoreanName,
} from "@/lib/branches";
import { availabilityOf, kstDayStarts } from "@/lib/availability";
import { remainingFreeRunMs } from "@/lib/room-search";

export const dynamic = "force-dynamic";

export default async function BranchPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ room?: string }>;
}) {
  const db = createDb();
  const [{ slug }, { room: roomParam }] = await Promise.all([
    params,
    searchParams,
  ]);

  const branches = await db
    .select()
    .from(schema.branches)
    .orderBy(asc(schema.branches.createdAt));

  // Collision-free slugs assigned in branch order (강남 vs 강남점 etc.)
  const slugMap = assignBranchSlugs(branches);
  const slugById = (id: string) => slugMap.get(id) ?? "";

  let decodedSlug = slug;
  try {
    decodedSlug = decodeURIComponent(slug);
  } catch {
    // keep raw value
  }
  const targetSlug = decodedSlug.trim().toLowerCase();
  // "all" = 전체 지점 뷰 — the default landing from /book
  const allMode = targetSlug === "all";
  const branch = allMode
    ? undefined
    : (branches.find((b) => slugById(b.id).toLowerCase() === targetSlug) ??
      findBranchBySlug(branches, decodedSlug));
  if (!allMode && !branch) notFound();

  // Fetch every room + current availability up front so the client explorer
  // can switch branches instantly without a server round-trip (SPA-style).
  const allRooms = await db
    .select()
    .from(schema.rooms)
    .orderBy(asc(schema.rooms.name));

  const roomCounts = new Map<string, number>();
  for (const r of allRooms) {
    roomCounts.set(r.branchId, (roomCounts.get(r.branchId) ?? 0) + 1);
  }

  const now = new Date();
  // badge horizon = rest of today + tomorrow's full window, so +48h
  // also covers overnight tails (issue #50)
  const dayStartMs = kstDayStarts(now, 1)[0];
  const dayEndMs = dayStartMs + 48 * 3600_000;
  const roomIds = allRooms.map((r) => r.id);
  const dayBookings = roomIds.length
    ? await db
        .select({
          roomId: schema.slotBookings.roomId,
          status: schema.slotBookings.status,
          startAt: schema.slotBookings.startAt,
          endAt: schema.slotBookings.endAt,
        })
        .from(schema.slotBookings)
        .where(
          and(
            inArray(schema.slotBookings.roomId, roomIds),
            lt(schema.slotBookings.startAt, new Date(dayEndMs)),
            gt(schema.slotBookings.endAt, new Date(dayStartMs)),
            ne(schema.slotBookings.status, "cancelled"),
          ),
        )
    : [];

  const openHoursByBranch = new Map(
    branches.map((b) => [b.id, { open: b.openHour, close: b.closeHour }]),
  );
  const branchNameById = new Map(branches.map((b) => [b.id, b.name]));

  const roomsByBranch: Record<string, CatalogRoomItem[]> = {};
  for (const r of allRooms) {
    const hours = openHoursByBranch.get(r.branchId);
    (roomsByBranch[r.branchId] ??= []).push({
      id: r.id,
      name: r.name,
      capacity: r.capacity,
      sizeM2: r.sizeM2,
      hourlyPrice: r.hourlyPrice,
      extraPersonFeeHourly: r.extraPersonFeeHourly,
      openHour: hours?.open ?? 9,
      closeHour: hours?.close ?? 22,
      photoUrl: r.photoUrl,
      photoUrls: r.photoUrls,
      amenities: r.amenities,
      bufferMinutes: r.bufferMinutes,
      branchName: formatBranchKoreanName(
        branchNameById.get(r.branchId) ?? "",
      ),
      availability: availabilityOf(
        dayBookings.filter(
          (b) =>
            b.roomId === r.id &&
            b.startAt.getTime() <= now.getTime() &&
            b.endAt.getTime() > now.getTime(),
        ),
        // 오늘 남은 공실이 없어도 내일 예약이 가능하면 "예약 가능" —
        // 마감 후 전 룸이 "예약 완료"로 보이는 걸 막는다
        [dayStartMs, dayStartMs + 24 * 3600_000].some((d) =>
          remainingFreeRunMs({
            dayStartMs: d,
            openHour: hours?.open ?? 9,
            closeHour: hours?.close ?? 22,
            nowMs: now.getTime(),
            bookings: dayBookings
              .filter((b) => b.roomId === r.id)
              .map((b) => ({
                start: b.startAt.getTime(),
                end: b.endAt.getTime(),
                status: b.status,
              })),
            bufferMin: r.bufferMinutes ?? 0,
          }),
        ),
      ),
    });
  }

  const explorerBranches: ExplorerBranch[] = branches.map((b) => ({
    id: b.id,
    name: b.name,
    slug: slugById(b.id),
    address: b.address,
    phone: b.phone,
    latitude: b.latitude,
    longitude: b.longitude,
    roomCount: roomCounts.get(b.id) ?? 0,
  }));

  return (
    <BranchExplorer
      branches={explorerBranches}
      roomsByBranch={roomsByBranch}
      initialBranchId={allMode ? "all" : branch!.id}
      initialRoomId={roomParam}
      kakaoJsKey={
        process.env.KAKAO_JS_KEY || process.env.NEXT_PUBLIC_KAKAO_JS_KEY
      }
    />
  );
}
