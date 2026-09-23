import { asc } from "drizzle-orm";
import { redirect } from "next/navigation";
import { createDb, schema } from "@/db";
import { branchSlug } from "@/lib/branches";

export const dynamic = "force-dynamic";

export default async function BranchIndexPage() {
  const db = createDb();
  const branches = await db
    .select()
    .from(schema.branches)
    .orderBy(asc(schema.branches.createdAt));

  const first = branches[0];
  if (!first) {
    return (
      <p className="break-keep rounded-card border border-border bg-surface p-6 text-center text-[14px] text-muted">
        등록된 지점이 없습니다.
      </p>
    );
  }

  redirect(`/branch/${encodeURIComponent(branchSlug(first.name))}`);
}
