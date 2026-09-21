import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { RoomCard, type RoomCardData } from "@/components/room-card";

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

  it("shows photo, name, capacity, size, price", () => {
    expect(html).toContain('src="http://s3.devfor.link/spacebook/rooms/a.jpg"');
    expect(html).toContain("A룸");
    expect(html).toContain("6");
    expect(html).toContain("22");
    expect(html).toContain("15,000");
  });

  it("renders amenity chips accessibly (list + labels)", () => {
    expect(html).toContain("Wi-Fi");
    expect(html).toContain("프로젝터");
    expect(html).toContain("화이트보드");
    expect(html).toContain('role="list"');
    expect(html).toContain('aria-label="편의 시설"');
  });

  it("shows availability badge", () => {
    expect(html).toContain("예약 가능");
  });

  it("shows booked state with booked tokens", () => {
    const booked = renderToStaticMarkup(
      createElement(RoomCard, {
        room: { ...room, availability: "booked" },
      }),
    );
    expect(booked).toContain("예약 완료");
    expect(booked).toContain("slot-booked");
  });

  it("whole card is a single link to room selection (≤2 taps)", () => {
    expect(html).toContain('href="/book/r1"');
  });

  it("has image alt text", () => {
    expect(html).toMatch(/alt="[^"]*A룸[^"]*"/);
  });
});
