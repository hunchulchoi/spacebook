/** Demonstration inventory; these are sample spaces, not verified venue facilities. */
export const PRACTICE_ROOMS = [
  {
    discipline: "dance",
    name: "댄스 연습실",
    legacyName: "A룸",
    capacity: 8,
    sizeM2: 36,
    hourlyPrice: 18000,
    photoFile: "public/rooms/dance-practice.jpg",
    photoFiles: ["public/rooms/dance-practice.jpg", "public/rooms/musical-practice.jpg", "public/rooms/studio-room.jpg"],
    amenities: ["전면 거울", "댄스 플로어", "블루투스 스피커"],
  },
  {
    discipline: "acting",
    name: "연기 연습실",
    legacyName: "B룸",
    capacity: 10,
    sizeM2: 42,
    hourlyPrice: 22000,
    photoFile: "public/rooms/acting-practice.jpg",
    photoFiles: ["public/rooms/acting-practice.jpg", "public/rooms/vocal-practice.jpg", "public/rooms/focus-room.jpg"],
    amenities: ["암막 커튼", "연기 블록", "조명"],
  },
  {
    discipline: "musical",
    name: "뮤지컬 연습실",
    capacity: 12,
    sizeM2: 52,
    hourlyPrice: 30000,
    photoFile: "public/rooms/musical-practice.jpg",
    photoFiles: ["public/rooms/musical-practice.jpg", "public/rooms/dance-practice.jpg", "public/rooms/seminar-room-b.jpg"],
    amenities: ["연습용 피아노", "전면 거울", "댄스 플로어"],
  },
  {
    discipline: "vocal",
    name: "보컬 연습실",
    capacity: 3,
    sizeM2: 16,
    hourlyPrice: 12000,
    photoFile: "public/rooms/vocal-practice.jpg",
    photoFiles: ["public/rooms/vocal-practice.jpg", "public/rooms/instrument-practice.jpg", "public/rooms/focus-room.jpg"],
    amenities: ["마이크", "방음", "키보드"],
  },
  {
    discipline: "instrument",
    name: "악기 연습실",
    capacity: 5,
    sizeM2: 28,
    hourlyPrice: 20000,
    photoFile: "public/rooms/instrument-practice.jpg",
    photoFiles: ["public/rooms/instrument-practice.jpg", "public/rooms/vocal-practice.jpg", "public/rooms/meeting-room-a.jpg"],
    amenities: ["드럼", "기타 앰프", "키보드"],
  },
] as const;

export type PracticeRoom = (typeof PRACTICE_ROOMS)[number];

const PRACTICE_DEMO_PHOTO_PATHS = new Set([
  ...PRACTICE_ROOMS.flatMap((room) => room.photoFiles.map((file) => `/${file.replace(/^public\//, "")}`)),
  "/spacebook-practice-hero.jpg",
]);

export function isPracticeDemoPhoto(photoUrl: string | null) {
  if (!photoUrl) return false;
  try {
    return PRACTICE_DEMO_PHOTO_PATHS.has(new URL(photoUrl, "https://local.invalid").pathname);
  } catch {
    return false;
  }
}

export const LEGACY_PRACTICE_ROOMS: Record<string, PracticeRoom> = {
  "spacebook-seed-gangnam/A룸": PRACTICE_ROOMS[0],
  "spacebook-seed-gangnam/B룸": PRACTICE_ROOMS[1],
  "legacy-jamsil/A룸": PRACTICE_ROOMS[3],
  "legacy-jamsil/B룸": PRACTICE_ROOMS[4],
  "legacy-hongdae/회의실1": PRACTICE_ROOMS[2],
  "legacy-hongdae/회의실2": PRACTICE_ROOMS[0],
};

/** Source labels remain in the fixture; imports can reuse Korean demo branches. */
export function legacyPracticeBranchAliases(sourceName: string) {
  const koreanName: Record<string, string> = {
    "spacebook-seed-gangnam": "강남점",
    "legacy-jamsil": "잠실점",
    "legacy-hongdae": "홍대점",
  };
  return koreanName[sourceName]
    ? [sourceName, koreanName[sourceName]]
    : [sourceName];
}

/** Known sample inventory in the development database. No operator-created room is matched. */
export const EXISTING_DEMO_ROOMS: Record<string, PracticeRoom> = {
  "강남점/A룸": PRACTICE_ROOMS[0],
  "강남점/B룸": PRACTICE_ROOMS[1],
  "역삼점/A룸": PRACTICE_ROOMS[2],
  "역삼점/B룸": PRACTICE_ROOMS[3],
  "잠실점/A룸": PRACTICE_ROOMS[3],
  "잠실점/B룸": PRACTICE_ROOMS[4],
  "홍대점/회의실1": PRACTICE_ROOMS[2],
  "홍대점/회의실2": PRACTICE_ROOMS[0],
};

const ORIGINAL_DEMO_PHOTOS: Record<string, string> = {
  "강남점/A룸": "room-a.jpg",
  "강남점/B룸": "room-b.jpg",
  "역삼점/A룸": "room-a.jpg",
  "역삼점/B룸": "room-b.jpg",
  "잠실점/A룸": "focus-room.jpg",
  "잠실점/B룸": "seminar-room-b.jpg",
  "홍대점/회의실1": "studio-room.jpg",
  "홍대점/회의실2": "meeting-room-a.jpg",
};

export function publicPracticePhotoBase(env: {
  S3_PUBLIC_URL?: string;
  MINIO_PUBLIC_URL?: string;
  MINIO_BUCKET?: string;
  S3_BUCKET?: string;
}) {
  const endpoint = new URL(
    env.MINIO_PUBLIC_URL ?? env.S3_PUBLIC_URL ?? "https://s3.devfor.link",
  );
  if (endpoint.hostname === "s3.devfor.link") endpoint.protocol = "https:";
  return `${endpoint.toString().replace(/\/+$/, "")}/${env.MINIO_BUCKET ?? env.S3_BUCKET ?? "spacebook"}`;
}

export function practiceRoomValues(room: PracticeRoom, photoBase?: string) {
  const toUrl = (file: string) => {
    const photoPath = `/${file.replace(/^public\//, "")}`;
    return photoBase ? `${photoBase.replace(/\/+$/, "")}${photoPath}` : photoPath;
  };
  const photoUrls = room.photoFiles.map(toUrl);
  return {
    name: room.name,
    type: room.discipline,
    capacity: room.capacity,
    sizeM2: room.sizeM2,
    hourlyPrice: room.hourlyPrice,
    photoUrl: photoUrls[0],
    photoUrls,
    amenities: [...room.amenities],
  };
}

export function practiceRoomSyncValues(room: PracticeRoom, photoBase?: string) {
  const values = practiceRoomValues(room, photoBase);
  return {
    name: values.name,
    photoUrl: values.photoUrl,
    photoUrls: values.photoUrls,
    amenities: values.amenities,
  };
}

export function isKnownDemoPhoto(key: string, photoUrl: string | null) {
  if (!photoUrl) return false;
  const slash = key.indexOf("/");
  if (slash < 0) return false;
  const branchName = key.slice(0, slash);
  const roomName = key.slice(slash + 1);
  const koreanBranch = legacyPracticeBranchAliases(branchName).at(-1);
  const entry = Object.entries(EXISTING_DEMO_ROOMS).find(
    ([knownKey, room]) =>
      knownKey === `${koreanBranch}/${roomName}` ||
      (knownKey.startsWith(`${koreanBranch}/`) && room.name === roomName),
  );
  if (!entry) {
    const seededRoom = koreanBranch === "강남점"
      ? PRACTICE_ROOMS.find((room) => room.name === roomName)
      : undefined;
    return seededRoom
      ? photoUrl.endsWith(`/rooms/${seededRoom.photoFile.split("/").at(-1)}`)
      : false;
  }
  const [knownKey, room] = entry;
  const originalPhoto = ORIGINAL_DEMO_PHOTOS[knownKey];
  const newPhoto = room.photoFile.split("/").at(-1);
  return [originalPhoto, newPhoto].some((file) => photoUrl.endsWith(`/rooms/${file}`));
}

export function selectExistingPracticeRoom<T extends {
  name: string;
  photoUrl: string | null;
}>(
  branchName: string,
  rows: readonly T[],
  room: PracticeRoom,
  sourceName?: string,
): T | undefined {
  const allowedNames = [room.name, sourceName, "legacyName" in room ? room.legacyName : undefined];
  const candidates = rows.filter((row) => allowedNames.includes(row.name));
  const recognized = candidates.filter((row) =>
    isKnownDemoPhoto(`${branchName}/${row.name}`, row.photoUrl),
  );
  if (candidates.length > 0 && recognized.length === 0) {
    throw new Error(`room name collides with non-demo data: ${branchName}/${room.name}`);
  }
  if (recognized.length > 1) {
    throw new Error(`ambiguous demo rooms: ${branchName}/${room.name}`);
  }
  return recognized[0];
}

export function selectLegacyPracticeBranch<T extends {
  name: string;
  rooms: readonly { name: string; photoUrl: string | null }[];
}>(sourceName: string, branches: readonly T[]): T | undefined {
  const aliases = legacyPracticeBranchAliases(sourceName);
  const korean = aliases[1];
  return branches.find((branch) =>
    branch.name === korean && branch.rooms.some((room) =>
      isKnownDemoPhoto(`${branch.name}/${room.name}`, room.photoUrl),
    ),
  ) ?? branches.find((branch) => branch.name === sourceName);
}

export function planPracticeRoomUpdates<T extends { id: string; branchName: string; name: string; photoUrl: string | null }>(
  rows: readonly T[],
  photoBase?: string,
) {
  const selected = new Map<string, string>();
  const updates: Array<{
    id: string;
    currentName: string;
    name: string;
    type: string;
    photoUrl: string;
    photoUrls: string[];
    amenities: string[];
  }> = [];

  for (const row of rows) {
    const sourceKey = `${row.branchName}/${row.name}`;
    const koreanBranch = legacyPracticeBranchAliases(row.branchName).at(-1);
    const entry = Object.entries(EXISTING_DEMO_ROOMS).find(
      ([key, room]) =>
        key === `${koreanBranch}/${row.name}` ||
        (key.startsWith(`${koreanBranch}/`) && room.name === row.name),
    );
    if (!entry) continue;

    const [key, room] = entry;
    if (!isKnownDemoPhoto(sourceKey, row.photoUrl)) {
      throw new Error(`unrecognized photo for practice room: ${key}`);
    }
    if (selected.has(key)) {
      throw new Error(`ambiguous practice room mapping: ${key}`);
    }
    selected.set(key, row.id);
    const values = practiceRoomValues(room, photoBase);
    updates.push({
      id: row.id,
      currentName: row.name,
      name: values.name,
      type: values.type,
      photoUrl: values.photoUrl,
      photoUrls: values.photoUrls,
      amenities: values.amenities,
    });
  }
  return updates;
}
