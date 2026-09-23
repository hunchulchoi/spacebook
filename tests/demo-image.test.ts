import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("demo room image", () => {
  it("keeps room and hero photos within the shared download budget", async () => {
    const roomFiles = await readdir(path.join(process.cwd(), "public/rooms"));
    const photoFiles = [
      ...roomFiles.filter((name) => name.endsWith(".jpg")).map((name) => `public/rooms/${name}`),
      "public/spacebook-hero.jpg",
      "public/spacebook-practice-hero.jpg",
    ];
    const sizes = await Promise.all(photoFiles.map(async (file) =>
      (await stat(path.join(process.cwd(), file))).size,
    ));

    expect(Math.max(...sizes)).toBeLessThan(500_000);
    expect(sizes.reduce((total, size) => total + size, 0)).toBeLessThan(4_500_000);
    expect((await stat(path.join(process.cwd(), "public/spacebook-demo-room.png"))).size)
      .toBeLessThan(1_500_000);
  });

  it("ships a PNG image for the Spacebook demonstration", async () => {
    const image = await readFile(
      path.join(process.cwd(), "public/spacebook-demo-room.png"),
    );

    expect(image.subarray(0, 8)).toEqual(
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    );
    expect(image.byteLength).toBeGreaterThan(10_000);
  });

  it("ships benchmarked high-quality room and hero images", async () => {
    const images = [
      "public/spacebook-hero.jpg",
      "public/rooms/room-a.jpg",
      "public/rooms/room-b.jpg",
      "public/rooms/meeting-room-a.jpg",
      "public/rooms/seminar-room-b.jpg",
      "public/rooms/studio-room.jpg",
      "public/rooms/focus-room.jpg",
    ];

    for (const relPath of images) {
      const data = await readFile(path.join(process.cwd(), relPath));
      // JPEG magic numbers: 0xFF, 0xD8, 0xFF
      expect(data.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
      expect(data.byteLength).toBeGreaterThan(50_000);
    }
  });

  it("ships a performance-practice hero image", async () => {
    const data = await readFile(
      path.join(process.cwd(), "public/spacebook-practice-hero.jpg"),
    );
    expect(data.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
    expect(data.byteLength).toBeGreaterThan(50_000);
  });
});
