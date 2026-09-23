import fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ASSET_MAP, selectAssets } from "../scripts/sync-assets";

describe("sync-assets specification", () => {
  it("can upload only new performing-arts assets without rewriting old objects", () => {
    const selected = selectAssets(true);
    expect(selected).toHaveLength(6);
    expect(selected.every((item) => /practice/.test(item.key))).toBe(true);
    expect(selected.every((item) => !/room-a|room-b|meeting|seminar/.test(item.key))).toBe(true);
  });
  it("defines canonical keys under rooms/ and hero/", () => {
    for (const item of ASSET_MAP) {
      expect(item.key).toMatch(/^(rooms|hero)\/[a-z0-9-]+\.(jpg|png)$/);
      expect(item.contentType).toMatch(/^image\/(jpeg|png)$/);
    }
  });

  it("points to real existing files on disk with valid magic bytes", async () => {
    for (const item of ASSET_MAP) {
      const fullPath = path.join(process.cwd(), item.localFile);
      const data = await fs.readFile(fullPath);
      expect(data.byteLength).toBeGreaterThan(10_000);

      if (item.contentType === "image/jpeg") {
        expect(data.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
      } else if (item.contentType === "image/png") {
        expect(data.subarray(0, 8)).toEqual(
          Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        );
      }
    }
  });
});
