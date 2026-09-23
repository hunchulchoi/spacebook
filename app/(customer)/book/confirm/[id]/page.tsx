import { notFound } from "next/navigation";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { createDb, schema } from "@/db";
import { deliverDuePass, derivePin } from "@/lib/access-pass";
import {
  extensionInfo,
  signExtendToken,
  EXTEND_TOKEN_TTL_MS,
} from "@/lib/extend-booking";
import { AccessPassCard, type PassStatus } from "@/components/access-pass-card";
import { ExtendCard } from "@/components/extend-card";
import { formatBranchKoreanName } from "@/lib/branches";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fmtKST(d: Date): string {
  return new Intl.DateTimeFormat("ko-KR", {
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Seoul",
  }).format(d);
}

export default async function ConfirmPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();

  const db = createDb();
  const [row] = await db
    .select({
      id: schema.slotBookings.id,
      startAt: schema.slotBookings.startAt,
      endAt: schema.slotBookings.endAt,
      partySize: schema.slotBookings.partySize,
      totalPrice: schema.slotBookings.totalPrice,
      status: schema.slotBookings.status,
      roomName: schema.rooms.name,
      branchName: schema.branches.name,
    })
    .from(schema.slotBookings)
    .innerJoin(schema.rooms, eq(schema.slotBookings.roomId, schema.rooms.id))
    .innerJoin(
      schema.branches,
      eq(schema.slotBookings.branchId, schema.branches.id),
    )
    .where(eq(schema.slotBookings.id, id))
    .limit(1);
  // 이용 중에도 연장 카드에 도달할 수 있어야 한다 (현장 연장의 주 사용 시점)
  if (!row || (row.status !== "confirmed" && row.status !== "in_use")) {
    notFound();
  }

  // 스케줄러가 없는 MVP — 페이지 렌더 시점에 due 패스를 lazy 발송한다.
  await deliverDuePass(db, id);
  const [pass] = await db
    .select()
    .from(schema.accessPasses)
    .where(eq(schema.accessPasses.bookingId, id))
    .limit(1);

  const now = new Date();
  const inWindow =
    now.getTime() >= row.startAt.getTime() - 30 * 60_000 && now <= row.endAt;
  const passStatus: PassStatus = !pass
    ? "pending"
    : now > row.endAt
      ? "expired"
      : (pass.status as PassStatus);
  // PIN 평문은 발송 완료 + 유효 구간일 때만 내려보낸다.
  const pin = pass?.status === "sent" && inWindow ? derivePin(id) : null;

  // +1h 연장 미리보기 — 자격 없으면 null (카드가 사유 문구로 대체)
  const ext = await extensionInfo(db, id, now);
  const preview = ext.ok
    ? {
        endAt: ext.endAt,
        newEnd: ext.newEnd,
        fee: ext.fee,
        bufferMin: ext.bufferMin,
        token: signExtendToken(
          id,
          ext.endAt,
          ext.fee,
          now.getTime() + EXTEND_TOKEN_TTL_MS,
        ),
      }
    : null;

  return (
    <div className="space-y-6">
      <div className="rounded-card border border-accent bg-accent-soft p-5 text-center">
        <p className="text-[15px] font-medium text-accent">예약이 완료됐습니다</p>
        <p className="mt-1 text-[12px] text-muted">
          예약번호 {row.id.slice(0, 8)}
        </p>
      </div>

      <section
        aria-label="예약 내역"
        className="rounded-card border border-border bg-surface p-4"
      >
        <dl className="space-y-2 text-[14px]">
          <div className="flex justify-between">
            <dt className="text-muted">지점 / 룸</dt>
            <dd className="font-medium text-ink">
              {formatBranchKoreanName(row.branchName)} · {row.roomName}
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted">일시</dt>
            <dd className="font-medium text-ink">
              {fmtKST(row.startAt)} – {fmtKST(row.endAt)}
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted">인원</dt>
            <dd className="font-medium text-ink">{row.partySize}명</dd>
          </div>
          <div className="flex justify-between border-t border-border pt-2">
            <dt className="text-muted">결제 금액</dt>
            <dd className="text-[16px] font-semibold text-accent">
              {row.totalPrice.toLocaleString("ko-KR")}원
            </dd>
          </div>
        </dl>
      </section>

      <AccessPassCard
        bookingId={row.id}
        status={passStatus}
        scheduledAtLabel={pass ? fmtKST(pass.scheduledAt) : ""}
        expiresAtLabel={fmtKST(row.endAt)}
        pin={pin}
      />

      <ExtendCard
        bookingId={row.id}
        preview={preview}
        endLabel={fmtKST(row.endAt)}
      />

      <Link
        href="/book"
        className="block h-12 rounded-control border border-border bg-surface py-3 text-center text-[15px] font-medium text-ink"
      >
        예약 홈으로
      </Link>
    </div>
  );
}
