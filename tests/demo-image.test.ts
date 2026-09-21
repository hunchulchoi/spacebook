import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("demo room image", () => {
  it("ships a PNG image for the Spacebook demonstration", async () => {
    const image = await readFile(
      path.join(process.cwd(), "public/spacebook-demo-room.png"),
    );

    expect(image.subarray(0, 8)).toEqual(
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    );
    expect(image.byteLength).toBeGreaterThan(10_000);
  });
});
