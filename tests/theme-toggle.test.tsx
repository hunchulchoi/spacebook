// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, cleanup } from "@testing-library/react";
import { ThemeToggle } from "@/components/theme-toggle";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
  vi.restoreAllMocks();
});

describe("ThemeToggle", () => {
  it("switches the document to dark mode and remembers the selection", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    const { getByRole } = render(<ThemeToggle />);
    fireEvent.click(getByRole("button", { name: "화면 테마 전환" }));

    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(window.localStorage.getItem("spacebook-theme")).toBe("dark");
    expect(getByRole("button", { name: "화면 테마 전환" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("uses the saved theme on mount", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    window.localStorage.setItem("spacebook-theme", "dark");
    render(<ThemeToggle />);

    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("follows the operating system when no theme has been saved", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    render(<ThemeToggle />);

    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("lets a saved light theme override the operating system", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    window.localStorage.setItem("spacebook-theme", "light");
    render(<ThemeToggle />);

    expect(document.documentElement.dataset.theme).toBe("light");
  });

  it("falls back to the operating system for an invalid saved value", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    window.localStorage.setItem("spacebook-theme", "sepia");
    render(<ThemeToggle />);

    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("still switches themes when browser storage is unavailable", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    vi.spyOn(window.localStorage, "setItem").mockImplementation(() => {
      throw new Error("storage blocked");
    });
    const { getByRole } = render(<ThemeToggle />);

    expect(() => fireEvent.click(getByRole("button", { name: "화면 테마 전환" }))).not.toThrow();
    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("defines a stable dark fill and scrim independent of foreground text", () => {
    const css = readFileSync("app/globals.css", "utf8");
    expect(css).toContain("--inverse-surface: #1c1917");
    expect(css).toMatch(/:root\[data-theme="dark"\][\s\S]*--inverse-surface: #0b0e0c/);
    expect(css).toMatch(/:root\[data-theme="dark"\][\s\S]*--scrim: #080b09/);
  });
});
