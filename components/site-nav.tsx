import Link from "next/link";
import type { NavItem } from "@/lib/nav";

function isActive(itemHref: string, activePath: string): boolean {
  return activePath === itemHref || activePath.startsWith(itemHref + "/");
}

/** Longest matching href wins, so /book doesn't stay active under /book/lookup. */
function activeHref(items: NavItem[], path: string): string | null {
  let best: string | null = null;
  for (const item of items) {
    if (isActive(item.href, path) && (best === null || item.href.length > best.length)) {
      best = item.href;
    }
  }
  return best;
}

export function SiteNav({
  items,
  activePath,
  brand = "Spacebook",
}: {
  items: NavItem[];
  activePath: string;
  brand?: string;
}) {
  const current = activeHref(items, activePath);
  const active = (href: string) => href === current;
  return (
    <>
      {/* desktop header */}
      <header className="sticky top-0 z-10 border-b border-border bg-surface">
        <div className="mx-auto flex h-14 w-full max-w-[1200px] items-center justify-between px-4">
          <Link
            href={items[0]?.href ?? "/"}
            className="text-[17px] font-semibold text-ink"
          >
            {brand}
          </Link>
          <nav aria-label="주 메뉴" className="hidden gap-1 sm:flex">
            {items.map((item) => {
              const on = active(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={on ? "page" : undefined}
                  className={`rounded-chip px-3 py-2 text-[14px] font-medium transition-colors ${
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
        </div>
      </header>

      {/* mobile bottom tab bar */}
      <nav
        aria-label="모바일 메뉴"
        className="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-surface sm:hidden"
      >
        <div className="mx-auto flex max-w-[640px]">
          {items.map((item) => {
            const on = active(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={on ? "page" : undefined}
                className={`flex-1 py-3 text-center text-[12px] font-medium ${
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
