import Link from "next/link";
import type { NavItem } from "@/lib/nav";
import { BrandLogo } from "./brand-logo";
import { ThemeToggle } from "./theme-toggle";
import { HeaderSearch } from "./header-search";

const FOCUS =
  "focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2";

function isActive(item: NavItem, activePath: string): boolean {
  if (!activePath) return false;
  const prefixes = item.match ?? [item.href];
  return prefixes.some(
    (prefix) =>
      activePath === prefix ||
      (prefix !== "/" && activePath.startsWith(prefix + "/")),
  );
}

/** Longest matching href wins, so /book doesn't stay active under /book/lookup. */
export function activeHref(items: NavItem[], path: string): string | null {
  let best: string | null = null;
  for (const item of items) {
    if (
      isActive(item, path) &&
      (best === null || item.href.length > best.length)
    ) {
      best = item.href;
    }
  }
  return best;
}

export function SiteNav({
  items,
  activePath,
  brand = "Spacebook",
  maxWidth = 1200,
  search = false,
}: {
  items: NavItem[];
  activePath: string;
  brand?: string;
  /** header inner container width in px */
  maxWidth?: number;
  /** show the cross-branch room search in the header (customer shell) */
  search?: boolean;
}) {
  const current = activeHref(items, activePath);
  const active = (href: string) => href === current;
  return (
    <>
      {/* demo notice */}
      <p
        role="note"
        className="bg-accent-soft px-4 py-1.5 text-center text-[12px] font-medium text-accent"
      >
        데모용 페이지입니다 — 실제 예약·결제는 처리되지 않습니다
      </p>

      {/* desktop header */}
      <header className="sticky top-0 z-10 border-b border-border bg-surface">
        <div
          className="mx-auto flex h-14 w-full items-center justify-between px-4"
          style={{ maxWidth }}
        >
          <Link
            href={items[0]?.href ?? "/"}
            aria-label={`${brand} 홈`}
            className={`rounded-chip -ml-1 p-1 transition-opacity hover:opacity-80 ${FOCUS}`}
          >
            <BrandLogo brand={brand} />
          </Link>
          <div className="flex items-center gap-2">
            <nav aria-label="주 메뉴" className="hidden gap-1 sm:flex">
              {items.map((item) => {
                const on = active(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    target={item.target}
                    aria-current={on ? "page" : undefined}
                    aria-label={
                      item.target
                        ? `${item.label}, 별도 창에서 열기`
                        : undefined
                    }
                    className={`rounded-chip px-3 py-2 text-[14px] font-medium transition-colors ${FOCUS} ${
                      on
                        ? "bg-accent-soft text-accent"
                        : "text-muted hover:bg-canvas hover:text-ink"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
            {search && <HeaderSearch />}
            <ThemeToggle />
          </div>
        </div>
      </header>

      {/* mobile bottom tab bar */}
      <nav
        aria-label="모바일 메뉴"
        className="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] sm:hidden"
      >
        <div className="mx-auto flex max-w-[640px]">
          {items.map((item) => {
            const on = active(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                target={item.target}
                aria-current={on ? "page" : undefined}
                aria-label={
                  item.target ? `${item.label}, 별도 창에서 열기` : undefined
                }
                className={`flex min-h-[48px] flex-1 items-center justify-center py-2 text-center text-[12px] font-medium ${FOCUS} ${
                  on ? "text-accent" : "text-muted"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
