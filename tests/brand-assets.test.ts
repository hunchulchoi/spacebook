import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import path from "node:path";

describe("brand assets", () => {
  it("ships an SVG favicon with the Spacebook mark and accessible colors", async () => {
    const icon = await readFile(path.join(process.cwd(), "app/icon.svg"), "utf8");

    expect(icon).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(icon).toContain('viewBox="0 0 64 64"');
    expect(icon).toContain("#1E2A4A");
    expect(icon).toContain("#FF6B5B");
    expect(icon).toContain("#FFFFFF");
  });

  it("ships a reusable horizontal logo asset", async () => {
    const logo = await readFile(
      path.join(process.cwd(), "public/spacebook-logo.svg"),
      "utf8",
    );

    expect(logo).toContain('viewBox="0 0 184 40"');
    expect(logo).toContain("Spacebook");
    expect(logo).toContain("#1E2A4A");
    expect(logo).toContain("#FF6B5B");
  });
});
