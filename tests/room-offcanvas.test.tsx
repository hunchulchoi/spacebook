// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { RoomOffcanvas, type RoomDetailData } from "@/components/room-offcanvas";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const MOCK_ROOM: RoomDetailData = {
  id: "room-dance-1",
  name: "댄스 연습실",
  branchName: "강남점",
  capacity: 8,
  sizeM2: 36,
  hourlyPrice: 18000,
  extraPersonFeeHourly: 5000,
  openHour: 9,
  closeHour: 22,
  photoUrl: "/rooms/dance-practice.jpg",
  photoUrls: ["/rooms/dance-practice.jpg", "/rooms/studio-room.jpg", "/rooms/meeting-room-a.jpg"],
  amenities: ["전면 거울", "댄스 플로어", "블루투스 스피커"],
  bufferMinutes: 0,
};

describe("RoomOffcanvas", () => {
  it("does not render contents when isOpen is false", () => {
    render(
      <RoomOffcanvas
        isOpen={false}
        room={MOCK_ROOM}
        onClose={vi.fn()}
      />,
    );

    expect(screen.queryByTestId("room-offcanvas")).toBeNull();
  });

  it("renders room details, photos, specs, and branch name when isOpen is true", () => {
    render(
      <RoomOffcanvas
        isOpen={true}
        room={MOCK_ROOM}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByTestId("room-offcanvas")).toBeDefined();
    expect(screen.getAllByText("댄스 연습실").length).toBeGreaterThan(0);
    expect(screen.getByText("강남점")).toBeDefined();
    expect(screen.getByText(/18,000원/)).toBeDefined();
    expect(screen.getByText(/최대 8명/)).toBeDefined();
    expect(screen.getByText(/36㎡/)).toBeDefined();
    expect(screen.getByText("전면 거울")).toBeDefined();
    expect(screen.getByText("댄스 플로어")).toBeDefined();
  });

  it("renders a decorative icon inside every spec chip", () => {
    render(
      <RoomOffcanvas
        isOpen={true}
        room={MOCK_ROOM}
        onClose={vi.fn()}
      />,
    );

    for (const label of ["최대 8명", "36㎡", "전면 거울", "댄스 플로어", "블루투스 스피커"]) {
      const chip = screen.getByText(label);
      expect(chip.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    }
  });

  it("shows every photo attached to the room", () => {
    render(<RoomOffcanvas isOpen room={MOCK_ROOM} onClose={vi.fn()} />);

    const gallery = screen.getByRole("list", { name: "룸 사진" });
    expect(gallery.querySelectorAll("img")).toHaveLength(3);
    expect(gallery.querySelector('img[src="/rooms/meeting-room-a.jpg"]')).not.toBeNull();
    expect(gallery.getAttribute("tabindex")).toBe("0");
    expect(gallery.getAttribute("aria-keyshortcuts")).toContain("ArrowRight");
    expect(screen.getAllByText("시연 이미지")).toHaveLength(3);
  });

  it("uses the legacy cover image when photoUrls are missing", () => {
    const legacyRoom: RoomDetailData = { ...MOCK_ROOM, photoUrls: undefined };
    render(<RoomOffcanvas isOpen room={legacyRoom} onClose={vi.fn()} />);

    const gallery = screen.getByRole("list", { name: "룸 사진" });
    expect(gallery.querySelectorAll("img")).toHaveLength(1);
    expect(gallery.querySelector('img[src="/rooms/dance-practice.jpg"]')).not.toBeNull();
  });

  it("animates the drawer entering from the right and fades in its backdrop", () => {
    render(
      <RoomOffcanvas
        isOpen={true}
        room={MOCK_ROOM}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByTestId("room-offcanvas").className).toContain(
      "offcanvas-panel-enter",
    );
    expect(screen.getByTestId("offcanvas-backdrop").className).toContain(
      "offcanvas-backdrop-enter",
    );
  });

  it("never overflows the viewport on mobile — panel fits inside the gutter (issue #52)", () => {
    render(
      <RoomOffcanvas isOpen={true} room={MOCK_ROOM} onClose={vi.fn()} />,
    );
    const aside = screen.getByTestId("room-offcanvas");
    // w-screen on the aside ignores the container's pl-6 gutter → at
    // 390px the panel stuck out 24px to the right. The container owns
    // the viewport width; the aside must fill the *remaining* box.
    // (split-checks: substring matches would also pass on "max-w-full")
    expect(aside.className.split(/\s+/)).not.toContain("w-screen");
    expect(aside.className.split(/\s+/)).toContain("w-full");
    // desktop caps + the gutter must survive — dropping either regresses
    expect(aside.className).toContain("max-w-[560px]");
    const container = aside.parentElement!;
    expect(container.className.split(/\s+/)).toContain("w-screen");
    expect(container.className).toContain("justify-end");
    expect(container.className).toContain("pl-6");
    // the full-viewport container must not swallow backdrop clicks —
    // empty area passes through, the panel still receives events
    expect(container.className).toContain("pointer-events-none");
    expect(aside.className).toContain("pointer-events-auto");
  });

  it("clears the delayed focus move when the drawer closes before it fires", () => {
    vi.useFakeTimers();
    const props = { room: MOCK_ROOM, onClose: vi.fn() };
    const { rerender } = render(<RoomOffcanvas isOpen {...props} />);

    expect(vi.getTimerCount()).toBeGreaterThan(0);
    rerender(<RoomOffcanvas isOpen={false} {...props} />);

    expect(vi.getTimerCount()).toBe(0);
  });

  it("keeps the reduced-motion override after the entrance animation rules", () => {
    const css = readFileSync("app/globals.css", "utf8");
    const animationRule = css.indexOf(
      ".offcanvas-panel-enter {\n  animation: offcanvas-panel-enter",
    );
    const reducedMotionRule = css.lastIndexOf(
      "@media (prefers-reduced-motion: reduce)",
    );

    expect(animationRule).toBeGreaterThanOrEqual(0);
    expect(reducedMotionRule).toBeGreaterThan(animationRule);
    expect(css.slice(reducedMotionRule)).toMatch(
      /\.offcanvas-panel-enter,[\s\S]*?\.offcanvas-backdrop-enter\s*\{\s*animation: none;/,
    );
    expect(css).toMatch(
      /@keyframes offcanvas-panel-enter\s*\{[\s\S]*?from\s*\{[^}]*transform: translateX\(100%\);[\s\S]*?to\s*\{[^}]*transform: translateX\(0\);/,
    );
    expect(css).toMatch(
      /@keyframes offcanvas-backdrop-enter\s*\{[\s\S]*?from\s*\{[^}]*opacity: 0;[\s\S]*?to\s*\{[^}]*opacity: 1;/,
    );
  });

  it("calls onClose when the close button is clicked", () => {
    const handleClose = vi.fn();
    render(
      <RoomOffcanvas
        isOpen={true}
        room={MOCK_ROOM}
        onClose={handleClose}
      />,
    );

    const closeBtn = screen.getByRole("button", { name: "닫기" });
    fireEvent.click(closeBtn);

    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it("calls onClose when backdrop overlay is clicked", () => {
    const handleClose = vi.fn();
    render(
      <RoomOffcanvas
        isOpen={true}
        room={MOCK_ROOM}
        onClose={handleClose}
      />,
    );

    const backdrop = screen.getByTestId("offcanvas-backdrop");
    fireEvent.click(backdrop);

    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it("calls onClose when ESC key is pressed", () => {
    const handleClose = vi.fn();
    render(
      <RoomOffcanvas
        isOpen={true}
        room={MOCK_ROOM}
        onClose={handleClose}
      />,
    );

    fireEvent.keyDown(window, { key: "Escape" });

    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it("renders slot booking interface inside offcanvas when slot availability is provided", () => {
    render(
      <RoomOffcanvas
        isOpen={true}
        room={MOCK_ROOM}
        onClose={vi.fn()}
        availability={{
          dayStartsUtcMs: [Date.now(), Date.now() + 86400000],
          bookings: [],
        }}
      />,
    );

    // BookingStep controls should appear inside offcanvas
    expect(screen.getByRole("group", { name: "예약 방식" })).toBeDefined();
    // hourly mode renders the date×time timetable grid
    expect(
      screen.getByRole("grid", { name: "날짜·시간 선택" }),
    ).toBeDefined();
  });

  it("displays error message and calls onRetry when retry button is clicked", () => {
    const handleRetry = vi.fn();
    render(
      <RoomOffcanvas
        isOpen={true}
        room={MOCK_ROOM}
        onClose={vi.fn()}
        errorMessage="예약 가능 시간 정보를 불러오지 못했습니다."
        onRetry={handleRetry}
      />,
    );

    expect(
      screen.getByText("예약 가능 시간 정보를 불러오지 못했습니다."),
    ).toBeDefined();

    const retryBtn = screen.getByRole("button", { name: "다시 시도" });
    fireEvent.click(retryBtn);

    expect(handleRetry).toHaveBeenCalledTimes(1);
  });

  it("wraps focus between the first and last drawer controls", () => {
    vi.spyOn(HTMLElement.prototype, "offsetParent", "get").mockImplementation(
      function (this: HTMLElement) {
        return this.parentElement;
      },
    );
    render(
      <RoomOffcanvas
        isOpen={true}
        room={MOCK_ROOM}
        onClose={vi.fn()}
        availability={{ dayStartsUtcMs: [Date.now(), Date.now() + 86400000], bookings: [] }}
      />,
    );

    const dialog = screen.getByTestId("room-offcanvas");
    const focusable = Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((element) => element.offsetParent !== null);
    const first = focusable[0];
    const last = focusable.at(-1);
    expect(last).toBeDefined();
    expect(focusable.length).toBeGreaterThan(1);

    first.focus();
    fireEvent.keyDown(window, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(last);

    last?.focus();
    fireEvent.keyDown(window, { key: "Tab" });
    expect(document.activeElement).toBe(first);
  });
});
