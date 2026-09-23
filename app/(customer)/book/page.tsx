import { asc } from "drizzle-orm";
import { redirect } from "next/navigation";
import { createDb, schema } from "@/db";
import { branchSlug } from "@/lib/branches";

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

  const slug = encodeURIComponent(branchSlug(branch.name));
  redirect(
    roomParam
      ? `/branch/${slug}?room=${encodeURIComponent(roomParam)}`
      : `/branch/${slug}`,
  );
}
