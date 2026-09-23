import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import BookPage from "@/app/(customer)/book/page";
import { createDb, schema } from "@/db";
import { eq } from "drizzle-orm";

process.loadEnvFile?.();

describe("BookPage Branch Map integration", () => {
  const db = createDb();
  let branchAId: string;
  let branchBId: string;
  let roomAId: string;

  beforeEach(async () => {
    // Insert two test branches with Korean names and coordinates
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

  it("renders Korean branch name in subtitle and displays Kakao map selector", async () => {
    const pageElement = await BookPage({
      searchParams: Promise.resolve({ branch: branchAId }),
    });

    const html = renderToStaticMarkup(pageElement);

    // Subtitle contains Korean branch name
    expect(html).toContain("강남테스트점의 룸을 선택하세요.");

    // Contains Kakao branch map container
    expect(html).toContain('data-testid="kakao-branch-map"');
    expect(html).toContain("지도로 지점 찾기");

    // Contains branch markers for both Korean branches
    expect(html).toContain("강남테스트점");
    expect(html).toContain("잠실테스트점");

    // Contains room card
    expect(html).toContain("스튜디오A");
  });

  it("switches selected branch via query parameter and updates room list", async () => {
    const pageElement = await BookPage({
      searchParams: Promise.resolve({ branch: branchBId }),
    });

    const html = renderToStaticMarkup(pageElement);

    expect(html).toContain("잠실테스트점의 룸을 선택하세요.");
    expect(html).toContain("이 지점에 등록된 룸이 없습니다.");
  });
});
