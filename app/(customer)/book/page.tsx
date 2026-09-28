import { asc, eq } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createDb, schema } from "@/db";
import { assignBranchSlugs, findBranchBySlug } from "@/lib/branches";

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

  if (branches.length === 0) {
    return (
      <p className="break-keep rounded-card border border-border bg-surface p-6 text-center text-[14px] text-muted">
        등록된 지점이 없습니다.
      </p>
    );
  }

  const slugMap = assignBranchSlugs(branches);
  const slugById = (id: string) => slugMap.get(id) ?? "";

  // Legacy entry point: /book?branch=<id|slug|name> → /branch/<slug>
  let branch: (typeof branches)[number] | undefined;
  let branchIsAll = false;
  if (branchParam) {
    let decoded = branchParam;
    try {
      decoded = decodeURIComponent(branchParam);
    } catch {
      // keep raw value
    }
    const target = decoded.trim().toLowerCase();
    // "all" is the 전체 지점 sentinel — resolve to the all view, not a picker
    if (target === "all") {
      branchIsAll = true;
    } else {
      // same resolution order as /branch/[slug]: assigned slug wins,
      // then the name aliases — only then is the value "unknown"
      branch =
        branches.find((b) => b.id === branchParam) ??
        branches.find((b) => slugById(b.id).toLowerCase() === target) ??
        findBranchBySlug(branches, decoded);
    }
  }

  // An explicit branch value that resolves to nothing must not silently
  // fall back to the first branch — show the picker so a stale or bogus
  // deep link can't start a booking at the wrong site.
  if (branchParam && !branch && !branchIsAll) {
    // keep ?room only on the link for the branch that actually owns it
    const [roomRow] = roomParam
      ? await db
          .select({ branchId: schema.rooms.branchId })
          .from(schema.rooms)
          .where(eq(schema.rooms.id, roomParam))
      : [undefined];
    return (
      <div className="mx-auto max-w-[480px]">
        <div className="rounded-card border border-border bg-surface p-6 shadow-card">
          <h1 className="text-[18px] font-semibold text-ink">
            지점을 찾을 수 없습니다
          </h1>
          <p className="mt-1 break-keep text-[13px] text-muted">
            요청한 지점이 없거나 이동되었습니다. 아래에서 지점을 선택해 주세요.
          </p>
          <ul className="mt-4 divide-y divide-border">
            {branches.map((b) => {
              const slug = encodeURIComponent(slugMap.get(b.id) ?? b.id);
              const href =
                roomRow?.branchId === b.id
                  ? `/branch/${slug}?room=${encodeURIComponent(roomParam!)}`
                  : `/branch/${slug}`;
              return (
                <li key={b.id}>
                  <Link
                    href={href}
                    className="flex min-h-[44px] items-center justify-between gap-3 py-2.5 text-[14px] font-medium text-ink transition-colors hover:text-accent focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
                  >
                    <span>{b.name}</span>
                    {b.address && (
                      <span className="truncate text-[12px] font-normal text-muted">
                        {b.address}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    );
  }

  // no branch param → 전체 지점 뷰. A ?room= deep link stays only when
  // the room actually exists (any branch — the all view accepts them).
  if (!branch) {
    let validRoomId: string | undefined;
    if (roomParam) {
      const [roomRow] = await db
        .select({ id: schema.rooms.id })
        .from(schema.rooms)
        .where(eq(schema.rooms.id, roomParam));
      if (roomRow) validRoomId = roomParam;
    }
    redirect(
      validRoomId
        ? `/branch/all?room=${encodeURIComponent(validRoomId)}`
        : "/branch/all",
    );
  }

  const slug = encodeURIComponent(slugById(branch.id) || branch.id);

  // Keep ?room only when it actually belongs to the resolved branch
  let validRoomId: string | undefined;
  if (roomParam) {
    const [roomRow] = await db
      .select({ branchId: schema.rooms.branchId })
      .from(schema.rooms)
      .where(eq(schema.rooms.id, roomParam));
    if (roomRow?.branchId === branch.id) validRoomId = roomParam;
  }

  redirect(
    validRoomId
      ? `/branch/${slug}?room=${encodeURIComponent(validRoomId)}`
      : `/branch/${slug}`,
  );
}
