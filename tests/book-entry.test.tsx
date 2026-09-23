import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { BookEntryHeader } from "@/components/book-entry-header";

describe("BookEntryHeader", () => {
  it("renders title and branch context with keep-all", () => {
    const html = renderToStaticMarkup(
      createElement(BookEntryHeader, {
        title: "공간 예약",
        subtitle: "합정점의 룸을 선택하세요.",
      }),
    );
    expect(html).toContain("공간 예약");
    expect(html).toContain("합정점의 룸을 선택하세요.");
    expect(html).toContain("break-keep");
    expect(html).toMatch(/text-\[2[28]px\]|text-\[26px\]|text-3xl/);
  });

  it("falls back when no branch subtitle", () => {
    const html = renderToStaticMarkup(
      createElement(BookEntryHeader, {
        title: "공간 예약",
        subtitle: "지점을 선택하세요.",
      }),
    );
    expect(html).toContain("지점을 선택하세요.");
  });
});
