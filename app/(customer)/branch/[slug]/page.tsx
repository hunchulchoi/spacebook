import { asc, and, lte, gt, ne, inArray } from "drizzle-orm";
import { notFound } from "next/navigation";
import { createDb, schema } from "@/db";
import {
  BranchExplorer,
  type ExplorerBranch,
} from "@/components/branch-explorer";
import { type CatalogRoomItem } from "@/components/book-room-catalog";
import { assignBranchSlugs, findBranchBySlug } from "@/lib/branches";
import { availabilityOf } from "@/lib/availability";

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
  const branch =
    branches.find((b) => slugById(b.id).toLowerCase() === targetSlug) ??
    findBranchBySlug(branches, decodedSlug);
  if (!branch) notFound();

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
  const roomIds = allRooms.map((r) => r.id);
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

  const openHoursByBranch = new Map(
    branches.map((b) => [b.id, { open: b.openHour, close: b.closeHour }]),
  );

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
      availability: availabilityOf(
        activeBookings.filter((b) => b.roomId === r.id),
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
      initialBranchId={branch.id}
      initialRoomId={roomParam}
      kakaoJsKey={
        process.env.KAKAO_JS_KEY || process.env.NEXT_PUBLIC_KAKAO_JS_KEY
      }
    />
  );
}
