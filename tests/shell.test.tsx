import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { SiteNav, activeHref } from "@/components/site-nav";
import { BrandLogo } from "@/components/brand-logo";
import { CUSTOMER_NAV, ADMIN_NAV } from "@/lib/nav";

/** All <a> tags carrying aria-current="page" must point at `href`. */
function currentHrefs(html: string): string[] {
  return [...html.matchAll(/<a[^>]*aria-current="page"[^>]*>/g)].map((m) => {
    const href = m[0].match(/href="([^"]*)"/);
    return href?.[1] ?? "";
  });
}

describe("SiteNav", () => {
  it("renders the Spacebook symbol and wordmark as the home link", () => {
    const html = renderToStaticMarkup(
      createElement(SiteNav, { items: CUSTOMER_NAV, activePath: "/book" }),
    );
    expect(html).toContain('aria-label="Spacebook 홈"');
    expect(html).toContain('data-brand-symbol="spacebook"');
    expect(html).toContain("Spacebook");
  });

  it("keeps the admin descriptor beside the shared brand", () => {
    const html = renderToStaticMarkup(
      createElement(SiteNav, {
        items: ADMIN_NAV,
        activePath: "/admin/grid",
        brand: "Spacebook Admin",
      }),
    );
    expect(html).toContain("Spacebook");
    expect(html).toContain("Admin");
    expect(html).toContain('data-brand-symbol="spacebook"');
  });

  it("links to the admin area from the customer nav", () => {
    const html = renderToStaticMarkup(
      createElement(SiteNav, { items: CUSTOMER_NAV, activePath: "/book" }),
    );
    const admin = CUSTOMER_NAV.find((i) => i.label === "어드민");
    expect(admin?.href).toBe("/admin");
    expect(html).toContain('href="/admin"');
    expect(html).toContain("어드민");
  });

  it("opens the admin link in a named window, other links in place", () => {
    const html = renderToStaticMarkup(
      createElement(SiteNav, { items: CUSTOMER_NAV, activePath: "/book" }),
    );
    // named target — first click opens a new window, later clicks
    // reuse it. no rel="noopener": it would skip the named-window
    // lookup and open a fresh tab every time (same-origin anyway)
    const adminLinks = [
      ...html.matchAll(/<a[^>]*href="\/admin"[^>]*>/g),
    ].map((m) => m[0]);
    // desktop header + mobile tab bar, attribute order agnostic
    expect(adminLinks).toHaveLength(2);
    for (const a of adminLinks) {
      expect(a).toContain('target="spacebook-admin"');
      expect(a).not.toContain("noopener");
      // the named window may already exist — "별도 창" covers reuse too
      expect(a).toContain('aria-label="어드민, 별도 창에서 열기"');
    }
    // other nav links stay in the current window — no target anywhere
    expect(html.match(/<a[^>]*href="\/book[^"]*"[^>]*target=/g)).toBeNull();
    expect(html.match(/<a[^>]*href="\/admin\/[^"]*"[^>]*target=/g)).toBeNull();
  });

  it("renders all customer nav items as links", () => {
    const html = renderToStaticMarkup(
      createElement(SiteNav, { items: CUSTOMER_NAV, activePath: "/book" }),
    );
    for (const item of CUSTOMER_NAV) {
      expect(html).toContain(`href="${item.href}"`);
      expect(html).toContain(item.label);
    }
  });

  it("shows the room search toggle only when search is enabled", () => {
    const withSearch = renderToStaticMarkup(
      createElement(SiteNav, {
        items: CUSTOMER_NAV,
        activePath: "/book",
        search: true,
      }),
    );
    expect(withSearch).toContain('aria-label="연습실 검색"');

    const without = renderToStaticMarkup(
      createElement(SiteNav, { items: ADMIN_NAV, activePath: "/admin/grid" }),
    );
    expect(without).not.toContain('aria-label="연습실 검색"');
  });

  it("provides a persistent dark mode toggle in the shared navigation", () => {
    const html = renderToStaticMarkup(
      createElement(SiteNav, { items: CUSTOMER_NAV, activePath: "/book" }),
    );
    expect(html).toContain('aria-label="화면 테마 전환"');
    expect(html).not.toContain("aria-pressed");
  });

  it("renders all admin nav items as links", () => {
    const html = renderToStaticMarkup(
      createElement(SiteNav, { items: ADMIN_NAV, activePath: "/admin/grid" }),
    );
    for (const item of ADMIN_NAV) {
      expect(html).toContain(`href="${item.href}"`);
      expect(html).toContain(item.label);
    }
  });

  it("marks active item with aria-current on the correct href", () => {
    const html = renderToStaticMarkup(
      createElement(SiteNav, { items: ADMIN_NAV, activePath: "/admin/grid" }),
    );
    // desktop header + mobile tab bar each mark the active item once
    expect(currentHrefs(html)).toEqual(["/admin/grid", "/admin/grid"]);
  });

  it("longest prefix wins under nested routes", () => {
    const html = renderToStaticMarkup(
      createElement(SiteNav, {
        items: CUSTOMER_NAV,
        activePath: "/book/lookup/abc",
      }),
    );
    expect(currentHrefs(html)).toEqual(["/book/lookup", "/book/lookup"]);
  });

  it("marks nothing for unmatched path", () => {
    const html = renderToStaticMarkup(
      createElement(SiteNav, { items: CUSTOMER_NAV, activePath: "/settings" }),
    );
    expect(currentHrefs(html)).toHaveLength(0);
  });

  it("shows a demo notice banner above the header", () => {
    const html = renderToStaticMarkup(
      createElement(SiteNav, { items: CUSTOMER_NAV, activePath: "/book" }),
    );
    expect(html).toContain("데모");
  });

  it("uses nav landmark and warm-ops classes, no raw palette classes", () => {
    const html = renderToStaticMarkup(
      createElement(SiteNav, { items: CUSTOMER_NAV, activePath: "/book" }),
    );
    expect(html).toContain("<nav");
    // no raw tailwind palette utilities (any property prefix)
    expect(html).not.toMatch(
      /(text|bg|border|ring|outline)-(white|black|gray|stone|red|orange|amber|yellow|green|blue|indigo|purple|pink|teal)-\d/,
    );
    expect(html).not.toContain("text-white");
  });
});

describe("BrandLogo", () => {
  it("uses the navy and coral mark and hides decorative vector geometry", () => {
    const html = renderToStaticMarkup(createElement(BrandLogo));
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('fill="#1E2A4A"');
    expect(html).toContain('stroke="#FF6B5B"');
    expect(html).toContain('viewBox="0 0 32 32"');
  });
});

describe("activeHref", () => {
  it("returns longest matching href", () => {
    expect(activeHref(CUSTOMER_NAV, "/book/lookup/x")).toBe("/book/lookup");
    expect(activeHref(CUSTOMER_NAV, "/book")).toBe("/book");
  });

  it("marks 예약하기 active on /branch/* paths", () => {
    expect(activeHref(CUSTOMER_NAV, "/branch/강남")).toBe("/book");
    const html = renderToStaticMarkup(
      createElement(SiteNav, {
        items: CUSTOMER_NAV,
        activePath: "/branch/강남",
      }),
    );
    expect(currentHrefs(html)).toEqual(["/book", "/book"]);
  });

  it("returns null when nothing matches or path empty", () => {
    expect(activeHref(CUSTOMER_NAV, "/nope")).toBeNull();
    expect(activeHref(CUSTOMER_NAV, "")).toBeNull();
  });
});

describe("routes", () => {
  it("/ redirects to /book while the marketing landing is hidden", async () => {
    const { default: Home } = await import("@/app/page");
    expect(() => Home()).toThrowError(/NEXT_REDIRECT/);
    try {
      Home();
    } catch (e) {
      expect((e as { digest?: string }).digest).toContain("/book");
    }
  });

  it("/admin redirects to /admin/grid", async () => {
    const { default: Admin } = await import(
      "@/app/(admin)/admin/page"
    );
    expect(() => Admin()).toThrowError(/NEXT_REDIRECT/);
    try {
      Admin();
    } catch (e) {
      expect((e as { digest?: string }).digest).toContain("/admin/grid");
    }
  });
});
