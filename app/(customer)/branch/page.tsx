import { redirect } from "next/navigation";
import { createDb, schema } from "@/db";

export const dynamic = "force-dynamic";

export default async function BranchIndexPage() {
  const db = createDb();
  const branches = await db.select({ id: schema.branches.id }).from(schema.branches);

  if (branches.length === 0) {
    return (
      <p className="break-keep rounded-card border border-border bg-surface p-6 text-center text-[14px] text-muted">
        등록된 지점이 없습니다.
      </p>
    );
  }

  // 전체 지점이 기본 뷰 — /book과 동일한 진입점
  redirect("/branch/all");
}
