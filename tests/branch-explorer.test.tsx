// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  act,
  waitFor,
} from "@testing-library/react";
import { BranchExplorer } from "@/components/branch-explorer";
import type { CatalogRoomItem } from "@/components/book-room-catalog";

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

const BRANCHES = [
  {
    id: "b-gangnam",
    name: "강남점",
    slug: "강남",
    address: "서울 강남구 테헤란로 1",
    latitude: 37.497952,
    longitude: 127.027619,
    roomCount: 1,
  },
  {
    id: "b-jamsil",
    name: "잠실점",
    slug: "잠실",
    address: "서울 송파구 올림픽로 300",
    latitude: 37.513261,
    longitude: 127.100134,
    roomCount: 1,
  },
];

const room = (id: string, name: string): CatalogRoomItem => ({
  id,
  name,
  capacity: 4,
  sizeM2: 20,
  hourlyPrice: 15000,
  openHour: 9,
  closeHour: 22,
  photoUrl: null,
  amenities: [],
  availability: "available",
});

const ROOMS = {
  "b-gangnam": [room("r-g1", "강남A룸")],
  "b-jamsil": [room("r-j1", "잠실B룸")],
};

function mount(initialBranchId = "b-gangnam") {
  return render(
    <BranchExplorer
      branches={BRANCHES}
      roomsByBranch={ROOMS}
      initialBranchId={initialBranchId}
      kakaoJsKey={undefined}
    />,
  );
}

describe("BranchExplorer — SPA branch switching", () => {
  it("defaults to 전체 (all branches) — rooms from every branch (issue: 전체 default)", () => {
    render(
      <BranchExplorer
        branches={BRANCHES}
        roomsByBranch={ROOMS}
        kakaoJsKey={undefined}
      />,
    );
    expect(screen.getByText("강남A룸")).toBeDefined();
    expect(screen.getByText("잠실B룸")).toBeDefined();
    expect(screen.getByTestId("branch-chip-all").getAttribute("aria-current")).toBe("true");
    expect(screen.getByText(/전체 지점의 룸을 선택하세요/)).toBeDefined();
  });

  it("전체 chip switches back to the all-branch view via /branch/all", () => {
    mount();
    // on a specific branch first, then back to all
    fireEvent.click(screen.getByTestId("branch-chip-all"));
    expect(screen.getByText("강남A룸")).toBeDefined();
    expect(screen.getByText("잠실B룸")).toBeDefined();
    expect(decodeURIComponent(window.location.pathname)).toBe("/branch/all");
  });

  it("restores 전체 on browser back to /branch/all", () => {
    mount();
    fireEvent.click(screen.getByTestId("branch-chip-b-jamsil"));
    expect(screen.getByText("잠실B룸")).toBeDefined();
    expect(screen.queryByText("강남A룸")).toBeNull();

    window.history.pushState(null, "", "/branch/all");
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });

    expect(screen.getByText("강남A룸")).toBeDefined();
    expect(screen.getByText("잠실B룸")).toBeDefined();
  });

  it("renders the initially selected branch rooms", () => {
    mount();
    expect(screen.getByText("음악 연습실 예약")).toBeDefined();
    expect(screen.getByText("강남A룸")).toBeDefined();
    expect(screen.queryByText("잠실B룸")).toBeNull();
    expect(screen.getByText(/강남점의 룸을 선택하세요/)).toBeDefined();
  });

  it("switches branch client-side via chip without navigation and updates the URL", () => {
    mount();
    fireEvent.click(screen.getByTestId("branch-chip-b-jamsil"));

    expect(screen.getByText("잠실B룸")).toBeDefined();
    expect(screen.queryByText("강남A룸")).toBeNull();
    expect(decodeURIComponent(window.location.pathname)).toBe("/branch/잠실");
    expect(window.location.search).toBe("");
  });

  it("switches branch via map footer selector", () => {
    mount();
    fireEvent.click(screen.getByTestId("map-select-b-jamsil"));
    expect(screen.getByText("잠실B룸")).toBeDefined();
    expect(decodeURIComponent(window.location.pathname)).toBe("/branch/잠실");
  });

  it("restores the branch on browser back (popstate)", () => {
    mount();
    fireEvent.click(screen.getByTestId("branch-chip-b-jamsil"));
    expect(screen.getByText("잠실B룸")).toBeDefined();

    // simulate browser back
    window.history.pushState(null, "", "/branch/%EA%B0%95%EB%82%A8");
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });

    expect(screen.getByText("강남A룸")).toBeDefined();
    expect(screen.queryByText("잠실B룸")).toBeNull();
  });

  it("drops a stale ?room= param when switching branches", () => {
    window.history.replaceState(null, "", "/branch/강남?room=r-g1");
    mount();
    fireEvent.click(screen.getByTestId("branch-chip-b-jamsil"));

    expect(window.location.search).toBe("");
    expect(decodeURIComponent(window.location.pathname)).toBe("/branch/잠실");
  });

  it("does not seed the room drawer with a room from another branch", async () => {
    const fetchSpy = vi.fn().mockRejectedValue(new Error("no-network"));
    vi.stubGlobal("fetch", fetchSpy);

    // initialRoomId belongs to 잠실 but initial branch is 강남
    const { rerender } = render(
      <BranchExplorer
        branches={BRANCHES}
        roomsByBranch={ROOMS}
        initialBranchId="b-gangnam"
        initialRoomId="r-j1"
      />,
    );

    // invalid room must not be selected or fetched
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();

    rerender(
      <BranchExplorer
        branches={BRANCHES}
        roomsByBranch={ROOMS}
        initialBranchId="b-gangnam"
        initialRoomId="r-j1"
      />,
    );
    vi.unstubAllGlobals();
  });

  it("opens the room drawer for a ?room deep link in the all view", async () => {
    const fetchSpy = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ dayStarts: ["2030-01-01T00:00:00Z"], bookings: [] }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchSpy);

    render(
      <BranchExplorer
        branches={BRANCHES}
        roomsByBranch={ROOMS}
        initialBranchId="all"
        initialRoomId="r-j1"
      />,
    );

    await waitFor(() =>
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining("/api/rooms/r-j1/availability"),
        expect.anything(),
      ),
    );
    vi.unstubAllGlobals();
  });

  it("opens the room drawer for a valid ?room deep link on the initial branch", async () => {
    const fetchSpy = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ dayStarts: ["2030-01-01T00:00:00Z"], bookings: [] }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchSpy);

    render(
      <BranchExplorer
        branches={BRANCHES}
        roomsByBranch={ROOMS}
        initialBranchId="b-gangnam"
        initialRoomId="r-g1"
      />,
    );

    // drawer opens and fetches availability for the valid room
    await waitFor(() =>
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining("/api/rooms/r-g1/availability"),
        expect.anything(),
      ),
    );
    vi.unstubAllGlobals();
  });
});
