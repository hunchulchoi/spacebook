// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { BookRoomCatalog, type CatalogRoomItem } from "@/components/book-room-catalog";

afterEach(() => {
  cleanup();
});

const MOCK_ROOMS: CatalogRoomItem[] = [
  {
    id: "r-dance",
    name: "댄스 연습실",
    capacity: 8,
    sizeM2: 36,
    hourlyPrice: 18000,
    extraPersonFeeHourly: 5000,
    openHour: 9,
    closeHour: 22,
    photoUrl: "/rooms/dance-practice.jpg",
    photoUrls: ["/rooms/dance-practice.jpg", "/rooms/musical-practice.jpg", "/rooms/studio-room.jpg"],
    amenities: ["전면 거울", "댄스 플로어"],
    availability: "available",
    bufferMinutes: 0,
  },
  {
    id: "r-acting",
    name: "연기 연습실",
    capacity: 10,
    sizeM2: 42,
    hourlyPrice: 22000,
    extraPersonFeeHourly: 5000,
    openHour: 9,
    closeHour: 22,
    photoUrl: "/rooms/acting-practice.jpg",
    amenities: ["암막 커튼", "조명"],
    availability: "available",
    bufferMinutes: 0,
  },
];

describe("BookRoomCatalog", () => {
  it("renders multiple rooms in responsive grid without crashing", () => {
    render(
      <BookRoomCatalog
        branchName="강남점"
        rooms={MOCK_ROOMS}
      />,
    );

    expect(screen.getByText("댄스 연습실")).toBeDefined();
    expect(screen.getByText("연기 연습실")).toBeDefined();
    expect(screen.queryByTestId("room-offcanvas")).toBeNull();
  });

  it("opens offcanvas drawer and preserves existing branch search param", async () => {
    // Set initial window URL with branch parameter
    window.history.replaceState(null, "", "http://localhost:3000/book?branch=b-gangnam");

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          serverNow: new Date().toISOString(),
          dayStarts: [Date.now(), Date.now() + 86400000],
          bookings: [],
        }),
      }),
    );

    render(
      <BookRoomCatalog
        branchName="강남점"
        rooms={MOCK_ROOMS}
      />,
    );

    // Click dance room card
    const danceRoomCard = screen.getByText("댄스 연습실").closest("button");
    expect(danceRoomCard).not.toBeNull();
    fireEvent.click(danceRoomCard!);

    // Offcanvas should now be open
    expect(screen.getByTestId("room-offcanvas")).toBeDefined();
    expect(screen.getByRole("list", { name: "룸 사진" }).querySelectorAll("img")).toHaveLength(3);
    expect(screen.getByRole("button", { name: "닫기" })).toBeDefined();

    // Verify branch param is preserved while room is added
    const currentUrl = new URL(window.location.href);
    expect(currentUrl.searchParams.get("branch")).toBe("b-gangnam");
    expect(currentUrl.searchParams.get("room")).toBe("r-dance");

    vi.unstubAllGlobals();
  });

  it("closes offcanvas drawer when close button is clicked", async () => {
    render(
      <BookRoomCatalog
        branchName="강남점"
        rooms={MOCK_ROOMS}
        initialSelectedRoomId="r-dance"
      />,
    );

    expect(screen.getByTestId("room-offcanvas")).toBeDefined();

    const closeBtn = screen.getByRole("button", { name: "닫기" });
    fireEvent.click(closeBtn);

    await waitFor(() => {
      expect(screen.queryByTestId("room-offcanvas")).toBeNull();
    });
  });

  it("closes drawer when popstate event fires with no room in search params (browser back)", async () => {
    window.history.replaceState(null, "", "http://localhost:3000/book?branch=b-gangnam&room=r-dance");

    render(
      <BookRoomCatalog
        branchName="강남점"
        rooms={MOCK_ROOMS}
      />,
    );

    // Initially opened by url
    expect(screen.getByTestId("room-offcanvas")).toBeDefined();

    // Simulate browser back navigation (url removes room)
    window.history.replaceState(null, "", "http://localhost:3000/book?branch=b-gangnam");
    fireEvent(window, new PopStateEvent("popstate"));

    await waitFor(() => {
      expect(screen.queryByTestId("room-offcanvas")).toBeNull();
    });
  });

  it("displays error message and supports retry when availability fetch fails", async () => {
    let callCount = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(() => {
        callCount++;
        if (callCount === 1) {
          return Promise.resolve({ ok: false, status: 500 });
        }
        return Promise.resolve({
          ok: true,
          json: async () => ({
            serverNow: new Date().toISOString(),
            dayStarts: [Date.now(), Date.now() + 86400000],
            bookings: [],
          }),
        });
      }),
    );

    render(
      <BookRoomCatalog
        branchName="강남점"
        rooms={MOCK_ROOMS}
        initialSelectedRoomId="r-dance"
      />,
    );

    // Should show error and retry button
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "다시 시도" })).toBeDefined();
    });

    // Click retry
    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));

    // Upon retry success, booking step should appear
    await waitFor(() => {
      expect(screen.getByRole("group", { name: "예약 방식" })).toBeDefined();
    });

    vi.unstubAllGlobals();
  });
});
