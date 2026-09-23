// @vitest-environment jsdom
/**
 * SPACEBOOK-26 — slot selection is a client-state transition, never a
 * document navigation. Proves: (a) chip interaction only touches the
 * History API, (b) back/forward restores or recovers the selection,
 * (c) availability refresh patches chips in place with loading/error
 * affordances.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  act,
  waitFor,
} from "@testing-library/react";
import { createElement, Fragment } from "react";
import { BookingStep } from "@/components/booking-step";
import { ToastHost } from "@/components/toast";

const H = 3600_000;
const d0 = Date.UTC(2030, 0, 5, 15, 0, 0); // KST 2030-01-06 00:00
const d1 = d0 + 24 * H;

const props = {
  roomId: "r1",
  roomName: "A룸",
  capacity: 6,
  hourlyPrice: 15000,
  openHour: 9,
  closeHour: 18,
  dayStartsUtcMs: [d0, d1] as [number, number],
  nowMs: d0, // KST midnight — every chip is in the future
  bookings: [
    {
      start: new Date(d0 + 12 * H).toISOString(),
      end: new Date(d0 + 13 * H).toISOString(),
      status: "confirmed",
    },
  ],
};

const chip = (label: string) =>
  screen.getByRole("button", { name: label }) as HTMLButtonElement;

const iso = (kstHour: number) => new Date(d0 + kstHour * H).toISOString();

function mount(el = createElement(BookingStep, props)) {
  return render(createElement(Fragment, null, el, createElement(ToastHost)));
}

describe("SPACEBOOK-26 no-reload slot selection", () => {
  beforeEach(() => {
    history.replaceState(null, "", "/book/r1");
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("chip selection updates URL via History API — no document navigation", async () => {
    const pagehide = vi.fn();
    const unload = vi.fn();
    const beforeunload = vi.fn();
    window.addEventListener("pagehide", pagehide);
    window.addEventListener("unload", unload);
    window.addEventListener("beforeunload", beforeunload);
    const pushSpy = vi.spyOn(history, "pushState");

    mount();
    const c9 = chip("09:00");
    c9.focus();
    fireEvent.click(c9); // expands to the 2h minimum: 09:00–11:00

    // in-place update: URL carries the selection, path unchanged
    expect(location.pathname).toBe("/book/r1");
    expect(location.search).toContain(`start=${encodeURIComponent(iso(9))}`);
    expect(location.search).toContain(`end=${encodeURIComponent(iso(11))}`);
    expect(pushSpy).toHaveBeenCalled();

    // no document lifecycle events fired — the page was never replaced
    expect(pagehide).not.toHaveBeenCalled();
    expect(unload).not.toHaveBeenCalled();
    expect(beforeunload).not.toHaveBeenCalled();

    // focus stays on the chip; summary/price update in place
    expect(document.activeElement).toBe(c9);
    expect(chip("09:00").getAttribute("aria-pressed")).toBe("true");
    expect(chip("10:30").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getAllByText(/09:00–11:00/).length).toBeGreaterThan(0);
    // chips are buttons, not submit controls or links
    expect(chip("09:00").getAttribute("type")).toBe("button");
  });

  it("changing the selection keeps entered state — no form reset", () => {
    mount();
    fireEvent.click(chip("09:00"));
    fireEvent.click(screen.getByRole("button", { name: "인원 증가" }));
    fireEvent.click(chip("13:00")); // re-pick elsewhere

    expect(chip("13:00").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("5명")).toBeTruthy(); // party preserved
    expect(screen.getAllByText(/13:00–15:00/).length).toBeGreaterThan(0);
  });

  it("browser back/forward restores the selection from URL state", () => {
    mount();
    fireEvent.click(chip("13:00")); // 13:00–15:00 committed + pushed

    // simulate back: earlier entry's URL + popstate
    act(() => {
      history.replaceState(
        null,
        "",
        `/book/r1?room=r1&mode=hourly&day=0&party=4&start=${encodeURIComponent(iso(9))}&end=${encodeURIComponent(iso(11))}`,
      );
      window.dispatchEvent(new PopStateEvent("popstate"));
    });

    for (const t of ["09:00", "09:30", "10:00", "10:30"]) {
      expect(chip(t).getAttribute("aria-pressed")).toBe("true");
    }
    expect(chip("13:00").getAttribute("aria-pressed")).toBe("false");
    expect(screen.getAllByText(/09:00–11:00/).length).toBeGreaterThan(0);
  });

  it("drag commit pushes once — real history.back() restores the prior pick", async () => {
    mount();
    fireEvent.click(chip("09:00")); // pushed: 09:00–11:00

    // drag 13:00 → 15:00: elementFromPoint is stubbed (jsdom returns null)
    const origEFP = document.elementFromPoint;
    fireEvent.pointerDown(chip("13:00"));
    document.elementFromPoint = () => chip("15:00");
    fireEvent.pointerMove(window, { clientX: 5, clientY: 5 });
    document.elementFromPoint = origEFP;
    fireEvent.pointerUp(window); // commit: 13:00–15:30, pushed
    expect(chip("13:00").getAttribute("aria-pressed")).toBe("true");

    await act(async () => {
      history.back();
      await new Promise((r) => setTimeout(r, 0));
    });
    // back must land on the pre-drag committed entry, not a drag frame
    for (const t of ["09:00", "09:30", "10:00", "10:30"]) {
      expect(chip(t).getAttribute("aria-pressed")).toBe("true");
    }
    expect(chip("13:00").getAttribute("aria-pressed")).toBe("false");
  });

  it("restored/shared URLs still enforce the 2h minimum", () => {
    // 30-min doctored selection boxed in by bookings on both sides
    // (12:00–13:00 and 16:00–18:00) → cannot expand → blocked inline
    history.replaceState(
      null,
      "",
      `/book/r1?room=r1&mode=hourly&day=0&party=4&start=${encodeURIComponent(iso(15))}&end=${encodeURIComponent(iso(15.5))}`,
    );
    mount(
      createElement(BookingStep, {
        ...props,
        bookings: [
          ...props.bookings,
          { start: iso(14), end: iso(15), status: "confirmed" },
          { start: iso(16), end: iso(18), status: "confirmed" },
        ],
      }),
    );
    expect(
      screen.getByRole("link", { name: "다음" }).getAttribute("aria-disabled"),
    ).toBe("true");
    expect(
      screen.getAllByText(/최소 2시간|다시 선택/).length,
    ).toBeGreaterThan(0);
  });

  it("shared link hydrates the selection on mount and keeps the URL", () => {
    history.replaceState(
      null,
      "",
      `/book/r1?room=r1&mode=hourly&day=0&party=3&start=${encodeURIComponent(iso(14))}&end=${encodeURIComponent(iso(16))}`,
    );
    mount();
    for (const t of ["14:00", "14:30", "15:00", "15:30"]) {
      expect(chip(t).getAttribute("aria-pressed")).toBe("true");
    }
    // the pre-hydration URL write must not have wiped the shared params
    expect(location.search).toContain("start=");
    expect(location.search).toContain("end=");
    expect(screen.getByText("3명")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "다음" }).getAttribute("aria-disabled"),
    ).toBe("false");
  });

  it("date strip offers the full horizon — a far date retargets slots + URL", () => {
    const days14 = Array.from({ length: 14 }, (_, i) => d0 + i * 24 * H);
    mount(
      createElement(BookingStep, { ...props, dayStartsUtcMs: days14 }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: /^화 · 1\/8$/ }),
    ); // day 2
    expect(location.search).toContain("day=2");
    expect(
      screen
        .getByRole("button", { name: /^화 · 1\/8$/ })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(chip("09:00")).toBeTruthy(); // slots re-rendered for that date
  });

  it("shared URL with day=N (beyond tomorrow) selects that horizon date", () => {
    const days14 = Array.from({ length: 14 }, (_, i) => d0 + i * 24 * H);
    history.replaceState(null, "", "/book/r1?day=4&party=2");
    mount(
      createElement(BookingStep, { ...props, dayStartsUtcMs: days14 }),
    );
    expect(
      screen.getByRole("button", { name: /1\/10/ }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(screen.getByText("2명")).toBeTruthy();
  });

  it("clicking a cell in a later day's column selects it directly", () => {
    const days14 = Array.from({ length: 14 }, (_, i) => d0 + i * 24 * H);
    mount(
      createElement(BookingStep, {
        ...props,
        dayStartsUtcMs: days14,
        bookings: [],
      }),
    );
    // day-3 (1/9) 10:00 cell → expands to the 2h minimum on that day
    fireEvent.click(screen.getByRole("button", { name: /1\/9 10:00/ }));
    expect(location.search).toContain("day=3");
    expect(location.search).toContain(
      `start=${encodeURIComponent(new Date(d0 + 3 * 24 * H + 10 * H).toISOString())}`,
    );
    expect(
      screen.getByRole("button", { name: /^수 · 1\/9$/ }).getAttribute(
        "aria-pressed",
      ),
    ).toBe("true");
  });

  it("out-of-range day index falls back to today", () => {
    const days14 = Array.from({ length: 14 }, (_, i) => d0 + i * 24 * H);
    history.replaceState(null, "", "/book/r1?day=99");
    mount(
      createElement(BookingStep, { ...props, dayStartsUtcMs: days14 }),
    );
    expect(
      screen.getByRole("button", { name: /오늘/ }).getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("package mode restores through back/forward", async () => {
    // no bookings — both packages selectable
    mount(createElement(BookingStep, { ...props, bookings: [] }));
    fireEvent.click(screen.getByRole("button", { name: /Day 패키지/ }));
    expect(
      screen.getByRole("button", { name: /Day 패키지/ }).getAttribute(
        "aria-pressed",
      ),
    ).toBe("true");
    expect(location.search).toContain("mode=day");

    await act(async () => {
      history.back();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(
      screen.getByRole("button", { name: "시간제" }).getAttribute(
        "aria-pressed",
      ),
    ).toBe("true");
  });

  it("focus refresh is deduped while in flight", async () => {
    let resolveFetch!: (r: Response) => void;
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((res) => {
          resolveFetch = res;
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    mount();
    act(() => {
      window.dispatchEvent(new Event("focus"));
      window.dispatchEvent(new Event("focus"));
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolveFetch(
        new Response(
          JSON.stringify({
            serverNow: new Date(d0).toISOString(),
            dayStarts: [d0, d1],
            bookings: [],
          }),
          { status: 200 },
        ),
      );
    });
  });

  it("midnight rollover resets a package selection instead of retargeting", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            serverNow: new Date(d0 + 24 * H).toISOString(),
            dayStarts: [d1, d1 + 24 * H], // window rolled forward a day
            bookings: [],
          }),
          { status: 200 },
        ),
      ),
    );
    mount(createElement(BookingStep, { ...props, bookings: [] }));
    fireEvent.click(screen.getByRole("button", { name: /Day 패키지/ }));
    expect(
      screen.getByRole("button", { name: /Day 패키지/ }).getAttribute(
        "aria-pressed",
      ),
    ).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: /새로고침/ }));
    await waitFor(() =>
      expect(screen.getByText(/날짜가 갱신되었습니다/)).toBeTruthy(),
    );
    // selection cleared — the CTA must not proceed with a shifted date
    expect(
      screen.getByRole("button", { name: "시간제" }).getAttribute(
        "aria-pressed",
      ),
    ).toBe("true");
    expect(
      screen.getByRole("link", { name: "다음" }).getAttribute("aria-disabled"),
    ).toBe("true");
  });

  it("background refresh failure stays silent — no toast", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("down")));
    mount();
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("blocked package restored from the URL shows its reason in the panel", () => {
    // props' 12:00–13:00 booking overlaps the Day package (10:00–17:00)
    mount();
    act(() => {
      history.replaceState(
        null,
        "",
        "/book/r1?room=r1&mode=day&day=0&party=4",
      );
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    // reason appears both under the toggle and inside the package panel
    expect(
      screen.getAllByText(/다른 예약이 있습니다/).length,
    ).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/Day 패키지 · 10:00–17:00/)).toBeTruthy();
  });

  it("popstate with an un-restorable selection shows inline recovery guidance", () => {
    mount();
    act(() => {
      history.replaceState(
        null,
        "",
        "/book/r1?room=r1&mode=hourly&day=0&party=4&start=not-a-date&end=bogus",
      );
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(screen.getByText(/다시 선택|복원할 수 없습니다/)).toBeTruthy();
    // unusable selection must not enable the CTA
    const next = screen.getByRole("link", { name: "다음" });
    expect(next.getAttribute("aria-disabled")).toBe("true");
  });

  it("availability refresh patches chips in place — no reload, with busy state", async () => {
    let resolveFetch!: (r: Response) => void;
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((res) => {
          resolveFetch = res;
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    mount(createElement(BookingStep, { ...props, bookings: [] }));

    const btn = screen.getByRole("button", { name: /새로고침/ });
    fireEvent.click(btn);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/api/rooms/r1/availability"),
      expect.anything(),
    );
    // loading affordance while the request is in flight
    expect(btn.getAttribute("aria-busy")).toBe("true");

    const pagehide = vi.fn();
    window.addEventListener("pagehide", pagehide);
    await act(async () => {
      resolveFetch(
        new Response(
          JSON.stringify({
            serverNow: new Date(d0).toISOString(),
            bookings: [
              {
                start: iso(14),
                end: iso(15),
                status: "confirmed",
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );
    });

    // chip updated in place — document never navigated
    await waitFor(() => expect(chip("14:00").disabled).toBe(true));
    expect(chip("14:30").disabled).toBe(true);
    expect(chip("15:00").disabled).toBe(false);
    expect(pagehide).not.toHaveBeenCalled();
    expect(location.pathname).toBe("/book/r1");
    expect(btn.getAttribute("aria-busy")).toBe("false");
  });

  it("a selection invalidated by refresh is flagged inline and blocked", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            serverNow: new Date(d0).toISOString(),
            bookings: [{ start: iso(13), end: iso(16), status: "confirmed" }],
          }),
          { status: 200 },
        ),
      ),
    );
    mount(createElement(BookingStep, { ...props, bookings: [] }));
    fireEvent.click(chip("13:00")); // 13:00–15:00
    expect(screen.getByRole("link", { name: "다음" }).getAttribute("aria-disabled")).toBe("false");

    fireEvent.click(screen.getByRole("button", { name: /새로고침/ }));
    await waitFor(() =>
      expect(screen.getByText(/방금 다른 예약|다시 확인/)).toBeTruthy(),
    );
    expect(
      screen.getByRole("link", { name: "다음" }).getAttribute("aria-disabled"),
    ).toBe("true");
  });

  it("refresh failure surfaces an in-app toast, not a native dialog", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network down")));
    mount();
    fireEvent.click(screen.getByRole("button", { name: /새로고침/ }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/불러오지 못했습니다|실패/);
  });
});
