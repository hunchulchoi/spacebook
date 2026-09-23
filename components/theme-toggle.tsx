"use client";

import { useEffect, useState } from "react";

const STORAGE_KEY = "spacebook-theme";

export function ThemeToggle() {
  const [isDark, setIsDark] = useState<boolean | null>(null);

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem(STORAGE_KEY);
    } catch {
      // Browser storage can be unavailable in private or restricted contexts.
    }
    const dark =
      saved === "dark" ||
      (saved !== "light" &&
        (window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false));
    setIsDark(dark);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, []);

  function toggleTheme() {
    const next = document.documentElement.dataset.theme !== "dark";
    setIsDark(next);
    document.documentElement.dataset.theme = next ? "dark" : "light";
    try {
      window.localStorage.setItem(STORAGE_KEY, next ? "dark" : "light");
    } catch {
      // Keep the in-page theme usable even when the preference cannot persist.
    }
  }

  return (
    <button
      type="button"
      aria-label="화면 테마 전환"
      aria-pressed={isDark ?? undefined}
      onClick={toggleTheme}
      className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border bg-surface text-muted transition-colors hover:bg-canvas hover:text-ink focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="theme-icon-dark h-[18px] w-[18px]"
        fill="none"
      >
        <circle
          cx="12"
          cy="12"
          r="3.5"
          stroke="currentColor"
          strokeWidth="1.6"
        />
        <path
          d="M12 2.75v2m0 14.5v2m9.25-9.25h-2m-14.5 0h-2m15.79-6.54-1.42 1.42M6.88 17.12l-1.42 1.42m13.08 0-1.42-1.42M6.88 6.88 5.46 5.46"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="theme-icon-light h-[18px] w-[18px]"
        fill="none"
      >
        <path
          d="M20.2 15.4A8.5 8.5 0 0 1 8.6 3.8 8.5 8.5 0 1 0 20.2 15.4Z"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}
