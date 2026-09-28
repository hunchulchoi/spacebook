import { readFile } from "node:fs/promises";
import { createDb } from "@/db";
import { fetchBookingRows, formatKst } from "@/lib/admin-bookings";
import {
  ledgerFilePath,
  parseLedgerCsv,
  reconcile,
} from "@/lib/migration-report";
import { formatBranchKoreanName } from "@/lib/branches";

export const dynamic = "force-dynamic";

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

const fmtRange = (a: Date, b: Date) => {
  const s = formatKst(a);
  const e = formatKst(b);
  // Show the end date too when the booking crosses midnight.
  return e.slice(0, 10) === s.slice(0, 10) ? `${s} ~ ${e.slice(11)}` : `${s} ~ ${e}`;
};

const LIST_LIMIT = 50;

export default async function AdminMigrationPage() {
  const ledgerPath = ledgerFilePath();
  let text: string | null;
  try {
    text = await readFile(ledgerPath, "utf-8");
  } catch {
    text = null;
  }
  if (text === null) {
    return (
      <div>
        <div className="mb-4">
          <h1 className="text-[22px] font-semibold text-ink">
            레거시 데이터 대사 (PoC)
          </h1>
        </div>
        <div className="rounded-card border border-slot-conflict-border bg-slot-conflict-bg p-4">
          <p className="text-[13px] font-medium text-slot-conflict-ink">
            원장 파일을 읽을 수 없습니다 ({ledgerPath})
          </p>
          <ul className="mt-2 list-inside list-disc space-y-1 text-[12px] text-slot-conflict-ink">
            <li>
              기본 경로 fixtures/legacy-ledger.csv가 배포 이미지에 포함되어
              있는지 확인하세요
            </li>
            <li>
              실제 원장 파일은 볼륨 마운트 후 LEGACY_LEDGER_PATH 환경 변수로
              경로를 지정하세요
            </li>
          </ul>
        </div>
      </div>
    );
  }
  const { rows: legacy, errors } = parseLedgerCsv(text);

  // Compare only real customer bookings — cancelled/blocked rows are
  // not part of the migrated ledger.
  const current = (await fetchBookingRows(createDb(), {})).filter(
    (b) => b.status === "confirmed" || b.status === "in_use",
  );

  const r = reconcile(legacy, current);
  const pct = Math.round(r.matchRate * 100);

  const card = (label: string, value: string, tone?: "accent" | "warn") => (
    <div
      key={label}
      className="rounded-card border border-border bg-surface p-4 shadow-card"
    >
      <p className="text-[12px] font-medium text-muted">{label}</p>
      <p
        className={`mt-1 whitespace-nowrap text-[22px] font-semibold ${
          tone === "accent"
            ? "text-accent"
            : tone === "warn"
              ? "text-slot-conflict-ink"
              : "text-ink"
        }`}
      >
        {value}
      </p>
    </div>
  );

  return (
    <div>
      <div className="mb-4">
        <h1 className="text-[22px] font-semibold text-ink">
          레거시 데이터 대사 (PoC)
        </h1>
        <p className="mt-1 text-[13px] text-muted">
          {ledgerPath} ↔ 신규 DB 예약을 (지점·룸·시작·종료·금액) 키로
          대사합니다
        </p>
      </div>

      {errors.length > 0 && (
        <div className="mb-4 rounded-card border border-slot-conflict-border bg-slot-conflict-bg p-4">
          <p className="text-[13px] font-medium text-slot-conflict-ink">
            원장 파일에서 {errors.length}개 행을 읽지 못했습니다
          </p>
          <ul className="mt-1 list-inside list-disc text-[12px] text-slot-conflict-ink">
            {errors.slice(0, 10).map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
          {errors.length > 10 && (
            <p className="mt-1 text-[12px] text-slot-conflict-ink">
              … 외 {errors.length - 10}건
            </p>
          )}
        </div>
      )}

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {card("레거시 원장", `${r.legacyCount}건`)}
        {card("신규 DB", `${r.newCount}건`)}
        {card("일치", `${r.matched}건`, r.clean ? "accent" : undefined)}
        {card("일치율", `${pct}%`, r.clean ? "accent" : undefined)}
      </div>
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {card("레거시 금액 합계", won(r.legacyAmount))}
        {card("신규 금액 합계", won(r.newAmount))}
        {card(
          "금액 차이",
          won(r.amountDiff),
          r.amountDiff !== 0 ? "warn" : undefined,
        )}
      </div>

      <h2 className="mb-2 text-[16px] font-medium text-ink">지점별 대사</h2>
      <div className="mb-6 overflow-x-auto rounded-card border border-border bg-surface shadow-card">
        <table className="w-full border-collapse">
          <caption className="sr-only">지점별 대사 결과</caption>
          <thead>
            <tr className="border-b border-border">
              {["지점", "레거시 건수", "신규 건수", "레거시 금액", "신규 금액", "결과"].map(
                (h) => (
                  <th
                    key={h}
                    scope="col"
                    className="whitespace-nowrap px-3 py-2 text-left text-[12px] font-medium text-muted"
                  >
                    {h}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {r.byBranch.map((b) => (
              <tr
                key={b.branch}
                className="border-b border-border last:border-0"
              >
                <td className="whitespace-nowrap px-3 py-2.5 text-[13px] text-ink">{b.branch}</td>
                <td className="px-3 py-2.5 text-[13px] tabular-nums text-ink">
                  {b.legacyCount}
                </td>
                <td className="px-3 py-2.5 text-[13px] tabular-nums text-ink">
                  {b.newCount}
                </td>
                <td className="px-3 py-2.5 text-[13px] whitespace-nowrap tabular-nums text-ink">
                  {won(b.legacyAmount)}
                </td>
                <td className="px-3 py-2.5 text-[13px] whitespace-nowrap tabular-nums text-ink">
                  {won(b.newAmount)}
                </td>
                <td className="px-3 py-2.5">
                  <span
                    className={`inline-block whitespace-nowrap rounded-chip border px-2 py-0.5 text-[12px] font-medium ${
                      b.status === "match"
                        ? "border-slot-available-border bg-slot-available-bg text-slot-available-ink"
                        : "border-slot-conflict-border bg-slot-conflict-bg text-slot-conflict-ink"
                    }`}
                  >
                    {b.status === "match" ? "일치" : "불일치"}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section>
          <h2 className="mb-2 text-[16px] font-medium text-ink">
            신규 DB에 없는 원장 행 ({r.missingInNew.length})
          </h2>
          <div className="rounded-card border border-border bg-surface p-3 shadow-card">
            {r.missingInNew.length === 0 && (
              <p className="py-4 text-center text-[13px] text-muted">
                누락 없음
              </p>
            )}
            <ul className="divide-y divide-border">
              {r.missingInNew.slice(0, LIST_LIMIT).map((l) => (
                <li key={l.legacyId} className="py-2 text-[13px] text-ink">
                  <span className="font-mono text-[12px] text-muted">
                    {l.legacyId}
                  </span>{" "}
                  {l.branch} · {l.room} · {fmtRange(l.start, l.end)} ·{" "}
                  {l.guest} ·{" "}
                  <span className="whitespace-nowrap">{won(l.amount)}</span>
                </li>
              ))}
            </ul>
            {r.missingInNew.length > LIST_LIMIT && (
              <p className="pt-2 text-[12px] text-muted">
                … 외 {r.missingInNew.length - LIST_LIMIT}건
              </p>
            )}
          </div>
        </section>
        <section>
          <h2 className="mb-2 text-[16px] font-medium text-ink">
            원장에 없는 신규 예약 ({r.extraInNew.length})
          </h2>
          <div className="rounded-card border border-border bg-surface p-3 shadow-card">
            {r.extraInNew.length === 0 && (
              <p className="py-4 text-center text-[13px] text-muted">
                초과 없음
              </p>
            )}
            <ul className="divide-y divide-border">
              {r.extraInNew.slice(0, LIST_LIMIT).map((b) => (
                <li key={b.id} className="py-2 text-[13px] text-ink">
                  <span className="font-mono text-[12px] text-muted">
                    {b.id.slice(0, 8)}
                  </span>{" "}
                  {formatBranchKoreanName(b.branchName)} · {b.roomName} ·{" "}
                  {fmtRange(b.startAt, b.endAt)} · {b.guestName ?? "—"} ·{" "}
                  <span className="whitespace-nowrap">
                    {won(b.totalPrice)}
                  </span>
                </li>
              ))}
            </ul>
            {r.extraInNew.length > LIST_LIMIT && (
              <p className="pt-2 text-[12px] text-muted">
                … 외 {r.extraInNew.length - LIST_LIMIT}건
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
