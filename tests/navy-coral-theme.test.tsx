import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { BookingStep } from "@/components/booking-step";
import { BrandSymbol } from "@/components/brand-logo";

const css = readFileSync("app/globals.css", "utf8");
const icon = readFileSync("app/icon.svg", "utf8");
const logo = readFileSync("public/spacebook-logo.svg", "utf8");
const map = readFileSync("components/kakao-branch-map.tsx", "utf8");

function contrast(a: string, b: string): number {
  const luminance = (hex: string) => {
    const rgb = hex.match(/[0-9a-f]{2}/gi)!.map((pair) => parseInt(pair, 16) / 255);
    const linear = rgb.map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
  };
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

describe("navy and coral reservation theme", () => {
  it("uses the agreed light palette and a readable coral text tone", () => {
    expect(css).toMatch(/--canvas:\s*#f7f8fa/i);
    expect(css).toMatch(/--ink:\s*#1e2a4a/i);
    expect(css).toMatch(/--accent:\s*#ff6b5b/i);
    expect(css).toMatch(/--accent-ink:\s*#[0-9a-f]{6}/i);
    expect(css).not.toMatch(/#0f766e|#065f46|#ecfdf5/i);
    expect(icon).toContain("#1E2A4A");
    expect(logo).not.toMatch(/#0f766e/i);
    expect(map).not.toMatch(/#0f766e|15,118,110|#0284c7/i);
    const bookedBg = css.match(/--slot-booked-bg:\s*(#[0-9a-f]{6})/i)?.[1];
    const bookedInk = css.match(/--slot-booked-ink:\s*(#[0-9a-f]{6})/i)?.[1];
    expect(contrast(bookedBg!, bookedInk!)).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#ff6b5b", "#1e2a4a")).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps the actual header mark legible in both themes", () => {
    const html = renderToStaticMarkup(createElement(BrandSymbol));
    expect(html).toContain('fill="#1E2A4A"');
    expect(html).toContain('stroke="#FF6B5B"');
  });

  it("shows available, booked, and selected time cells with distinct cues", () => {
    const d0 = Date.UTC(2026, 0, 6) - 9 * 60 * 60 * 1000;
    const html = renderToStaticMarkup(createElement(BookingStep, {
      roomId: "00000000-0000-4000-8000-000000000001",
      roomName: "연습실",
      capacity: 4,
      hourlyPrice: 10000,
      openHour: 9,
      closeHour: 12,
      dayStartsUtcMs: [d0],
      nowMs: d0,
      bookings: [{
        start: new Date(d0 + 10 * 60 * 60 * 1000).toISOString(),
        end: new Date(d0 + 11 * 60 * 60 * 1000).toISOString(),
        status: "confirmed",
      }],
    }));
    expect(html).toContain("bg-slot-available-bg");
    expect(html).toContain("border-slot-available-border");
    expect(html).toContain("bg-slot-booked-bg");
    expect(html).toContain("outline-accent");
    expect(html).toContain('aria-pressed="false"');
  });
});
