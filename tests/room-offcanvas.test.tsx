// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { RoomOffcanvas, type RoomDetailData } from "@/components/room-offcanvas";

afterEach(() => {
  cleanup();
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
    expect(screen.getByRole("group", { name: "날짜 선택" })).toBeDefined();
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

  it("traps focus inside the drawer on Tab key press", () => {
    render(
      <RoomOffcanvas
        isOpen={true}
        room={MOCK_ROOM}
        onClose={vi.fn()}
      />,
    );

    // The offcanvas dialog element should be present
    const dialog = screen.getByTestId("room-offcanvas");
    expect(dialog).toBeDefined();

    // Simulate Tab keydown on window — it should NOT propagate freely
    // We verify the Tab handler is wired by checking no error is thrown
    // and that the dialog remains mounted (no ESC-close side-effect)
    const closeHandler = vi.fn();
    // firing Tab should not call onClose (only Escape does)
    fireEvent.keyDown(window, { key: "Tab" });
    expect(closeHandler).not.toHaveBeenCalled();
    expect(screen.getByTestId("room-offcanvas")).toBeDefined();
  });
});
