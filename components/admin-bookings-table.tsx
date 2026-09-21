import type { BookingStatus } from "@/db/schema";

export interface AdminBookingRow {
  id: string;
  roomName: string;
  branchName: string;
  /** pre-formatted KST `YYYY-MM-DD HH:mm` */
  start: string;
  end: string;
  guest: string | null;
  status: BookingStatus;
  amount: number;
}

const STATUS_BADGE: Record<BookingStatus, { label: string; cls: string }> = {
  confirmed: {
    label: "예약 확정",
    cls: "border-slot-booked-border bg-slot-booked-bg text-slot-booked-ink",
  },
  in_use: {
    label: "이용 중",
    cls: "border-slot-inuse-border bg-slot-inuse-bg text-slot-inuse-ink",
  },
  cancelled: {
    label: "취소됨",
    cls: "border-border bg-canvas text-muted",
  },
  blocked: {
    label: "차단됨",
    cls: "border-slot-blocked-bg bg-slot-blocked-bg text-slot-blocked-ink",
  },
};

const TH =
  "px-3 py-2 text-left text-[12px] font-medium text-muted whitespace-nowrap";
const TD = "px-3 py-2.5 text-[13px] text-ink whitespace-nowrap";

export function AdminBookingsTable({ rows }: { rows: AdminBookingRow[] }) {
  return (
    <div className="overflow-x-auto rounded-card border border-border bg-surface shadow-card">
      <table className="w-full border-collapse">
        <thead>
          <tr className="border-b border-border">
            <th className={TH} scope="col">
              예약 ID
            </th>
            <th className={TH} scope="col">
              지점
            </th>
            <th className={TH} scope="col">
              룸
            </th>
            <th className={TH} scope="col">
              시작
            </th>
            <th className={TH} scope="col">
              종료
            </th>
            <th className={TH} scope="col">
              예약자
            </th>
            <th className={TH} scope="col">
              상태
            </th>
            <th className={`${TH} text-right`} scope="col">
              금액
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td
                colSpan={8}
                className="px-3 py-10 text-center text-[13px] text-muted"
              >
                조건에 맞는 예약이 없습니다
              </td>
            </tr>
          )}
          {rows.map((r) => (
            <tr
              key={r.id}
              className="border-b border-border last:border-0 hover:bg-canvas"
            >
              <td
                className={`${TD} font-mono text-[12px] text-muted`}
                title={r.id}
              >
                {r.id.slice(0, 8)}
              </td>
              <td className={TD}>{r.branchName}</td>
              <td className={TD}>{r.roomName}</td>
              <td className={`${TD} font-mono text-[12px]`}>{r.start}</td>
              <td className={`${TD} font-mono text-[12px]`}>{r.end}</td>
              <td className={TD}>{r.guest ?? "—"}</td>
              <td className={TD}>
                <span
                  className={`inline-block rounded-chip border px-2 py-0.5 text-[12px] font-medium ${STATUS_BADGE[r.status].cls}`}
                >
                  {STATUS_BADGE[r.status].label}
                </span>
              </td>
              <td className={`${TD} text-right tabular-nums`}>
                {r.amount.toLocaleString("ko-KR")}원
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
