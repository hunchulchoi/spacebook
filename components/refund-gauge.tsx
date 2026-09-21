/** Visual refund-policy timeline: 100% / 50% / 0% stages, current one lit. */
export function RefundGauge({ rate }: { rate: 100 | 50 | 0 }) {
  const stages = [
    {
      rate: 100,
      label: "이용 8일 전까지",
      value: "100% 환불",
      cls: "border-slot-available-border bg-slot-available-bg text-slot-available-ink",
    },
    {
      rate: 50,
      label: "이용 3일 전까지",
      value: "50% 환불",
      cls: "border-slot-inuse-border bg-slot-inuse-bg text-slot-inuse-ink",
    },
    {
      rate: 0,
      label: "이용 2일 전~당일",
      value: "환불 불가",
      cls: "border-slot-conflict-border bg-slot-conflict-bg text-slot-conflict-ink",
    },
  ] as const;

  return (
    <div role="group" aria-label={`환불 정책: 현재 ${rate}% 환불 구간`}>
      <div className="flex gap-1">
        {stages.map((s) => (
          <div
            key={s.rate}
            className={`flex-1 rounded-chip border px-1.5 py-2 text-center ${
              s.rate === rate
                ? s.cls
                : "border-border bg-canvas text-muted opacity-60"
            }`}
          >
            <div className="text-[11px] font-semibold">{s.value}</div>
            <div className="mt-0.5 text-[10px]">{s.label}</div>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[12px] font-medium text-ink">
        현재 시점:{" "}
        {rate === 0 ? "환불 불가 구간" : `${rate}% 환불 가능 구간`}
      </p>
    </div>
  );
}
