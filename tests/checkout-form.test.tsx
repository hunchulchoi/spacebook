import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CheckoutForm } from "@/components/checkout-form";
import { feeBreakdown } from "@/lib/pricing";

const props = {
  roomId: "00000000-0000-4000-8000-000000000001",
  roomName: "테스트룸",
  startAt: "2030-06-01T01:00:00.000Z", // 10:00 KST
  endAt: "2030-06-01T03:00:00.000Z", // 12:00 KST
  partySize: 3,
  mode: "hourly" as const,
  // 2h × 10000: 대여료 20000 + 보증금 30000 = 50000
  fees: feeBreakdown({ hours: 2, hourlyPrice: 10000, partySize: 3 }),
};

const html = renderToStaticMarkup(createElement(CheckoutForm, props));

describe("CheckoutForm", () => {
  it("renders name + phone fields", () => {
    expect(html).toContain('id="checkout-name"');
    expect(html).toContain('id="checkout-phone"');
    expect(html).toContain('type="tel"');
  });

  it("shows summary: time range, party, price", () => {
    expect(html).toContain("10:00–12:00");
    expect(html).toContain("3명");
    expect(html).toContain("50,000원");
  });

  it("shows the fee breakdown rows and per-person share", () => {
    expect(html).toContain("공간 대여료");
    expect(html).toContain("20,000원");
    expect(html).toContain("시설 보증금");
    expect(html).toContain("30,000원");
    expect(html).toContain("퇴실 점검 후"); // refundable note
    expect(html).toContain("1인당 부담");
    expect(html).toContain("16,667원"); // round(50000/3)
  });

  it("shows the extra-person row only when party exceeds the base", () => {
    const extra = renderToStaticMarkup(
      createElement(CheckoutForm, {
        ...props,
        partySize: 6,
        fees: feeBreakdown({
          hours: 2,
          hourlyPrice: 10000,
          partySize: 6,
          capacity: 8,
        }),
      }),
    );
    expect(extra).toContain("추가 인원 요금");
    expect(extra).toContain("20,000원"); // 2 extra × 5,000 × 2h
    expect(html).not.toContain("추가 인원 요금");
  });

  it("pay CTA shows ₩ amount", () => {
    expect(html).toContain("₩50,000 결제하기");
  });

  it("no native dialogs / no multi-datetime inputs", () => {
    expect(html).not.toContain("alert(");
    expect(html).not.toContain('type="datetime-local"');
  });

  it("no raw palette classes", () => {
    expect(html).not.toMatch(
      /(text|bg|border|ring|outline)-(white|black|gray|stone|red|orange|amber|yellow|green|blue|indigo|purple|pink|teal)-\d/,
    );
  });
});
