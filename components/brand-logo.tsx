type BrandLogoProps = {
  brand?: string;
  className?: string;
};

export function BrandSymbol({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      data-brand-symbol="spacebook"
      viewBox="0 0 32 32"
      className={`shrink-0 ${className}`}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect width="32" height="32" rx="9" fill="#1E2A4A" stroke="#FF6B5B" strokeWidth="1.25" />
      <path
        d="M7.75 10.25A2.25 2.25 0 0 1 10 8h4.75c.69 0 1.25.56 1.25 1.25V24c-1.34-1.5-3.08-2.25-5.25-2.25h-3V10.25Z"
        fill="white"
      />
      <path
        d="M24.25 10.25A2.25 2.25 0 0 0 22 8h-3.5c-.69 0-1.25.56-1.25 1.25V24c1.21-1.35 2.75-2.09 4.63-2.23l2.37-.02v-11.5Z"
        fill="white"
        fillOpacity=".82"
      />
      <path
        d="M16 10v14"
        stroke="#FF6B5B"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function BrandLogo({
  brand = "Spacebook",
  className = "",
}: BrandLogoProps) {
  const descriptor = brand.replace(/^Spacebook\s*/i, "").trim();

  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <BrandSymbol />
      <span className="inline-flex min-w-0 items-center gap-2">
        <span className="text-[18px] font-bold tracking-[-0.025em] text-ink">
          Spacebook
        </span>
        {descriptor ? (
          <span className="border-l border-border pl-2 text-[12px] font-semibold tracking-[0.01em] text-muted">
            {descriptor}
          </span>
        ) : null}
      </span>
    </span>
  );
}
