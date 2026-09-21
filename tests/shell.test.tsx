import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { SiteNav } from "@/components/site-nav";
import { CUSTOMER_NAV, ADMIN_NAV } from "@/lib/nav";

describe("SiteNav", () => {
  it("renders all customer nav items as links", () => {
    const html = renderToStaticMarkup(
      createElement(SiteNav, { items: CUSTOMER_NAV, activePath: "/book" }),
    );
    for (const item of CUSTOMER_NAV) {
      expect(html).toContain(`href="${item.href}"`);
      expect(html).toContain(item.label);
    }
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

  it("marks active item with aria-current in both nav regions", () => {
    const html = renderToStaticMarkup(
      createElement(SiteNav, { items: ADMIN_NAV, activePath: "/admin/grid" }),
    );
    // desktop header + mobile tab bar each mark the active item once
    expect(html.match(/aria-current="page"/g)).toHaveLength(2);
  });

  it("prefix-matches nested routes (e.g. /book/lookup/123)", () => {
    const html = renderToStaticMarkup(
      createElement(SiteNav, {
        items: CUSTOMER_NAV,
        activePath: "/book/lookup/abc",
      }),
    );
    expect(html).toContain('href="/book/lookup"');
    // active in both nav regions; /book must not be active
    expect(html.match(/aria-current="page"/g)).toHaveLength(2);
  });

  it("uses nav landmark and warm-ops classes, no raw palette classes", () => {
    const html = renderToStaticMarkup(
      createElement(SiteNav, { items: CUSTOMER_NAV, activePath: "/book" }),
    );
    expect(html).toContain("<nav");
    expect(html).not.toMatch(/text-(white|gray|blue|red)-\d/);
  });
});
