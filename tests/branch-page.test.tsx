import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import BranchPage from "@/app/(customer)/branch/[slug]/page";
import { createDb, schema } from "@/db";
import { eq } from "drizzle-orm";

process.loadEnvFile?.();

describe("/branch/[slug] page", () => {
  const db = createDb();
  let branchAId: string;
  let branchBId: string;
  let roomAId: string;

  beforeEach(async () => {
    const [bA] = await db
      .insert(schema.branches)
      .values({
        name: "페이지검증가점",
        address: "서울 강남구 테헤란로 1",
        latitude: 37.497952,
        longitude: 127.027619,
      })
      .returning();
    branchAId = bA.id;

    const [bB] = await db
      .insert(schema.branches)
      .values({
        name: "페이지검증나점",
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
        name: "스튜디오페이지A",
        capacity: 6,
        hourlyPrice: 20000,
      })
      .returning();
    roomAId = rA.id;
  });

  afterEach(async () => {
    if (roomAId) {
      await db.delete(schema.rooms).where(eq(schema.rooms.id, roomAId));
    }
    if (branchAId) {
      await db.delete(schema.branches).where(eq(schema.branches.id, branchAId));
    }
    if (branchBId) {
      await db.delete(schema.branches).where(eq(schema.branches.id, branchBId));
    }
  });

  it("renders the SPA explorer for a valid Korean slug", async () => {
    const el = await BranchPage({
      params: Promise.resolve({ slug: "페이지검증가" }),
      searchParams: Promise.resolve({}),
    });
    const html = renderToStaticMarkup(el);

    expect(html).toContain('data-testid="kakao-branch-map"');
    expect(html).toContain("페이지검증가점의 룸을 선택하세요");
    expect(html).toContain("스튜디오페이지A");
    expect(html).toContain("페이지검증나점");
  });

  it("renders the other branch rooms when its slug is requested", async () => {
    const el = await BranchPage({
      params: Promise.resolve({ slug: "페이지검증나" }),
      searchParams: Promise.resolve({}),
    });
    const html = renderToStaticMarkup(el);

    expect(html).toContain("페이지검증나점의 룸을 선택하세요");
    expect(html).not.toContain("스튜디오페이지A");
  });

  it("slug 'all' shows rooms from every branch (전체 default)", async () => {
    const el = await BranchPage({
      params: Promise.resolve({ slug: "all" }),
      searchParams: Promise.resolve({}),
    });
    const html = renderToStaticMarkup(el);
    // room from 페이지검증가 branch is present (페이지검증나 has none)
    expect(html).toContain("스튜디오페이지A");
    // explorer mounts in all mode — 전체 chip active
    expect(html).toContain('data-testid="branch-chip-all"');
    expect(html).toContain('aria-current="true"');
  });

  it("accepts percent-encoded slugs", async () => {
    const el = await BranchPage({
      params: Promise.resolve({ slug: encodeURIComponent("페이지검증가") }),
      searchParams: Promise.resolve({}),
    });
    const html = renderToStaticMarkup(el);
    expect(html).toContain("페이지검증가점의 룸을 선택하세요");
  });

  it("returns 404 for an unknown slug instead of silently falling back", async () => {
    await expect(
      BranchPage({
        params: Promise.resolve({ slug: "없는지점" }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow(/NEXT_HTTP_ERROR_FALLBACK|NEXT_NOT_FOUND|404/);
  });
});
