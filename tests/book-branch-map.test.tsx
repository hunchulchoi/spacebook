import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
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

  it("redirects /book to the all-branches view", async () => {
    let digest = "";
    try {
      await BookPage({ searchParams: Promise.resolve({}) });
    } catch (e) {
      digest = (e as { digest?: string }).digest ?? "";
    }
    expect(digest).toMatch(/NEXT_REDIRECT/);
    expect(digest).toContain("/branch/all");
  });

  it("accepts ?branch=all as the all-branches view", async () => {
    let digest = "";
    try {
      await BookPage({ searchParams: Promise.resolve({ branch: "all" }) });
    } catch (e) {
      digest = (e as { digest?: string }).digest ?? "";
    }
    expect(digest).toMatch(/NEXT_REDIRECT/);
    expect(digest).toContain("/branch/all");
  });

  it("bare /book?room=<real> goes to /branch/all with the room kept", async () => {
    let digest = "";
    try {
      await BookPage({
        searchParams: Promise.resolve({ room: roomBId }),
      });
    } catch (e) {
      digest = (e as { digest?: string }).digest ?? "";
    }
    expect(digest).toContain("/branch/all");
    expect(digest).toContain(`room=${roomBId}`);
  });

  it("bare /book?room=<bogus> drops the room and goes to /branch/all", async () => {
    let digest = "";
    try {
      await BookPage({
        searchParams: Promise.resolve({
          room: "00000000-0000-0000-0000-000000000000",
        }),
      });
    } catch (e) {
      digest = (e as { digest?: string }).digest ?? "";
    }
    expect(digest).toContain("/branch/all");
    expect(digest).not.toContain("room=");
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

  it("treats an empty ?branch value as no preference", async () => {
    let digest = "";
    try {
      await BookPage({
        searchParams: Promise.resolve({ branch: "" }),
      });
    } catch (e) {
      digest = (e as { digest?: string }).digest ?? "";
    }
    expect(digest).toMatch(/NEXT_REDIRECT/);
    expect(digest).toContain("/branch/all");
  });

  it("accepts a branch slug in ?branch, not only ids", async () => {
    let digest = "";
    try {
      await BookPage({
        searchParams: Promise.resolve({ branch: "잠실테스트" }),
      });
    } catch (e) {
      digest = (e as { digest?: string }).digest ?? "";
    }
    expect(digest).toMatch(/NEXT_REDIRECT/);
    expect(digest).toContain(`/branch/${encodeURIComponent("잠실테스트")}`);
  });

  it("accepts the formatted branch name (점 포함) in ?branch", async () => {
    let digest = "";
    try {
      await BookPage({
        searchParams: Promise.resolve({ branch: "잠실테스트점" }),
      });
    } catch (e) {
      digest = (e as { digest?: string }).digest ?? "";
    }
    expect(digest).toMatch(/NEXT_REDIRECT/);
    expect(digest).toContain(`/branch/${encodeURIComponent("잠실테스트")}`);
  });

  it("shows branch guidance instead of silently redirecting on an unknown ?branch", async () => {
    const el = await BookPage({
      searchParams: Promise.resolve({ branch: "bogus" }),
    });
    const html = renderToStaticMarkup(el);
    expect(html).toContain("지점을 찾을 수 없습니다");
    // recovery links to every real branch — no silent 강남 fallback
    expect(html).toContain(
      `href="/branch/${encodeURIComponent("강남테스트")}"`,
    );
    expect(html).toContain(
      `href="/branch/${encodeURIComponent("잠실테스트")}"`,
    );
  });

  it("keeps ?room on the guidance link for the branch that owns it", async () => {
    const el = await BookPage({
      searchParams: Promise.resolve({ branch: "bogus", room: roomBId }),
    });
    const html = renderToStaticMarkup(el);
    expect(html).toContain(
      `href="/branch/${encodeURIComponent("잠실테스트")}?room=${roomBId}"`,
    );
    expect(html).not.toContain(
      `href="/branch/${encodeURIComponent("강남테스트")}?room=`,
    );
  });
});
