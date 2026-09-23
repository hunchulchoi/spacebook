import Link from "next/link";
import { BrandSymbol } from "./brand-logo";
import { RevealRoot } from "./reveal-root";
import { ThemeToggle } from "./theme-toggle";

const FOCUS =
  "focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2";

const CTA =
  `inline-flex items-center gap-3 rounded-full bg-accent px-8 py-4 text-[17px] font-semibold text-surface shadow-card transition-all duration-500 [transition-timing-function:cubic-bezier(0.16,1,0.3,1)] hover:scale-[1.02] hover:bg-accent-hover active:scale-[0.98] ${FOCUS}`;

function SolarClock({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.5" />
      <path d="M12 7v5l3 2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function SolarKey({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none">
      <circle cx="8" cy="10" r="3.25" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M11 10h9v3h-2v2h-2v-2h-2"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function SolarCalendar({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none">
      <rect x="3.75" y="5.75" width="16.5" height="14.5" rx="2" stroke="currentColor" strokeWidth="1.5" />
      <path d="M8 3.5v4M16 3.5v4M3.75 10h16.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function CtaArrow() {
  return (
    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-surface/15 transition-transform duration-500 [transition-timing-function:cubic-bezier(0.16,1,0.3,1)] group-hover:translate-x-1">
      <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4" fill="none">
        <path
          d="M4 10h10M10 5l5 5-5 5"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

const FEATURES = [
  {
    title: "시간 단위로 바로 잡기",
    body: "30분·1시간 단위로 빈 슬롯을 고르고 결제까지 이어갑니다. 전화 없이 원하는 시간만 확정하세요.",
    icon: SolarClock,
    span: "md:col-span-7 md:row-span-2",
  },
  {
    title: "도어락 PIN 확인",
    body: "예약 확정 화면에서 임시 비밀번호를 바로 확인합니다.",
    icon: SolarKey,
    span: "md:col-span-5",
  },
  {
    title: "예약 조회·연장",
    body: "연락처로 예약을 찾고, 현장에서 1시간 연장을 결제할 수 있습니다.",
    icon: SolarCalendar,
    span: "md:col-span-5",
  },
] as const;

const STEPS = [
  { n: "01", title: "룸 선택", body: "지점별 룸 사진·요금·시설을 비교합니다." },
  { n: "02", title: "시간 확정", body: "가능한 슬롯만 보여 충돌 없이 고릅니다." },
  { n: "03", title: "결제·입실", body: "결제 후 PIN으로 무인 입실합니다." },
] as const;

export function LandingPage() {
  return (
    <RevealRoot>
      <div className="landing-root relative min-h-[100dvh] overflow-x-hidden bg-canvas text-ink">
        <div
          aria-hidden="true"
          className="landing-noise pointer-events-none fixed inset-0 z-[60] opacity-[0.035] mix-blend-multiply"
          style={{
            backgroundImage:
              "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")",
          }}
        />

        <nav
          aria-label="랜딩 메뉴"
          className="absolute inset-x-0 top-0 z-40 flex justify-center px-4 pt-5"
        >
          <div className="flex w-full max-w-5xl items-center justify-between rounded-full border border-border/80 bg-surface/80 px-3 py-2 shadow-card backdrop-blur-xl sm:px-4">
            <Link
              href="/"
              aria-label="Spacebook 홈"
              className={`inline-flex items-center gap-2.5 rounded-full p-1 ${FOCUS}`}
            >
              <BrandSymbol className="h-7 w-7" />
              <span className="text-[15px] font-bold tracking-[-0.02em] text-ink">
                Spacebook
              </span>
            </Link>
            <div className="flex items-center gap-2">
              <ThemeToggle />
              <Link href="/book" className={`group ${CTA} !px-5 !py-2.5 text-[14px]`}>
                예약하기
                <CtaArrow />
              </Link>
            </div>
          </div>
        </nav>

        <main>
          {/* Hero — editorial split, brand first, no cards */}
          <section className="relative mx-auto grid min-h-[680px] max-w-7xl items-end gap-8 px-4 pb-12 pt-24 sm:px-6 lg:grid-cols-12 lg:items-center lg:gap-8 lg:px-8 lg:pb-16 lg:pt-20">
            <div
              aria-hidden="true"
              className="landing-mesh pointer-events-none absolute inset-0 -z-10 overflow-hidden"
            >
              <div className="landing-orb landing-orb-a absolute -left-24 top-24 h-72 w-72 rounded-full bg-accent-soft/80 blur-3xl" />
              <div className="landing-orb landing-orb-b absolute bottom-10 right-0 h-80 w-80 rounded-full bg-accent/10 blur-3xl" />
            </div>

            <div
              className="break-keep lg:col-span-6"
              data-reveal
              style={{ ["--index" as string]: 0 }}
            >
              <p className="mb-4 inline-flex rounded-full bg-accent-soft px-3 py-1 text-[11px] font-medium uppercase tracking-[0.15em] text-accent">
                음악 연습실 예약
              </p>
              <h1 className="text-balance text-4xl font-bold leading-snug tracking-tight text-ink md:text-6xl">
                Spacebook
              </h1>
              <p className="mt-4 max-w-[28ch] text-pretty text-[18px] font-medium leading-snug text-ink md:text-[22px]">
                합주와 연습에 필요한 시간만 예약하세요.
              </p>
              <p className="mt-3 max-w-[36ch] text-[15px] leading-relaxed text-muted">
                보컬·악기 연습실과 합주 공간을 시간 단위로 예약하고,
                도어락 PIN으로 바로 입실하세요.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link href="/book" className={`group ${CTA}`}>
                  지금 예약하기
                  <CtaArrow />
                </Link>
                <Link
                  href="/book/lookup"
                  className={`inline-flex items-center rounded-full border border-border bg-surface px-6 py-3.5 text-[15px] font-medium text-muted transition-all duration-500 [transition-timing-function:cubic-bezier(0.16,1,0.3,1)] hover:scale-[1.02] hover:text-ink active:scale-[0.98] ${FOCUS}`}
                >
                  예약 조회
                </Link>
              </div>
            </div>

            <div
              className="relative lg:col-span-6"
              data-reveal
              style={{ ["--index" as string]: 1 }}
            >
              {/* Full-bleed visual plane — edge to edge within column */}
              <div className="relative aspect-[4/5] w-full overflow-hidden rounded-[2rem] bg-inverse-surface sm:aspect-[5/4] lg:aspect-[4/5]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/spacebook-practice-hero.jpg"
                  alt="거울, 연습용 피아노와 마이크가 있는 공연 연습실 전경"
                  className="h-full w-full object-cover opacity-90"
                  fetchPriority="high"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-scrim/60 via-transparent to-scrim/20" />
                <p className="absolute bottom-6 left-6 right-6 break-keep text-[14px] font-medium leading-snug text-inverse-ink sm:text-[15px]">
                  시연 이미지 · 보컬과 악기 연습, 합주를 위한 공간
                </p>
              </div>
            </div>
          </section>

          {/* Features — asymmetrical bento */}
          <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 md:py-20 lg:px-8">
            <div
              className="mb-8 max-w-xl break-keep"
              data-reveal
              style={{ ["--index" as string]: 0 }}
            >
              <h2 className="text-balance text-3xl font-bold leading-snug tracking-tight text-ink md:text-4xl">
                예약부터 입실까지, 한 흐름으로
              </h2>
              <p className="mt-3 text-[15px] leading-relaxed text-muted">
                전화 응대 없이 빈 시간을 고르고, PIN으로 문을 엽니다.
              </p>
            </div>

            <ul
              role="list"
              aria-label="주요 기능"
              className="grid grid-cols-1 gap-4 md:grid-cols-12 md:gap-5"
            >
              {FEATURES.map((f, i) => {
                const Icon = f.icon;
                return (
                  <li
                    key={f.title}
                    className={`group ${f.span}`}
                    data-reveal
                    style={{ ["--index" as string]: i + 1 }}
                  >
                    <div className="h-full rounded-[2rem] bg-ink/[0.04] p-1.5 ring-1 ring-border">
                      <div className="flex h-full flex-col rounded-[calc(2rem-0.375rem)] border border-border/60 bg-surface p-6 shadow-card sm:p-8">
                        <span className="mb-5 inline-flex h-11 w-11 items-center justify-center rounded-chip bg-accent-soft text-accent">
                          <Icon />
                        </span>
                        <h3 className="break-keep text-[20px] font-semibold leading-snug tracking-tight text-ink">
                          {f.title}
                        </h3>
                        <p className="mt-2 break-keep text-[14px] leading-relaxed text-muted">
                          {f.body}
                        </p>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* Steps — zig-zag alternate */}
          <section className="border-y border-border bg-surface/60 py-16 md:py-20">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <h2
                className="mb-10 max-w-lg break-keep text-balance text-3xl font-bold leading-snug tracking-tight text-ink md:text-4xl"
                data-reveal
              >
                세 단계면 끝납니다
              </h2>
              <ol className="space-y-8 md:space-y-10">
                {STEPS.map((s, i) => (
                  <li
                    key={s.n}
                    className={`flex flex-col gap-3 break-keep md:grid md:grid-cols-12 md:items-baseline md:gap-8 ${
                      i % 2 === 1 ? "md:text-right" : ""
                    }`}
                    data-reveal
                    style={{ ["--index" as string]: i }}
                  >
                    <span
                      className={`font-mono text-[13px] font-medium tabular-nums tracking-wider text-accent md:col-span-2 ${
                        i % 2 === 1 ? "md:col-start-11" : ""
                      }`}
                    >
                      {s.n}
                    </span>
                    <div
                      className={`md:col-span-6 ${
                        i % 2 === 1 ? "md:col-start-5 md:order-first" : "md:col-start-3"
                      }`}
                    >
                      <h3 className="text-[22px] font-semibold leading-snug text-ink">
                        {s.title}
                      </h3>
                      <p className="mt-1 text-[15px] leading-relaxed text-muted">
                        {s.body}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </section>

          {/* Closing CTA */}
          <section
            className="relative mx-auto max-w-7xl px-4 py-16 sm:px-6 md:py-20 lg:px-8"
            data-reveal
          >
            <div className="overflow-hidden rounded-[2rem] bg-inverse-surface px-6 py-10 text-center sm:px-10 sm:py-12">
              <h2 className="break-keep text-balance text-3xl font-bold leading-snug tracking-tight text-inverse-ink md:text-4xl">
                비어 있는 시간, 지금 잡으세요
              </h2>
              <p className="mx-auto mt-3 max-w-md break-keep text-[15px] leading-relaxed text-inverse-ink/70">
                룸 목록에서 가능 여부를 확인하고 바로 결제합니다.
              </p>
              <Link
                href="/book"
                className={`group mt-8 inline-flex items-center gap-3 rounded-full bg-accent px-8 py-4 text-[17px] font-semibold text-surface transition-all duration-500 [transition-timing-function:cubic-bezier(0.16,1,0.3,1)] hover:scale-[1.02] hover:bg-accent-hover active:scale-[0.98] ${FOCUS}`}
              >
                룸 고르기
                <CtaArrow />
              </Link>
            </div>
          </section>
        </main>

        <footer className="border-t border-border px-4 py-10 sm:px-6">
          <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <div className="inline-flex items-center gap-2">
              <BrandSymbol className="h-6 w-6" />
              <span className="text-[14px] font-semibold text-ink">Spacebook</span>
            </div>
            <nav aria-label="푸터" className="flex gap-4 text-[13px] text-muted">
              <Link href="/book" className={`hover:text-ink ${FOCUS}`}>
                예약하기
              </Link>
              <Link href="/book/lookup" className={`hover:text-ink ${FOCUS}`}>
                예약 조회
              </Link>
            </nav>
            <p className="text-[12px] text-muted">© Spacebook</p>
          </div>
        </footer>
      </div>
    </RevealRoot>
  );
}
