export interface BranchLocation {
  name: string;
  lat: number;
  lng: number;
  address?: string;
}

/**
 * Validates that latitude and longitude are finite numbers within the geographical
 * bounds of South Korea (Lat 33.0°N ~ 39.0°N, Lng 124.0°E ~ 132.0°E).
 */
export function isValidCoordinate(
  lat?: number | null,
  lng?: number | null,
): boolean {
  if (lat == null || lng == null) return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  return lat >= 33.0 && lat <= 39.0 && lng >= 124.0 && lng <= 132.0;
}

/** Standard Seoul coordinates for primary branches */
export const DEFAULT_BRANCH_LOCATIONS: Record<string, BranchLocation> = {
  강남: {
    name: "강남점",
    lat: 37.497952,
    lng: 127.027619,
    address: "서울 강남구 테헤란로 1",
  },
  역삼: {
    name: "역삼점",
    lat: 37.500622,
    lng: 127.036495,
    address: "서울 강남구 테헤란로 152",
  },
  잠실: {
    name: "잠실점",
    lat: 37.513261,
    lng: 127.100134,
    address: "서울 송파구 올림픽로 300",
  },
  홍대: {
    name: "홍대점",
    lat: 37.556826,
    lng: 126.923788,
    address: "서울 마포구 양화로 160",
  },
  성수: {
    name: "성수점",
    lat: 37.544583,
    lng: 127.055964,
    address: "서울 성동구 아차산로 100",
  },
  종로: {
    name: "종로점",
    lat: 37.570188,
    lng: 126.98302,
    address: "서울 종로구 종로 1",
  },
  마포: {
    name: "마포점",
    lat: 37.543888,
    lng: 126.951555,
    address: "서울 마포구 마포대로 53",
  },
};

/** Default center coordinate (Seoul City Hall) when no branch match */
export const SEOUL_CENTER_COORDINATES = {
  lat: 37.566535,
  lng: 126.977969,
};

/** Legacy English identifiers (lowercased) → displayed Korean branch names. */
export const BRANCH_KO_NAMES: Record<string, string> = {
  "spacebook-seed-gangnam": "강남점",
  "legacy-gangnam": "강남점",
  "legacy-jamsil": "잠실점",
  "legacy-hongdae": "홍대점",
  "legacy-yeoksam": "역삼점",
};

/**
 * Maps legacy English identifiers to clean Korean branch names.
 * If the input is already Korean or not a known legacy key, it returns it as is.
 */
export function formatBranchKoreanName(name: string): string {
  if (!name) return "";
  const trimmed = name.trim();
  return BRANCH_KO_NAMES[trimmed.toLowerCase()] ?? trimmed;
}

/**
 * Raw DB branch names whose displayed Korean name contains `q` —
 * lets an admin search "강남" and hit a row stored as "legacy-gangnam".
 */
export function branchNameAliases(q: string): string[] {
  const needle = q.trim();
  if (!needle) return [];
  return Object.keys(BRANCH_KO_NAMES).filter((raw) =>
    BRANCH_KO_NAMES[raw].includes(needle),
  );
}

/**
 * URL-safe branch slug for `/branch/[slug]` routes.
 * Korean formatted name minus the trailing "점" suffix ("강남점" → "강남").
 * Names without the suffix are used as-is. Always pass through
 * encodeURIComponent when embedding in a URL.
 */
export function branchSlug(name: string): string {
  const formatted = formatBranchKoreanName(name).trim();
  const stripped = formatted.endsWith("점") ? formatted.slice(0, -1) : formatted;
  return stripped || formatted;
}

/**
 * Resolves a `/branch/[slug]` path segment back to a branch record.
 * Matches the slug with or without the "점" suffix, the raw DB name,
 * and percent-encoded input — all case-insensitively.
 */
export function findBranchBySlug<T extends { name: string }>(
  branches: T[],
  slug: string,
): T | undefined {
  if (!slug) return undefined;
  let decoded = slug;
  try {
    decoded = decodeURIComponent(slug);
  } catch {
    // keep raw value
  }
  const target = decoded.trim().toLowerCase();
  if (!target) return undefined;
  return branches.find((b) => {
    const formatted = formatBranchKoreanName(b.name).trim();
    const stripped = formatted.endsWith("점")
      ? formatted.slice(0, -1)
      : formatted;
    return [formatted, stripped, b.name.trim()].some(
      (c) => c.toLowerCase() === target,
    );
  });
}

/**
 * Assigns a unique slug to every branch, deterministically in list order.
 * First choice is the stripped slug ("강남"), then the formatted name
 * ("강남점"), then an id-suffixed fallback ("강남~b3f9a1c2") so that two
 * branches normalizing to the same slug never shadow each other.
 */
export function assignBranchSlugs<T extends { id: string; name: string }>(
  branches: T[],
): Map<string, string> {
  // "all" is reserved for the 전체 지점 view (/branch/all)
  const used = new Set<string>(["all"]);
  const map = new Map<string, string>();
  for (const b of branches) {
    const formatted = formatBranchKoreanName(b.name).trim();
    const stripped = formatted.endsWith("점")
      ? formatted.slice(0, -1)
      : formatted;
    const base = stripped || formatted || "branch";
    const candidates = [base, formatted, `${base}~${b.id.slice(0, 8)}`];
    const slug =
      candidates.find((c) => c && !used.has(c.toLowerCase())) ??
      `branch~${b.id.slice(0, 8)}`;
    used.add(slug.toLowerCase());
    map.set(b.id, slug);
  }
  return map;
}

/**
 * Returns latitude and longitude for a branch record.
 * Uses stored numeric coords if valid and finite, otherwise maps from known branch names.
 */
export function getBranchCoordinates(branch: {
  name: string;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}): { lat: number; lng: number } {
  // 1. Stored valid coordinates have highest priority
  if (isValidCoordinate(branch.latitude, branch.longitude)) {
    return { lat: branch.latitude!, lng: branch.longitude! };
  }

  const koreanName = formatBranchKoreanName(branch.name);

  // 2. Prioritize branch name matches first to avoid district false positives (e.g. '강남구' in address)
  for (const [key, loc] of Object.entries(DEFAULT_BRANCH_LOCATIONS)) {
    if (koreanName.includes(key)) {
      return { lat: loc.lat, lng: loc.lng };
    }
  }

  // 3. Fallback to address matches only if branch name does not match any preset
  if (branch.address) {
    // Sort keys by length descending to match more specific locations first (e.g. '역삼' before broader terms)
    const sortedKeys = Object.keys(DEFAULT_BRANCH_LOCATIONS).sort(
      (a, b) => b.length - a.length,
    );
    for (const key of sortedKeys) {
      if (branch.address.includes(key)) {
        return {
          lat: DEFAULT_BRANCH_LOCATIONS[key].lat,
          lng: DEFAULT_BRANCH_LOCATIONS[key].lng,
        };
      }
    }
  }

  return SEOUL_CENTER_COORDINATES;
}

const KM_PER_LAT = 111;
// Seoul latitude (~37.5°) shortens a longitude degree to ~88km
const KM_PER_LNG = 88;

/**
 * Branch pins closer than ~1.4km overlap visually at the fit-all zoom —
 * fan close clusters onto a small circle (~0.9km radius) around their
 * centroid so each pill stays visible and clickable (issue #55).
 * Members keep their relative bearing; exact duplicates fan evenly.
 */
export function spreadOverlappingCoords(
  coords: { lat: number; lng: number }[],
  { thresholdKm = 1.4, radiusKm = 0.9 } = {},
): { lat: number; lng: number }[] {
  const parent = coords.map((_, i) => i);
  const find = (x: number): number =>
    parent[x] === x ? x : (parent[x] = find(parent[x]));
  const distKm = (
    a: { lat: number; lng: number },
    b: { lat: number; lng: number },
  ) =>
    Math.hypot((a.lat - b.lat) * KM_PER_LAT, (a.lng - b.lng) * KM_PER_LNG);
  for (let i = 0; i < coords.length; i++)
    for (let j = i + 1; j < coords.length; j++)
      if (distKm(coords[i], coords[j]) < thresholdKm)
        parent[find(i)] = find(j);

  const groups = new Map<number, number[]>();
  for (let i = 0; i < coords.length; i++) {
    const root = find(i);
    groups.set(root, [...(groups.get(root) ?? []), i]);
  }

  const out = coords.map((c) => ({ lat: c.lat, lng: c.lng }));
  for (const members of groups.values()) {
    const k = members.length;
    if (k < 2) continue;
    const cy = members.reduce((s, i) => s + coords[i].lat, 0) / k;
    const cx = members.reduce((s, i) => s + coords[i].lng, 0) / k;
    const bearing = (i: number) =>
      Math.atan2(
        (coords[i].lat - cy) * KM_PER_LAT,
        (coords[i].lng - cx) * KM_PER_LNG,
      );
    // adjacent members on a circle need a chord >= thresholdKm:
    // chord = 2r·sin(π/k) — grow the radius for bigger clusters
    const radius = Math.max(
      radiusKm,
      thresholdKm / 2 / Math.sin(Math.PI / k),
    );
    const place = (i: number, angle: number) => {
      out[i] = {
        lat: cy + (Math.sin(angle) * radius) / KM_PER_LAT,
        lng: cx + (Math.cos(angle) * radius) / KM_PER_LNG,
      };
    };
    if (k === 2) {
      // a pair's members always bear oppositely from the centroid —
      // push each along its own bearing so the fan preserves the real
      // axis (강남↔역삼 stays east-west, not redrawn north-south)
      members.forEach((mi) => place(mi, bearing(mi)));
      // identical coordinates share a bearing — take the axis between
      // the raw points instead
      if (coords[members[0]].lat === cy && coords[members[0]].lng === cx) {
        const axis = Math.atan2(
          (coords[members[1]].lat - coords[members[0]].lat) * KM_PER_LAT,
          (coords[members[1]].lng - coords[members[0]].lng) * KM_PER_LNG,
        );
        place(members[0], Number.isNaN(axis) ? -Math.PI / 2 : axis + Math.PI);
        place(members[1], Number.isNaN(axis) ? Math.PI / 2 : axis);
      }
      continue;
    }
    // k>2: fan evenly around the centroid in bearing order, starting at
    // the first member's real bearing to keep distortion minimal
    const sorted = [...members].sort((a, b) => bearing(a) - bearing(b));
    const start = bearing(sorted[0]);
    sorted.forEach((mi, j) => place(mi, start + (2 * Math.PI * j) / k));
  }
  return out;
}
