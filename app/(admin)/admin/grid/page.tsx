import { eq, and, lt, gt } from "drizzle-orm";
import { createDb, schema } from "@/db";
import { AdminDayGrid } from "@/components/admin-day-grid";
import { formatBranchKoreanName } from "@/lib/branches";

export const dynamic = "force-dynamic";

const KST = 9 * 3600_000;
const DAY = 24 * 3600_000;

/** UTC ms of KST midnight for today + `offsetDays`. */
function kstDayStart(offsetDays = 0, now = Date.now()): number {
  const kstNow = new Date(now + KST);
  return (
    Date.UTC(
      kstNow.getUTCFullYear(),
      kstNow.getUTCMonth(),
      kstNow.getUTCDate() + offsetDays,
    ) - KST
  );
}

export default async function AdminGridPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const db = createDb();

  const branches = await db.select().from(schema.branches);
  // 전체지점 is the default — a branch param must match a real id to
  // narrow the grid; anything else falls back to all branches
  const branchId =
    typeof sp.branch === "string" &&
    branches.some((b) => b.id === sp.branch)
      ? sp.branch
      : null;
  const allBranches = branchId === null;
  const branch = branches.find((b) => b.id === branchId);
  if (!allBranches && !branch) {
    return (
      <div className="rounded-card border border-border bg-surface p-6">
        <h1 className="text-[22px] font-semibold text-ink">
          실시간 타임그리드
        </h1>
        <p className="mt-2 text-[14px] text-muted">등록된 지점이 없습니다</p>
      </div>
    );
  }

  const dayOffset = Number.isInteger(Number(sp.day)) ? Number(sp.day) : 0;
  const dayStart = kstDayStart(dayOffset);

  const branchOf = new Map(branches.map((b) => [b.id, b]));
  const rooms = allBranches
    ? await db.select().from(schema.rooms)
    : await db
        .select()
        .from(schema.rooms)
        .where(eq(schema.rooms.branchId, branch!.id));

  const bookings = await db
    .select({
      id: schema.slotBookings.id,
      roomId: schema.slotBookings.roomId,
      start: schema.slotBookings.startAt,
      end: schema.slotBookings.endAt,
      status: schema.slotBookings.status,
      partySize: schema.slotBookings.partySize,
      totalPrice: schema.slotBookings.totalPrice,
      customerName: schema.customers.name,
      blockReason: schema.slotBookings.blockReason,
      updatedBy: schema.slotBookings.updatedBy,
      updatedAt: schema.slotBookings.updatedAt,
    })
    .from(schema.slotBookings)
    .leftJoin(
      schema.customers,
      eq(schema.slotBookings.customerId, schema.customers.id),
    )
    .where(
      and(
        ...(allBranches
          ? []
          : [eq(schema.slotBookings.branchId, branch!.id)]),
        // cancelled rows included so the client diff can emit a
        // "cancelled" event — buildDayGrid ignores them for cells
        lt(schema.slotBookings.startAt, new Date(dayStart + DAY)),
        gt(schema.slotBookings.endAt, new Date(dayStart)),
      ),
    );

  const dayLabel = new Intl.DateTimeFormat("ko-KR", {
    month: "long",
    day: "numeric",
    weekday: "short",
    timeZone: "Asia/Seoul",
  }).format(new Date(dayStart));

  const href = (bId: string, offset: number) =>
    `/admin/grid?branch=${bId}&day=${offset}`;

  const chipCls = (on: boolean) =>
    `shrink-0 rounded-chip border px-3 py-2 text-[13px] font-medium ${
      on
        ? "border-accent bg-accent-soft text-accent"
        : "border-border bg-surface text-muted"
    }`;

  const openHour = allBranches
    ? Math.min(...branches.map((b) => b.openHour))
    : branch!.openHour;
  const closeHour = allBranches
    ? Math.max(...branches.map((b) => b.closeHour))
    : branch!.closeHour;

  return (
    <div>
      {branches.length > 1 && (
        <div className="mb-4 flex gap-2 overflow-x-auto">
          <a
            href={href("all", dayOffset)}
            aria-current={allBranches ? "true" : undefined}
            className={chipCls(allBranches)}
          >
            전체지점
          </a>
          {branches.map((b) => (
            <a
              key={b.id}
              href={href(b.id, dayOffset)}
              aria-current={!allBranches && b.id === branch!.id ? "true" : undefined}
              className={chipCls(!allBranches && b.id === branch!.id)}
            >
              {formatBranchKoreanName(b.name)}
            </a>
          ))}
        </div>
      )}
      <AdminDayGrid
        branchId={allBranches ? "all" : branch!.id}
        rooms={rooms.map((r) => {
          const rb = branchOf.get(r.branchId);
          return {
            id: r.id,
            name: allBranches && rb
              ? `${formatBranchKoreanName(rb.name)} · ${r.name}`
              : r.name,
            capacity: r.capacity,
            hourlyPrice: r.hourlyPrice,
            extraPersonFeeHourly: r.extraPersonFeeHourly,
            bufferMinutes: r.bufferMinutes,
            openHour: rb?.openHour,
            closeHour: rb?.closeHour,
          };
        })}
        bookings={bookings.map((b) => ({
          id: b.id,
          roomId: b.roomId,
          start: b.start.toISOString(),
          end: b.end.toISOString(),
          status: b.status as import("@/db/schema").BookingStatus,
          partySize: b.partySize,
          totalPrice: b.totalPrice,
          customerName: b.customerName,
          blockReason: b.blockReason,
          updatedBy: b.updatedBy,
          updatedAt: b.updatedAt?.toISOString() ?? null,
        }))}
        dayStartUtcMs={dayStart}
        dayLabel={dayLabel}
        openHour={openHour}
        closeHour={closeHour}
        prevHref={href(allBranches ? "all" : branch!.id, dayOffset - 1)}
        nextHref={href(allBranches ? "all" : branch!.id, dayOffset + 1)}
      />
      {rooms.length === 0 && (
        <p className="mt-4 rounded-card border border-border bg-surface p-4 text-center text-[13px] text-muted">
          이 지점에 등록된 룸이 없습니다
        </p>
      )}
    </div>
  );
}
