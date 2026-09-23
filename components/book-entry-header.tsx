type BookEntryHeaderProps = {
  title: string;
  subtitle: string;
};

export function BookEntryHeader({ title, subtitle }: BookEntryHeaderProps) {
  return (
    <header className="break-keep">
      <p className="mb-2 text-[11px] font-medium uppercase tracking-[0.14em] text-accent">
        Spacebook
      </p>
      <h1 className="text-balance text-[28px] font-bold leading-snug tracking-tight text-ink md:text-[32px]">
        {title}
      </h1>
      <p className="mt-2 max-w-[36ch] text-[14px] leading-relaxed text-muted">
        {subtitle}
      </p>
    </header>
  );
}
