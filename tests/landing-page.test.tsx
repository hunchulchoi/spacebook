import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { LandingPage } from "@/components/landing-page";

describe("LandingPage", () => {
  const html = renderToStaticMarkup(createElement(LandingPage));

  it("puts Spacebook brand at hero level, not only in nav", () => {
    expect(html).toMatch(/<h1[^>]*>[\s\S]*Spacebook[\s\S]*<\/h1>/);
    expect(html).toContain('data-brand-symbol="spacebook"');
  });

  it("primary CTA goes to /book with prominent sizing", () => {
    expect(html).toContain('href="/book"');
    expect(html).toMatch(/예약하기|룸 고르기|지금 예약/);
    expect(html).toMatch(/px-8|py-4|text-\[1[67]px\]|text-lg/);
  });

  it("uses semantic landmarks and lang-friendly Korean keep-all", () => {
    expect(html).toContain("<main");
    expect(html).toContain("<nav");
    expect(html).toContain("<footer");
    expect(html).toContain("break-keep");
  });

  it("avoids AI purple palette and raw Tailwind color utilities", () => {
    expect(html).not.toMatch(
      /(text|bg|border|ring|outline|from|to|via)-(purple|violet|indigo)-\d/,
    );
    expect(html).not.toMatch(
      /(text|bg|border|ring|outline)-(white|black|gray|stone|red|orange|amber|yellow|green|blue|pink|teal)-\d/,
    );
  });

  it("features section is a bento grid, not three equal cards", () => {
    expect(html).toContain('aria-label="주요 기능"');
    expect(html).toMatch(/grid-cols-|col-span-/);
    expect(html).not.toMatch(/grid-cols-3(?!\s)/);
  });

  it("has scroll-reveal hooks and spring hover on interactive CTAs", () => {
    expect(html).toContain("data-reveal");
    expect(html).toMatch(/hover:scale-\[1\.02\]|active:scale-\[0\.98\]/);
  });

  it("copy stays concrete Korean without AI clichés", () => {
    expect(html).not.toMatch(/혁신적인|원활한|차세대|게임 체인저|한 차원 높은/);
    expect(html).toMatch(/시간 단위|도어락|예약/);
    expect(html).not.toMatch(/알림으로 도착|알림톡으로 발송/);
  });

  it("uses local spacebook hero image instead of external picsum placeholder", () => {
    expect(html).toMatch(/background-image:[^"]*spacebook-practice-hero\.jpg/);
    expect(html).not.toContain("picsum.photos");
  });

  it("uses the shared customer header and navigation links", () => {
    expect(html).toContain('aria-label="주 메뉴"');
    expect(html).toContain('aria-label="모바일 메뉴"');
    expect(html).toContain('aria-label="연습실 검색"');
    expect(html).toContain('href="/book/lookup"');
    expect(html).not.toContain('aria-label="랜딩 메뉴"');
  });

  it("describes music practice spaces instead of generic rentals", () => {
    for (const discipline of ["보컬", "악기", "합주"]) {
      expect(html).toContain(discipline);
    }
    expect(html).not.toMatch(/댄스|연기|뮤지컬|회의실|미팅룸|세미나룸/);
    expect(html).not.toMatch(/춤과 노래/);
  });

  it("centers the service story on music practice rooms", () => {
    expect(html).toMatch(/음악 연습실|합주실/);
    expect(html).not.toMatch(/공간 대여/);
  });

  it("offers dark mode on the landing page too", () => {
    expect(html).toContain('aria-label="화면 테마 전환"');
  });

  it("keeps high contrast fills and photo scrims stable in either theme", () => {
    expect(html).toContain("bg-inverse-surface");
    expect(html).toContain("from-scrim/85");
    expect(html).toContain("text-inverse-ink");
    expect(html).not.toContain("bg-ink px-6 py-10");
  });

  it("keeps landing sections compact without large empty spacing", () => {
    expect(html).toContain("px-4 py-10 sm:px-6 md:py-12");
    expect(html).toContain("space-y-6 md:space-y-8");
    expect(html).not.toContain("py-16 sm:px-6 md:py-20");
  });
});


describe("LandingPage section alignment", () => {
  const html = renderToStaticMarkup(createElement(LandingPage));

  it("keeps every process step on the same number and copy columns", () => {
    expect(html).toContain("md:grid-cols-12");
    expect(html).toContain("md:col-span-2");
    expect(html).toContain("md:col-span-8 md:col-start-3");
    expect(html).not.toContain("md:text-right");
    expect(html).not.toContain("md:col-start-11");
  });
});
