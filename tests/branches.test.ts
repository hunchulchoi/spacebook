import { describe, it, expect } from "vitest";
import {
  formatBranchKoreanName,
  getBranchCoordinates,
  isValidCoordinate,
  branchSlug,
  findBranchBySlug,
  assignBranchSlugs,
  spreadOverlappingCoords,
  DEFAULT_BRANCH_LOCATIONS,
  SEOUL_CENTER_COORDINATES,
} from "@/lib/branches";

describe("branches helper", () => {
  describe("formatBranchKoreanName", () => {
    it("converts legacy English seed names to Korean branch names", () => {
      expect(formatBranchKoreanName("spacebook-seed-gangnam")).toBe("강남점");
      expect(formatBranchKoreanName("legacy-jamsil")).toBe("잠실점");
      expect(formatBranchKoreanName("legacy-hongdae")).toBe("홍대점");
      expect(formatBranchKoreanName("legacy-yeoksam")).toBe("역삼점");
    });

    it("preserves already Korean branch names", () => {
      expect(formatBranchKoreanName("강남점")).toBe("강남점");
      expect(formatBranchKoreanName("역삼점")).toBe("역삼점");
      expect(formatBranchKoreanName("홍대입구역점")).toBe("홍대입구역점");
      expect(formatBranchKoreanName("스페이스북 잠실점")).toBe("스페이스북 잠실점");
    });

    it("handles null or empty safely", () => {
      expect(formatBranchKoreanName("")).toBe("");
    });
  });

  describe("isValidCoordinate", () => {
    it("accepts valid South Korea coordinates", () => {
      expect(isValidCoordinate(37.497952, 127.027619)).toBe(true); // Seoul
      expect(isValidCoordinate(33.4996, 126.5312)).toBe(true); // Jeju
      expect(isValidCoordinate(35.1796, 129.0756)).toBe(true); // Busan
    });

    it("rejects null, undefined, NaN, or non-finite numbers", () => {
      expect(isValidCoordinate(null, 127.0)).toBe(false);
      expect(isValidCoordinate(37.5, undefined)).toBe(false);
      expect(isValidCoordinate(NaN, 127.0)).toBe(false);
      expect(isValidCoordinate(37.5, Infinity)).toBe(false);
      expect(isValidCoordinate(-Infinity, 127.0)).toBe(false);
    });

    it("rejects coordinates outside South Korea", () => {
      expect(isValidCoordinate(51.5074, -0.1278)).toBe(false); // London
      expect(isValidCoordinate(40.7128, -74.006)).toBe(false); // New York
      expect(isValidCoordinate(0, 0)).toBe(false); // Null Island
    });
  });

  describe("getBranchCoordinates", () => {
    it("returns stored latitude and longitude when valid in South Korea", () => {
      const coords = getBranchCoordinates({
        name: "임의지점",
        latitude: 37.12345,
        longitude: 127.12345,
      });
      expect(coords).toEqual({ lat: 37.12345, lng: 127.12345 });
    });

    it("rejects invalid/infinite coords and falls back to name matching", () => {
      const coords = getBranchCoordinates({
        name: "강남점",
        latitude: Infinity,
        longitude: NaN,
      });
      expect(coords.lat).toBeCloseTo(37.4979, 2);
      expect(coords.lng).toBeCloseTo(127.0276, 2);
    });

    it("rejects overseas coords and falls back to default center", () => {
      const coords = getBranchCoordinates({
        name: "외딴지점",
        latitude: -10.0,
        longitude: 50.0,
      });
      expect(coords).toEqual(SEOUL_CENTER_COORDINATES);
    });

    it("falls back to known branch locations by Korean name or legacy name", () => {
      const gangnam = getBranchCoordinates({ name: "강남점" });
      expect(gangnam.lat).toBeCloseTo(37.4979, 2);
      expect(gangnam.lng).toBeCloseTo(127.0276, 2);

      const legacyGangnam = getBranchCoordinates({ name: "spacebook-seed-gangnam" });
      expect(legacyGangnam.lat).toBeCloseTo(37.4979, 2);

      const jamsil = getBranchCoordinates({ name: "잠실점" });
      expect(jamsil.lat).toBeCloseTo(37.5132, 2);

      const hongdae = getBranchCoordinates({ name: "홍대점" });
      expect(hongdae.lat).toBeCloseTo(37.5568, 2);
    });

    it("prioritizes branch name match over address substring to prevent Gangnam-gu misattribution", () => {
      // Yeoksam branch located in Gangnam-gu must resolve to Yeoksam coordinates, NOT Gangnam coordinates
      const yeoksamInGangnamGu = getBranchCoordinates({
        name: "역삼점",
        address: "서울 강남구 테헤란로 152",
      });
      expect(yeoksamInGangnamGu.lat).toBeCloseTo(37.5006, 3);
      expect(yeoksamInGangnamGu.lng).toBeCloseTo(127.0364, 3);
    });

    it("returns default Seoul center coordinates for unknown branch without coords", () => {
      const unknown = getBranchCoordinates({ name: "알수없는외딴지점" });
      expect(unknown.lat).toBeCloseTo(37.5665, 2);
      expect(unknown.lng).toBeCloseTo(126.9779, 2);
    });
  });

  describe("branchSlug", () => {
    it("strips the trailing 점 suffix for clean URLs", () => {
      expect(branchSlug("강남점")).toBe("강남");
      expect(branchSlug("잠실점")).toBe("잠실");
      expect(branchSlug("홍대입구역점")).toBe("홍대입구역");
    });

    it("converts legacy English names through the Korean mapping first", () => {
      expect(branchSlug("spacebook-seed-gangnam")).toBe("강남");
      expect(branchSlug("legacy-jamsil")).toBe("잠실");
    });

    it("keeps names without the 점 suffix as-is", () => {
      expect(branchSlug("스페이스북 성수")).toBe("스페이스북 성수");
      expect(branchSlug("gangnam")).toBe("gangnam");
    });
  });

  describe("findBranchBySlug", () => {
    const list = [
      { id: "b1", name: "강남점" },
      { id: "b2", name: "잠실점" },
      { id: "b3", name: "spacebook-seed-hongdae" },
    ];

    it("resolves slug without the 점 suffix", () => {
      expect(findBranchBySlug(list, "강남")?.id).toBe("b1");
      expect(findBranchBySlug(list, "잠실")?.id).toBe("b2");
    });

    it("resolves slug with the 점 suffix and raw DB names", () => {
      expect(findBranchBySlug(list, "강남점")?.id).toBe("b1");
      expect(findBranchBySlug(list, "spacebook-seed-hongdae")?.id).toBe("b3");
    });

    it("handles percent-encoded Korean slugs", () => {
      expect(findBranchBySlug(list, encodeURIComponent("강남"))?.id).toBe("b1");
    });

    it("returns undefined for unknown slugs", () => {
      expect(findBranchBySlug(list, "없는곳")).toBeUndefined();
      expect(findBranchBySlug(list, "")).toBeUndefined();
    });
  });

  describe("assignBranchSlugs", () => {
    it("assigns clean slugs when there are no collisions", () => {
      const map = assignBranchSlugs([
        { id: "b1", name: "강남점" },
        { id: "b2", name: "잠실점" },
      ]);
      expect(map.get("b1")).toBe("강남");
      expect(map.get("b2")).toBe("잠실");
    });

    it("disambiguates colliding slugs deterministically", () => {
      // "강남" and "강남점" both normalize to the slug 강남
      const map = assignBranchSlugs([
        { id: "b1", name: "강남" },
        { id: "b2", name: "강남점" },
      ]);
      const slugA = map.get("b1")!;
      const slugB = map.get("b2")!;
      expect(slugA).toBe("강남");
      expect(slugB).not.toBe(slugA);
      expect(slugB).toBe("강남점");
    });

    it("reserves 'all' for the 전체 지점 view — a branch named 'all' gets a different slug", () => {
      const map = assignBranchSlugs([
        { id: "aaaaaaaa-1111", name: "all" },
        { id: "bbbbbbbb-2222", name: "강남점" },
      ]);
      expect(map.get("aaaaaaaa-1111")).not.toBe("all");
      expect(map.get("aaaaaaaa-1111")).toBe("all~aaaaaaaa");
    });

    it("disambiguates identical names through formatted then id-suffixed slugs", () => {
      const map = assignBranchSlugs([
        { id: "aaaaaaaa-1111", name: "강남점" },
        { id: "bbbbbbbb-2222", name: "강남점" },
        { id: "cccccccc-3333", name: "강남점" },
      ]);
      expect(map.get("aaaaaaaa-1111")).toBe("강남");
      expect(map.get("bbbbbbbb-2222")).toBe("강남점");
      expect(map.get("cccccccc-3333")).toBe("강남~cccccccc");
    });
  });

  describe("spreadOverlappingCoords (issue #55)", () => {
    const km = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) =>
      Math.hypot((a.lat - b.lat) * 111, (a.lng - b.lng) * 88);

    it("leaves distant branches untouched", () => {
      const gangnam = { lat: 37.4979, lng: 127.0276 };
      const hongdae = { lat: 37.5563, lng: 126.9236 }; // ~9km away
      const out = spreadOverlappingCoords([gangnam, hongdae]);
      expect(out[0]).toEqual(gangnam);
      expect(out[1]).toEqual(hongdae);
    });

    it("fans close clusters apart — 강남/역삼 (~1.1km) no longer overlap", () => {
      const gangnam = { lat: 37.4979, lng: 127.0276 };
      const yeoksam = { lat: 37.5006, lng: 127.0364 };
      const out = spreadOverlappingCoords([gangnam, yeoksam]);
      expect(km(out[0], out[1])).toBeGreaterThan(1.2);
      // spread keeps the pair near its centroid — no wild relocation
      const c = {
        lat: (gangnam.lat + yeoksam.lat) / 2,
        lng: (gangnam.lng + yeoksam.lng) / 2,
      };
      expect(km(out[0], c)).toBeLessThan(1);
      expect(km(out[1], c)).toBeLessThan(1);
    });

    it("fans exact duplicates into distinct positions", () => {
      const p = { lat: 37.551, lng: 126.988 };
      const out = spreadOverlappingCoords([p, { ...p }, { ...p }]);
      const uniq = new Set(out.map((c) => `${c.lat},${c.lng}`));
      expect(uniq.size).toBe(3);
      for (const c of out) expect(km(c, p)).toBeGreaterThan(0.1);
    });

    it("keeps clusters independent — a far branch near neither stays put", () => {
      const gangnam = { lat: 37.4979, lng: 127.0276 };
      const yeoksam = { lat: 37.5006, lng: 127.0364 };
      const jamsil = { lat: 37.5133, lng: 127.1001 }; // ~6km away
      const out = spreadOverlappingCoords([gangnam, yeoksam, jamsil]);
      expect(out[2]).toEqual(jamsil);
    });
  });

  describe("DEFAULT_BRANCH_LOCATIONS", () => {
    it("defines valid coordinates within Seoul metropolitan area for primary branches", () => {
      for (const [key, loc] of Object.entries(DEFAULT_BRANCH_LOCATIONS)) {
        expect(loc.lat).toBeGreaterThan(37.4);
        expect(loc.lat).toBeLessThan(37.7);
        expect(loc.lng).toBeGreaterThan(126.8);
        expect(loc.lng).toBeLessThan(127.2);
        expect(loc.name).toBeTruthy();
      }
    });
  });
});
