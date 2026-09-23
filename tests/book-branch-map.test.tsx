import { describe, it, expect, beforeEach, afterEach } from "vitest";
import BookPage from "@/app/(customer)/book/page";
import { createDb, schema } from "@/db";
import { eq } from "drizzle-orm";

process.loadEnvFile?.();

describe("/book redirect to /branch/[slug]", () => {
  const db = createDb();
  let branchAId: string;
  let branchBId: string;
  let roomAId: string;
  let roomBId: string;

  beforeEach(async () => {
    const [bA] = await db
      .insert(schema.branches)
      .values({
        name: "강남테스트점",
        address: "서울 강남구 테헤란로 1",
        latitude: 37.497952,
        longitude: 127.027619,
      })
      .returning();
    branchAId = bA.id;

    const [bB] = await db
      .insert(schema.branches)
      .values({
        name: "잠실테스트점",
        address: "서울 송파구 올림픽로 300",
        latitude: 37.513261,
        longitude: 127.100134,
      })
      .returning();
    branchBId = bB.id;

    const [rA] = await db
      .insert(schema.rooms)
      .values({
        branchId: branchAId,
        name: "스튜디오A",
        capacity: 6,
        hourlyPrice: 20000,
      })
      .returning();
    roomAId = rA.id;

    const [rB] = await db
      .insert(schema.rooms)
      .values({
        branchId: branchBId,
        name: "스튜디오B",
        capacity: 4,
        hourlyPrice: 15000,
      })
      .returning();
    roomBId = rB.id;
  });

  afterEach(async () => {
    if (roomAId) {
      await db.delete(schema.rooms).where(eq(schema.rooms.id, roomAId));
    }
    if (roomBId) {
      await db.delete(schema.rooms).where(eq(schema.rooms.id, roomBId));
    }
    if (branchAId) {
      await db.delete(schema.branches).where(eq(schema.branches.id, branchAId));
    }
    if (branchBId) {
      await db.delete(schema.branches).where(eq(schema.branches.id, branchBId));
    }
  });

  it("redirects /book to a branch slug page", async () => {
    let digest = "";
    try {
      await BookPage({ searchParams: Promise.resolve({}) });
    } catch (e) {
      digest = (e as { digest?: string }).digest ?? "";
    }
    expect(digest).toMatch(/NEXT_REDIRECT/);
    expect(digest).toContain("/branch/");
  });

  it("maps the legacy ?branch=<id> query to the branch slug and keeps ?room", async () => {
    let digest = "";
    try {
      await BookPage({
        searchParams: Promise.resolve({ branch: branchBId, room: roomBId }),
      });
    } catch (e) {
      digest = (e as { digest?: string }).digest ?? "";
    }
    expect(digest).toContain(`/branch/${encodeURIComponent("잠실테스트")}`);
    expect(digest).toContain(`room=${roomBId}`);
  });

  it("drops ?room when it does not belong to the resolved branch", async () => {
    // roomAId lives under 강남테스트점 but the query selects 잠실테스트점
    let digest = "";
    try {
      await BookPage({
        searchParams: Promise.resolve({
          branch: branchBId,
          room: roomAId,
        }),
      });
    } catch (e) {
      digest = (e as { digest?: string }).digest ?? "";
    }
    expect(digest).toContain(`/branch/${encodeURIComponent("잠실테스트")}`);
    expect(digest).not.toContain("room=");
  });
});
