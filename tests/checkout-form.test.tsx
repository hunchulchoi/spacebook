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
  // 2h × 10000: subtotal 20000 + 청소비 5000 + 수수료 1000 = 26000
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
    expect(html).toContain("26,000원");
  });

  it("shows the fee breakdown rows and per-person share", () => {
    expect(html).toContain("이용료");
    expect(html).toContain("20,000원");
    expect(html).toContain("청소비");
    expect(html).toContain("5,000원");
    expect(html).toContain("서비스 수수료");
    expect(html).toContain("1,000원");
    expect(html).toContain("1인당 부담");
    expect(html).toContain("8,667원"); // round(26000/3)
  });

  it("pay CTA shows ₩ amount", () => {
    expect(html).toContain("₩26,000 결제하기");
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
