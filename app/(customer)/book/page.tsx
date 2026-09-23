import { asc, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { createDb, schema } from "@/db";
import { assignBranchSlugs } from "@/lib/branches";

export { availabilityOf } from "@/lib/availability";

export const dynamic = "force-dynamic";

export default async function BookPage({
  searchParams,
}: {
  searchParams: Promise<{ branch?: string; room?: string }>;
}) {
  const { branch: branchParam, room: roomParam } = await searchParams;

  const db = createDb();
  const branches = await db
    .select()
    .from(schema.branches)
    .orderBy(asc(schema.branches.createdAt));

  // Legacy entry point: /book?branch=<id> → /branch/<slug>
  const branch =
    branches.find((b) => b.id === branchParam) ?? branches[0];

  if (!branch) {
    return (
      <p className="break-keep rounded-card border border-border bg-surface p-6 text-center text-[14px] text-muted">
        등록된 지점이 없습니다.
      </p>
    );
  }

  // Keep ?room only when it actually belongs to the resolved branch
  let validRoomId: string | undefined;
  if (roomParam) {
    const [roomRow] = await db
      .select({ branchId: schema.rooms.branchId })
      .from(schema.rooms)
      .where(eq(schema.rooms.id, roomParam));
    if (roomRow?.branchId === branch.id) validRoomId = roomParam;
  }

  const slug = encodeURIComponent(
    assignBranchSlugs(branches).get(branch.id) ?? branch.id,
  );
  redirect(
    validRoomId
      ? `/branch/${slug}?room=${encodeURIComponent(validRoomId)}`
      : `/branch/${slug}`,
  );
}
