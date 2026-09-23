// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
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

  it("sorts a column ascending then descending on header clicks", () => {
    render(createElement(AdminBookingsTable, { rows: ROWS }));
    const startHeader = screen.getByRole("button", { name: /^시작/ });

    fireEvent.click(startHeader); // asc
    expect(firstCol(3)).toEqual([
      "2030-01-09 10:00",
      "2030-01-10 09:00",
      "2030-01-11 14:00",
    ]);

    fireEvent.click(startHeader); // desc
    expect(firstCol(3)).toEqual([
      "2030-01-11 14:00",
      "2030-01-10 09:00",
      "2030-01-09 10:00",
    ]);
  });

  it("exposes aria-sort on the active column header", () => {
    render(createElement(AdminBookingsTable, { rows: ROWS }));
    const amount = screen.getByRole("button", { name: /^금액/ });
    // numeric columns sort descending on the first click (tanstack default)
    fireEvent.click(amount);
    const th = document.querySelector(
      'th[aria-sort="descending"], th[aria-sort="ascending"]',
    );
    expect(th).not.toBeNull();
    expect(firstCol(7)).toEqual(["50,000원", "30,000원", "10,000원"]);
    // second click flips to ascending
    fireEvent.click(amount);
    expect(firstCol(7)).toEqual(["10,000원", "30,000원", "50,000원"]);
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
