// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { createElement } from "react";
import { AdminBookingsTable } from "@/components/admin-bookings-table";
import type { AdminBookingRow } from "@/components/admin-bookings-table";
import { ADMIN_NAV } from "@/lib/nav";

const ROWS: AdminBookingRow[] = [
  {
    id: "aaaaaaaa-0000-4000-8000-000000000001",
    roomName: "A룸",
    branchName: "강남점",
    start: "2030-01-10 09:00",
    end: "2030-01-10 11:00",
    guest: "김예약",
    status: "confirmed",
    amount: 30_000,
  },
  {
    id: "bbbbbbbb-0000-4000-8000-000000000002",
    roomName: "B룸",
    branchName: "잠실점",
    start: "2030-01-11 14:00",
    end: "2030-01-11 16:00",
    guest: "이예약",
    status: "cancelled",
    amount: 10_000,
  },
  {
    id: "cccccccc-0000-4000-8000-000000000003",
    roomName: "C룸",
    branchName: "홍대점",
    start: "2030-01-09 10:00",
    end: "2030-01-09 12:00",
    guest: null,
    status: "in_use",
    amount: 50_000,
  },
];

const firstCol = (colIdx: number) =>
  [...document.querySelectorAll("tbody tr")].map(
    (tr) => tr.children[colIdx]?.textContent,
  );

describe("AdminBookingsTable — tanstack grid", () => {
  afterEach(cleanup);

  it("renders rows in the server-provided order by default", () => {
    render(createElement(AdminBookingsTable, { rows: ROWS }));
    expect(firstCol(2)).toEqual(["A룸", "B룸", "C룸"]);
  });

  it("header links request a server-side sort that preserves filters", () => {
    render(
      createElement(AdminBookingsTable, {
        rows: ROWS,
        controls: {
          sort: "start",
          dir: "desc",
          q: "김",
          params: { status: "confirmed", branch: "b-uuid" },
        },
      }),
    );
    // active column toggles to the opposite direction, params ride along
    const startLink = screen.getByRole("link", { name: /^시작/ });
    const href = startLink.getAttribute("href")!;
    expect(href).toContain("sort=start");
    expect(href).toContain("dir=asc");
    expect(href).toContain("status=confirmed");
    expect(href).toContain("q=");
    // first click on another column sorts ascending
    const roomLink = screen.getByRole("link", { name: /^룸/ });
    expect(roomLink.getAttribute("href")).toContain("dir=asc");
    // numeric column sorts descending on the first click
    const amountLink = screen.getByRole("link", { name: /^금액/ });
    expect(amountLink.getAttribute("href")).toContain("dir=desc");
  });

  it("exposes aria-sort on the active column header", () => {
    render(
      createElement(AdminBookingsTable, {
        rows: ROWS,
        controls: { sort: "amount", dir: "desc", params: {} },
      }),
    );
    const th = document.querySelector('th[aria-sort="descending"]');
    expect(th).not.toBeNull();
    // rows render in the server-provided order — no client reordering
    expect(firstCol(7)).toEqual(["30,000원", "10,000원", "50,000원"]);
  });

  it("clear-search keeps the filters and the current sort", () => {
    render(
      createElement(AdminBookingsTable, {
        rows: ROWS,
        controls: {
          q: "김",
          sort: "amount",
          dir: "desc",
          params: { status: "confirmed" },
        },
      }),
    );
    const clear = screen.getByRole("link", { name: "검색 해제" });
    const href = clear.getAttribute("href")!;
    expect(href).not.toContain("q=");
    expect(href).toContain("status=confirmed");
    expect(href).toContain("sort=amount");
    expect(href).toContain("dir=desc");
  });

  it("rows are striped and hover-highlighted", () => {
    render(createElement(AdminBookingsTable, { rows: ROWS }));
    const trs = document.querySelectorAll("tbody tr");
    expect(trs.length).toBe(3);
    for (const tr of trs) {
      expect(tr.className).toContain("even:bg-canvas");
      expect(tr.className).toContain("hover:bg-accent-soft");
    }
  });

  it("toolbar merges the date range into the search form", () => {
    render(
      createElement(AdminBookingsTable, {
        rows: ROWS,
        controls: {
          q: "김",
          sort: "start",
          dir: "desc",
          params: {
            branch: "b-uuid",
            from: "2030-01-01",
            to: "2030-01-31",
          },
        },
      }),
    );
    const form = screen.getByRole("search");
    // date inputs live inside the unified search form
    const from = form.querySelector('input[name="from"]');
    const to = form.querySelector('input[name="to"]');
    expect(from?.getAttribute("type")).toBe("date");
    expect(from?.getAttribute("value") ?? from?.getAttribute("defaultValue")).toBe("2030-01-01");
    expect(to?.getAttribute("value") ?? to?.getAttribute("defaultValue")).toBe("2030-01-31");
    // params ride along as hidden inputs — but from/to must not duplicate
    // now that they're visible controls in the same form
    expect(form.querySelectorAll('input[name="from"]').length).toBe(1);
    expect(form.querySelectorAll('input[name="to"]').length).toBe(1);
    // and other filters are still carried
    expect(form.querySelector('input[name="branch"]')?.getAttribute("value")).toBe("b-uuid");
  });

  it("clear-date link drops from/to and keeps the rest", () => {
    render(
      createElement(AdminBookingsTable, {
        rows: ROWS,
        controls: {
          q: "김",
          sort: "amount",
          dir: "desc",
          params: { from: "2030-01-01", to: "2030-01-31", status: "confirmed" },
        },
      }),
    );
    const clear = screen.getByRole("link", { name: "날짜 초기화" });
    const href = clear.getAttribute("href")!;
    expect(href).not.toContain("from=");
    expect(href).not.toContain("to=");
    expect(href).toContain("q=%EA%B9%80");
    expect(href).toContain("status=confirmed");
    expect(href).toContain("sort=amount");
    expect(href).toContain("dir=desc");
    expect(href).not.toContain("page=");
  });

  it("uncontrolled inputs remount when filters change (soft nav)", () => {
    const { rerender } = render(
      createElement(AdminBookingsTable, {
        rows: ROWS,
        controls: { q: "김", params: { from: "2030-01-01" } },
      }),
    );
    const before = screen.getByRole("search");
    expect(
      before.querySelector('input[name="from"]')!.getAttribute("value"),
    ).toBe("2030-01-01");

    rerender(
      createElement(AdminBookingsTable, {
        rows: ROWS,
        controls: { params: {} }, // 날짜 초기화 soft nav
      }),
    );
    const after = screen.getByRole("search");
    expect(after).not.toBe(before);
    expect(
      after.querySelector<HTMLInputElement>('input[name="from"]')!.value,
    ).toBe("");
  });

  it("keeps headers plain when no controls are provided", () => {
    render(createElement(AdminBookingsTable, { rows: ROWS }));
    expect(screen.queryByRole("link", { name: /^시작/ })).toBeNull();
  });

  it("admin nav hides the 데이터 대사 page", () => {
    expect(ADMIN_NAV.map((n) => n.href)).not.toContain("/admin/migration");
    expect(ADMIN_NAV.map((n) => n.label)).not.toContain("데이터 대사");
  });

  it("keeps the empty state", () => {
    render(createElement(AdminBookingsTable, { rows: [] }));
    expect(screen.getByText("조건에 맞는 예약이 없습니다")).toBeTruthy();
  });
});
