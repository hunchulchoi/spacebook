// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { HeaderSearch } from "@/components/header-search";

const RESULT = {
  id: "r-dance-1",
  name: "댄스 연습실",
  type: "dance",
  capacity: 8,
  sizeM2: 36,
  hourlyPrice: 18000,
  photoUrl: null,
  amenities: ["전면 거울"],
  branchName: "강남점",
  branchSlug: "강남",
  available: true,
};

function stubFetch(rooms = [RESULT]) {
  const fn = vi.fn(async (_input: RequestInfo | URL) => ({
    ok: true,
    json: async () => ({ rooms }),
  }));
  vi.stubGlobal("fetch", fn);
  return fn;
}

beforeEach(() => {
  stubFetch();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("HeaderSearch", () => {
  it("renders a collapsed search toggle in the header", () => {
    render(<HeaderSearch />);
    expect(
      screen.getByRole("button", { name: "연습실 검색" }),
    ).toBeDefined();
    expect(screen.queryByRole("search")).toBeNull();
  });

  it("looks like a search field, not just an icon (placeholder visible)", () => {
    render(<HeaderSearch />);
    const btn = screen.getByRole("button", { name: "연습실 검색" });
    // the toggle reads like an input: icon + visible placeholder text
    expect(btn.textContent).toContain("연습실 검색");
    expect(btn.querySelector("svg")).not.toBeNull();
  });

  it("opens the panel with keyword/type/party/date filters", async () => {
    render(<HeaderSearch />);
    fireEvent.click(screen.getByRole("button", { name: "연습실 검색" }));

    const panel = await screen.findByRole("search");
    expect(panel.querySelector('input[type="search"]')).not.toBeNull();
    expect(screen.getByLabelText("종류")).toBeDefined();
    expect(screen.getByLabelText("인원")).toBeDefined();
    expect(screen.getByLabelText("날짜")).toBeDefined();
  });

  it("shows the date field as yyyy-mm-dd text, not a native picker", async () => {
    render(<HeaderSearch />);
    fireEvent.click(screen.getByRole("button", { name: "연습실 검색" }));
    await screen.findByRole("search");

    const date = screen.getByLabelText("날짜") as HTMLInputElement;
    expect(date.getAttribute("type")).toBe("text");
    expect(date.getAttribute("placeholder")).toBe("YYYY-MM-DD");
    expect(date.value).toMatch(/^\d{4}-\d{2}-\d{2}$/); // today prefilled

    // digits auto-format with dashes
    fireEvent.change(date, { target: { value: "20300615" } });
    expect(date.value).toBe("2030-06-15");
  });

  it("fetches matching rooms and shows them as branch links", async () => {
    render(<HeaderSearch />);
    fireEvent.click(screen.getByRole("button", { name: "연습실 검색" }));

    const link = await screen.findByRole("link", { name: /댄스 연습실/ });
    expect(link.getAttribute("href")).toBe(
      `/branch/${encodeURIComponent("강남")}?room=r-dance-1`,
    );
    expect(screen.getByText(/강남점/)).toBeDefined();
    expect(screen.getByText(/예약 가능/)).toBeDefined();
  });

  it("sends filters as query params", async () => {
    const fetchMock = stubFetch();
    render(<HeaderSearch />);
    fireEvent.click(screen.getByRole("button", { name: "연습실 검색" }));
    await screen.findByRole("search");

    fireEvent.change(screen.getByLabelText("종류"), {
      target: { value: "vocal" },
    });
    fireEvent.change(screen.getByLabelText("인원"), {
      target: { value: "4" },
    });
    fireEvent.change(screen.getByLabelText("날짜"), {
      target: { value: "2030-06-15" },
    });
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "보컬" },
    });

    await waitFor(() => {
      const urls = fetchMock.mock.calls.map((c) => String(c[0]));
      expect(
        urls.some(
          (u) =>
            u.includes("type=vocal") &&
            u.includes("party=4") &&
            u.includes("date=2030-06-15") &&
            u.includes("q="),
        ),
      ).toBe(true);
    });
  });

  it("flags a malformed date and skips the date param", async () => {
    const fetchMock = stubFetch();
    render(<HeaderSearch />);
    fireEvent.click(screen.getByRole("button", { name: "연습실 검색" }));
    await screen.findByRole("search");

    const date = screen.getByLabelText("날짜") as HTMLInputElement;
    fireEvent.change(date, { target: { value: "2030-13-40" } });

    await waitFor(() => {
      expect(date.getAttribute("aria-invalid")).toBe("true");
      const urls = fetchMock.mock.calls.map((c) => String(c[0]));
      expect(urls.some((u) => u.includes("date=2030-13-40"))).toBe(false);
    });
  });

  it("shows a sold-out badge when the room has no free run that date", async () => {
    stubFetch([{ ...RESULT, available: false }]);
    render(<HeaderSearch />);
    fireEvent.click(screen.getByRole("button", { name: "연습실 검색" }));
    await screen.findByRole("link", { name: /댄스 연습실/ });
    expect(screen.getByText("마감")).toBeDefined();
  });

  it("shows an empty-state message when nothing matches", async () => {
    stubFetch([]);
    render(<HeaderSearch />);
    fireEvent.click(screen.getByRole("button", { name: "연습실 검색" }));
    await screen.findByText("검색 결과가 없습니다");
  });

  it("closes on Escape", async () => {
    render(<HeaderSearch />);
    fireEvent.click(screen.getByRole("button", { name: "연습실 검색" }));
    await screen.findByRole("search");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("search")).toBeNull();
  });
});
