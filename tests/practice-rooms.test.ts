import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  PRACTICE_ROOMS,
  LEGACY_PRACTICE_ROOMS,
  EXISTING_DEMO_ROOMS,
  practiceRoomValues,
  isPracticeDemoPhoto,
  practiceRoomSyncValues,
  planPracticeRoomUpdates,
  publicPracticePhotoBase,
  legacyPracticeBranchAliases,
  isKnownDemoPhoto,
  selectExistingPracticeRoom,
  selectLegacyPracticeBranch,
} from "@/lib/practice-rooms";

describe("practice-room catalog", () => {
  it("covers dance, acting, musical, vocal, and instrument practice", () => {
    expect(new Set(PRACTICE_ROOMS.map((room) => room.discipline))).toEqual(
      new Set(["dance", "acting", "musical", "vocal", "instrument"]),
    );
    expect(PRACTICE_ROOMS.every((room) => /연습/.test(room.name))).toBe(true);
  });

  it("uses discipline-specific photos and equipment with valid capacity and price", async () => {
    for (const room of PRACTICE_ROOMS) {
      expect(room.photoFile).toMatch(/^public\/rooms\/[a-z-]+\.jpg$/);
      expect(room.photoFiles.length).toBeGreaterThan(1);
      expect(room.photoFiles[0]).toBe(room.photoFile);
      expect(room.photoFiles.every((file) => isPracticeDemoPhoto(`/${file.replace(/^public\//, "")}`))).toBe(true);
      expect(room.amenities.length).toBeGreaterThan(0);
      expect(room.capacity).toBeGreaterThan(0);
      expect(room.sizeM2).toBeGreaterThan(0);
      expect(room.hourlyPrice).toBeGreaterThan(0);
      for (const photoFile of room.photoFiles) {
        const data = await readFile(path.join(process.cwd(), photoFile));
        expect(data.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
        expect(data.byteLength).toBeGreaterThan(50_000);
      }
    }
    expect(new Set(PRACTICE_ROOMS.map((room) => room.photoFile)).size).toBe(5);
  });

  it("maps every legacy demo room to a practice discipline without changing its source key", () => {
    expect(Object.keys(LEGACY_PRACTICE_ROOMS).sort()).toEqual([
      "legacy-hongdae/회의실1",
      "legacy-hongdae/회의실2",
      "legacy-jamsil/A룸",
      "legacy-jamsil/B룸",
      "spacebook-seed-gangnam/A룸",
      "spacebook-seed-gangnam/B룸",
    ]);
    for (const room of Object.values(LEGACY_PRACTICE_ROOMS)) {
      expect(PRACTICE_ROOMS).toContain(room);
    }
  });

  it("covers all existing demo rooms and keeps their numeric booking settings available", () => {
    expect(Object.keys(EXISTING_DEMO_ROOMS).sort()).toEqual([
      "강남점/A룸", "강남점/B룸", "역삼점/A룸", "역삼점/B룸",
      "잠실점/A룸", "잠실점/B룸", "홍대점/회의실1", "홍대점/회의실2",
    ]);
    for (const room of Object.values(EXISTING_DEMO_ROOMS)) {
      expect(PRACTICE_ROOMS).toContain(room);
      expect(practiceRoomValues(room).photoUrl).toMatch(/^\/rooms\/.*-practice\.jpg$/);
      expect(practiceRoomValues(room).photoUrls.length).toBeGreaterThan(1);
      expect(practiceRoomValues(room).photoUrls[0]).toBe(practiceRoomValues(room).photoUrl);
    }
  });

  it("plans updates by existing ID and leaves unrelated rooms untouched", () => {
    const rows = [
      { id: "r1", branchName: "강남점", name: "A룸", photoUrl: "/rooms/room-a.jpg", capacity: 6, hourlyPrice: 15000 },
      { id: "r2", branchName: "강남점", name: "연기 연습실", photoUrl: "/rooms/acting-practice.jpg", capacity: 10, hourlyPrice: 25000 },
      { id: "other", branchName: "강남점", name: "운영자 룸", photoUrl: "/rooms/other.jpg", capacity: 2, hourlyPrice: 99000 },
    ];
    const updates = planPracticeRoomUpdates(rows, "https://cdn.example/spacebook");
    expect(updates).toHaveLength(2);
    expect(updates[0]).toMatchObject({
      id: "r1",
      name: "댄스 연습실",
      photoUrl: "https://cdn.example/spacebook/rooms/dance-practice.jpg",
    });
    expect(updates[1].id).toBe("r2");
    expect(updates.every((u) => !("capacity" in u) && !("hourlyPrice" in u))).toBe(true);
  });

  it("rejects ambiguous old and renamed demo rooms before applying changes", () => {
    expect(() => planPracticeRoomUpdates([
      { id: "old", branchName: "강남점", name: "A룸", photoUrl: "/rooms/room-a.jpg", capacity: 6, hourlyPrice: 15000 },
      { id: "new", branchName: "강남점", name: "댄스 연습실", photoUrl: "/rooms/dance-practice.jpg", capacity: 6, hourlyPrice: 15000 },
    ])).toThrow(/ambiguous/);
  });

  it("rejects a same-name room with an unrelated photo source", () => {
    expect(() => planPracticeRoomUpdates([{
      id: "operator", branchName: "강남점", name: "A룸",
      photoUrl: "https://example.com/operator-room.jpg",
    }])).toThrow(/unrecognized photo/);
  });

  it("retains a public endpoint path when building room photo URLs", () => {
    expect(practiceRoomValues(PRACTICE_ROOMS[0], "https://cdn.example/media/spacebook").photoUrl)
      .toBe("https://cdn.example/media/spacebook/rooms/dance-practice.jpg");
  });

  it("returns gallery URLs when syncing recognized practice room metadata", () => {
    const synced = practiceRoomSyncValues(PRACTICE_ROOMS[0], "https://cdn.example/spacebook");
    expect(synced.photoUrl).toBe(synced.photoUrls[0]);
    expect(synced.photoUrls).toHaveLength(3);
    expect(synced.amenities).toEqual([...PRACTICE_ROOMS[0].amenities]);
  });

  it("uses the asset uploader endpoint, including the fallback public URL and path", () => {
    expect(publicPracticePhotoBase({ MINIO_PUBLIC_URL: "http://cdn.example/media", MINIO_BUCKET: "spacebook" }))
      .toBe("http://cdn.example/media/spacebook");
    expect(publicPracticePhotoBase({ S3_PUBLIC_URL: "http://s3.devfor.link", MINIO_BUCKET: "spacebook" }))
      .toBe("https://s3.devfor.link/spacebook");
    expect(publicPracticePhotoBase({
      S3_PUBLIC_URL: "https://wrong.example",
      MINIO_PUBLIC_URL: "https://cdn.example/media",
      MINIO_BUCKET: "spacebook",
    })).toBe("https://cdn.example/media/spacebook");
  });

  it("identifies demo rooms by known image provenance, not name alone", () => {
    expect(isKnownDemoPhoto("강남점/A룸", "https://s3.devfor.link/spacebook/rooms/room-a.jpg")).toBe(true);
    expect(isKnownDemoPhoto("legacy-jamsil/A룸", "/rooms/focus-room.jpg")).toBe(true);
    expect(isKnownDemoPhoto("강남점/댄스 연습실", "/rooms/dance-practice.jpg")).toBe(true);
    expect(isKnownDemoPhoto("강남점/A룸", "https://other.example/rooms/operator.jpg")).toBe(false);
    expect(isKnownDemoPhoto("강남점/A룸", null)).toBe(false);
  });

  it("recognizes every newly seeded practice room on a second seed run", () => {
    const rows = PRACTICE_ROOMS.map((room, index) => ({
      id: `seed-${index}`,
      name: room.name,
      photoUrl: practiceRoomValues(room, "https://cdn.example/spacebook").photoUrl,
    }));
    for (const room of PRACTICE_ROOMS) {
      expect(selectExistingPracticeRoom("강남점", rows, room)?.name).toBe(room.name);
      expect(selectExistingPracticeRoom("spacebook-seed-gangnam", rows, room)?.name).toBe(room.name);
    }
    expect(() => selectExistingPracticeRoom("강남점", [
      { id: "operator", name: "뮤지컬 연습실", photoUrl: "/rooms/operator.jpg" },
    ], PRACTICE_ROOMS[2])).toThrow(/non-demo/);
  });

  it("normalizes legacy branch aliases when planning demo room updates", () => {
    const updates = planPracticeRoomUpdates([
      { id: "legacy", branchName: "spacebook-seed-gangnam", name: "A룸", photoUrl: "/rooms/room-a.jpg" },
    ]);
    expect(updates).toHaveLength(1);
    expect(updates[0]).toMatchObject({ id: "legacy", name: "댄스 연습실" });
  });

  it("refuses to seed over a same-name operator room", () => {
    const room = PRACTICE_ROOMS[0];
    expect(() => selectExistingPracticeRoom("강남점", [
      { id: "operator", name: "A룸", photoUrl: "/rooms/operator.jpg" },
    ], room)).toThrow(/non-demo/);
    expect(selectExistingPracticeRoom("강남점", [
      { id: "demo", name: "A룸", photoUrl: "/rooms/room-a.jpg" },
    ], room)?.id).toBe("demo");
  });

  it("reuses a Korean branch only when it contains a recognized demo room", () => {
    const koreanOperator = {
      id: "operator", name: "잠실점",
      rooms: [{ name: "A룸", photoUrl: "/rooms/operator.jpg" }],
    };
    const source = { id: "source", name: "legacy-jamsil", rooms: [] };
    expect(selectLegacyPracticeBranch("legacy-jamsil", [koreanOperator, source])?.id)
      .toBe("source");
    expect(selectLegacyPracticeBranch("legacy-jamsil", [koreanOperator])).toBeUndefined();
    const koreanDemo = {
      id: "demo", name: "잠실점",
      rooms: [{ name: "보컬 연습실", photoUrl: "/rooms/vocal-practice.jpg" }],
    };
    expect(selectLegacyPracticeBranch("legacy-jamsil", [koreanDemo, source])?.id)
      .toBe("demo");
  });

  it("reuses Korean demo branches when importing legacy sample labels", () => {
    expect(legacyPracticeBranchAliases("spacebook-seed-gangnam")).toEqual([
      "spacebook-seed-gangnam", "강남점",
    ]);
    expect(legacyPracticeBranchAliases("legacy-jamsil")).toEqual([
      "legacy-jamsil", "잠실점",
    ]);
    expect(legacyPracticeBranchAliases("legacy-hongdae")).toEqual([
      "legacy-hongdae", "홍대점",
    ]);
  });
});
