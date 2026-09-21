import { describe, it, expect } from "vitest";
import { refundRate, refundAmount } from "@/lib/refund";

// 이용일: 2031-07-10 (KST)
const START = new Date("2031-07-10T14:00:00+09:00").getTime();
const kst = (d: string) => new Date(`${d}T00:00:00+09:00`).getTime();
const kstLate = (d: string) => new Date(`${d}T23:59:00+09:00`).getTime();

describe("refundRate — KST 캘린더 D-diff (8일 전 100% / 3일 전 50% / 이후 0%)", () => {
  it("D-8 이상 → 100%, 시각 무관", () => {
    expect(refundRate(START, kst("2031-07-01"))).toBe(100); // D-9
    expect(refundRate(START, kstLate("2031-07-02"))).toBe(100); // D-8 늦은 시각
    expect(refundRate(START, kst("2031-07-02"))).toBe(100); // D-8 자정
  });

  it("D-7~D-3 → 50%", () => {
    expect(refundRate(START, kst("2031-07-03"))).toBe(50); // D-7
    expect(refundRate(START, kst("2031-07-05"))).toBe(50); // D-5
    expect(refundRate(START, kstLate("2031-07-07"))).toBe(50); // D-3 늦은 시각
  });

  it("D-2~당일~이용 후 → 0%", () => {
    expect(refundRate(START, kst("2031-07-08"))).toBe(0); // D-2
    expect(refundRate(START, kst("2031-07-09"))).toBe(0); // D-1
    expect(refundRate(START, kst("2031-07-10"))).toBe(0); // 당일
    expect(refundRate(START, START + 3600_000)).toBe(0); // 이용 후
  });

  it("wall-clock이 아닌 캘린더 기준: 같은 D-3도 시간대 무관하게 동일", () => {
    // D-3 자정 vs D-3 23시 — 둘 다 50%
    expect(refundRate(START, kst("2031-07-07"))).toBe(
      refundRate(START, kstLate("2031-07-07")),
    );
  });
});

describe("refundAmount", () => {
  it("applies rate to total price", () => {
    expect(refundAmount(20000, START, kst("2031-07-01"))).toBe(20000);
    expect(refundAmount(20000, START, kst("2031-07-05"))).toBe(10000);
    expect(refundAmount(20000, START, kst("2031-07-09"))).toBe(0);
  });
});
