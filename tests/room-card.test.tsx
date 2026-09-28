// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { RoomCard, type RoomCardData } from "@/components/room-card";
import { availabilityOf } from "@/lib/availability";
import { remainingFreeRunMs } from "@/lib/room-search";

const room: RoomCardData = {
  id: "r1",
  name: "A룸",
  capacity: 6,
  sizeM2: 22,
  hourlyPrice: 15000,
  photoUrl: "http://s3.devfor.link/spacebook/rooms/a.jpg",
  amenities: ["wifi", "projector", "whiteboard"],
  availability: "available",
};

describe("RoomCard", () => {
  const html = renderToStaticMarkup(createElement(RoomCard, { room }));

  it("shows photo, name, capacity/size/price chips", () => {
    expect(html).toContain('src="http://s3.devfor.link/spacebook/rooms/a.jpg"');
    expect(html).toContain("A룸");
    expect(html).toContain("최대 6명");
    expect(html).toContain("22㎡");
    expect(html).toContain("15,000");
  });

  it("renders spec + amenity chips accessibly (list + labels)", () => {
    expect(html).toContain("Wi-Fi");
    expect(html).toContain("프로젝터");
    expect(html).toContain("화이트보드");
    expect(html).toContain('role="list"');
    expect(html).toContain('aria-label="룸 스펙"');
  });

  it("renders an icon before the label in every spec chip", () => {
    // 2 fixed specs + 3 amenities = 5 chips, each: svg icon then label
    const chips = html.match(/<li[^>]*>[\s\S]*?<\/li>/g) ?? [];
    expect(chips).toHaveLength(5);
    for (const chip of chips) {
      expect(chip).toMatch(/<svg[^>]*aria-hidden="true"[^>]*>[\s\S]*<\/svg>[^<]/);
    }
  });

  it("shows the branch name label when provided (all-branch view)", () => {
    const html = renderToStaticMarkup(
      createElement(RoomCard, {
        room: { ...room, branchName: "강남점" },
      }),
    );
    expect(html).toContain("강남점");
    // without branchName nothing extra renders
    const plain = renderToStaticMarkup(createElement(RoomCard, { room }));
    expect(plain).not.toContain("branch-label");
  });

  it("shows availability badge", () => {
    expect(html).toContain("예약 가능");
  });

  it("shows booked/in_use/blocked states with correct tokens", () => {
    for (const [state, label, cls] of [
      ["booked", "예약 완료", "slot-booked"],
      ["in_use", "이용 중", "slot-inuse"],
      ["blocked", "이용 불가", "slot-blocked"],
    ] as const) {
      const h = renderToStaticMarkup(
        createElement(RoomCard, { room: { ...room, availability: state } }),
      );
      expect(h).toContain(label);
      expect(h).toContain(cls);
    }
  });

  it("renders fallback when no photo", () => {
    const h = renderToStaticMarkup(
      createElement(RoomCard, { room: { ...room, photoUrl: null } }),
    );
    expect(h).toContain("사진 준비 중");
    expect(h).toContain('role="img"');
  });

  it("renders unknown amenity as-is (fallback label)", () => {
    const h = renderToStaticMarkup(
      createElement(RoomCard, { room: { ...room, amenities: ["beam"] } }),
    );
    expect(h).toContain("beam");
  });

  it("whole card is a single link to room selection (≤2 taps)", () => {
    expect(html).toContain('href="/book/r1"');
  });

  it("has spring hover/active feedback and tabular price numerals", () => {
    expect(html).toMatch(/hover:scale-\[1\.0[12]\]|active:scale-\[0\.98\]/);
    expect(html).toMatch(/tabular-nums|font-variant-numeric/);
    expect(html).toMatch(/transition-/);
  });

  it("photo has descriptive Korean alt text", () => {
    expect(html).toContain('alt="A룸 공간 사진"');
  });

  it("labels generated practice photos as example images", () => {
    const h = renderToStaticMarkup(createElement(RoomCard, {
      room: { ...room, photoUrl: "/rooms/dance-practice.jpg" },
    }));
    expect(h).toContain("시연 이미지");
  });
});

describe("RoomCard client fallback behavior", () => {
  afterEach(async () => {
    const { cleanup } = await import("@testing-library/react");
    cleanup();
  });

  it("primary fallback: broken image switches to the practice-room hero", async () => {
    const { render, screen, fireEvent } = await import("@testing-library/react");
    render(createElement(RoomCard, { room }));
    const img = screen.getByRole("img", { name: "A룸 공간 사진" });
    expect(img.getAttribute("src")).toBe("http://s3.devfor.link/spacebook/rooms/a.jpg");

    fireEvent.error(img);
    expect(img.getAttribute("src")).toBe("/spacebook-practice-hero.jpg");
    expect(screen.getByText("시연 이미지")).toBeDefined();
  });

  it("secondary fallback: demo image failure gracefully transitions to text placeholder", async () => {
    const { render, screen, fireEvent } = await import("@testing-library/react");
    render(createElement(RoomCard, { room }));
    const img = screen.getByRole("img", { name: "A룸 공간 사진" });

    // 1st error -> demo image
    fireEvent.error(img);
    expect(img.getAttribute("src")).toBe("/spacebook-practice-hero.jpg");

    // 2nd error -> text placeholder
    fireEvent.error(img);
    expect(screen.queryByRole("img", { name: "A룸 공간 사진" })).toBeNull();
    expect(screen.getByText("사진 준비 중")).toBeDefined();
  });

  it("syncs imgSrc when room.photoUrl prop changes", async () => {
    const { render, screen } = await import("@testing-library/react");
    const { rerender: re } = render(createElement(RoomCard, { room }));
    const img = screen.getByRole("img", { name: "A룸 공간 사진" });
    expect(img.getAttribute("src")).toBe("http://s3.devfor.link/spacebook/rooms/a.jpg");

    re(createElement(RoomCard, { room: { ...room, photoUrl: "https://s3.devfor.link/spacebook/rooms/b.jpg" } }));
    expect(screen.getByRole("img", { name: "A룸 공간 사진" }).getAttribute("src")).toBe("https://s3.devfor.link/spacebook/rooms/b.jpg");
  });
});

describe("availabilityOf", () => {
  it("priority: blocked > in_use > free-run > booked (issue #50)", () => {
    // nothing left to book today → 예약 완료
    expect(availabilityOf([], false)).toBe("booked");
    expect(availabilityOf([{ status: "confirmed" }], false)).toBe("booked");
    // a confirmed booking covers now but evening slots remain → 예약 가능
    expect(availabilityOf([{ status: "confirmed" }], true)).toBe("available");
    // now-overlapping statuses still win regardless of remaining time
    expect(
      availabilityOf([{ status: "confirmed" }, { status: "in_use" }], true),
    ).toBe("in_use");
    expect(
      availabilityOf([{ status: "in_use" }, { status: "blocked" }], true),
    ).toBe("blocked");
    // …even when nothing is left afterwards
    expect(availabilityOf([{ status: "in_use" }], false)).toBe("in_use");
    expect(availabilityOf([{ status: "blocked" }], false)).toBe("blocked");
  });
});

describe("remainingFreeRunMs", () => {
  const H = 3600_000;
  // KST midnight for an arbitrary day (UTC ms)
  const day = Date.UTC(2030, 5, 10, 15); // 2030-06-11 00:00 KST
  const at = (h: number) => day + h * H;

  it("true when a ≥2h run remains after the current booking", () => {
    expect(
      remainingFreeRunMs({
        dayStartMs: day,
        openHour: 9,
        closeHour: 22,
        nowMs: at(18),
        bookings: [{ start: at(14), end: at(20), status: "confirmed" }],
        bufferMin: 0,
      }),
    ).toBe(true);
  });

  it("false when the rest of the day is fully booked", () => {
    expect(
      remainingFreeRunMs({
        dayStartMs: day,
        openHour: 9,
        closeHour: 22,
        nowMs: at(18),
        bookings: [
          { start: at(9), end: at(16), status: "confirmed" },
          { start: at(16), end: at(22), status: "confirmed" },
        ],
        bufferMin: 0,
      }),
    ).toBe(false);
  });

  it("cleaning buffer can consume the last free run", () => {
    expect(
      remainingFreeRunMs({
        dayStartMs: day,
        openHour: 9,
        closeHour: 22,
        nowMs: at(18),
        bookings: [{ start: at(14), end: at(21), status: "confirmed" }],
        bufferMin: 30,
      }),
    ).toBe(false);
  });

  it("false after the room's close time", () => {
    expect(
      remainingFreeRunMs({
        dayStartMs: day,
        openHour: 9,
        closeHour: 22,
        nowMs: at(23),
        bookings: [],
        bufferMin: 0,
      }),
    ).toBe(false);
  });

  it("overnight rooms: window runs into next morning", () => {
    // open 19:00 → 익일 08:00 — at 20:00 with no bookings the window is free
    for (const nowMs of [at(18), at(20)]) {
      expect(
        remainingFreeRunMs({
          dayStartMs: day,
          openHour: 19,
          closeHour: 8,
          nowMs,
          bookings: [],
          bufferMin: 0,
        }),
      ).toBe(true);
    }
    // booked tonight → false
    expect(
      remainingFreeRunMs({
        dayStartMs: day,
        openHour: 19,
        closeHour: 8,
        nowMs: at(20),
        bookings: [
          { start: at(19), end: at(32), status: "confirmed" }, // 19:00→익일08:00
        ],
        bufferMin: 0,
      }),
    ).toBe(false);
  });
});
