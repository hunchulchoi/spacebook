export default function BookPage() {
  return (
    <div className="rounded-card border border-border bg-surface p-6 shadow-card">
      <h1 className="text-[22px] font-semibold text-ink">공간 예약</h1>
      <p className="mt-2 text-[14px] text-muted">
        지점 → 룸 → 시간 → 인원 순으로 선택합니다. (M2에서 구현)
      </p>
    </div>
  );
}
