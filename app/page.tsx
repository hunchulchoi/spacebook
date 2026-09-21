export default function Home() {
  return (
    <main className="min-h-screen flex items-center justify-center p-8">
      <div className="w-full max-w-[640px] rounded-card bg-surface border border-border shadow-card p-8">
        <p className="text-[12px] font-medium text-muted tracking-wide uppercase">
          Spacebook
        </p>
        <h1 className="mt-2 text-[24px] font-semibold text-ink">
          공간대여 예약 플랫폼
        </h1>
        <p className="mt-3 text-[15px] text-muted leading-relaxed">
          Warm Ops 스캐폴드 기동 완료. 지점과 룸을 선택해 시간 단위로 예약합니다.
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          <span className="rounded-chip bg-slot-available-bg text-slot-available-ink border border-slot-available-border px-3 py-1 text-[12px] font-medium">
            예약 가능
          </span>
          <span className="rounded-chip bg-slot-booked-bg text-slot-booked-ink border border-slot-booked-border px-3 py-1 text-[12px] font-medium">
            예약 완료
          </span>
          <span className="rounded-chip bg-slot-inuse-bg text-slot-inuse-ink border border-slot-inuse-border px-3 py-1 text-[12px] font-medium">
            이용 중
          </span>
        </div>
        <button
          type="button"
          className="mt-8 h-12 w-full rounded-control bg-accent text-surface text-[15px] font-medium hover:bg-accent-hover transition-colors"
        >
          예약 시작하기
        </button>
      </div>
    </main>
  );
}
