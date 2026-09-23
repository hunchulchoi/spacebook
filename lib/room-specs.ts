import type { LucideIcon } from "lucide-react";
import {
  Users,
  Ruler,
  Wifi,
  Projector,
  Presentation,
  Tv,
  Speaker,
  Coffee,
  Bluetooth,
  Frame,
  Footprints,
  Blinds,
  Box,
  Lamp,
  Piano,
  Mic,
  VolumeX,
  KeyboardMusic,
  Drum,
  Guitar,
  Sparkles,
} from "lucide-react";

export interface RoomSpec {
  label: string;
  Icon: LucideIcon;
}

export const AMENITY_LABEL: Record<string, string> = {
  wifi: "Wi-Fi",
  projector: "프로젝터",
  whiteboard: "화이트보드",
  tv: "TV",
  speaker: "스피커",
  coffee: "커피머신",
};

/**
 * Keyword → icon for free-text amenities (seeded strings like "전면 거울").
 * Order matters: more specific keywords first ("블루투스" before "스피커").
 */
const AMENITY_ICON: [string, LucideIcon][] = [
  ["블루투스", Bluetooth],
  ["거울", Frame],
  ["플로어", Footprints],
  ["스피커", Speaker],
  ["커튼", Blinds],
  ["블록", Box],
  ["조명", Lamp],
  ["피아노", Piano],
  ["마이크", Mic],
  ["방음", VolumeX],
  ["키보드", KeyboardMusic],
  ["드럼", Drum],
  ["기타", Guitar],
  ["앰프", Guitar],
  ["wi-fi", Wifi],
  ["프로젝터", Projector],
  ["화이트보드", Presentation],
  ["tv", Tv],
  ["커피", Coffee],
];

export function amenityIcon(label: string): LucideIcon {
  const lower = label.toLowerCase();
  for (const [keyword, Icon] of AMENITY_ICON) {
    if (lower.includes(keyword)) return Icon;
  }
  return Sparkles;
}

/** Spec chips for room card/detail: capacity, size, then amenities. */
export function roomSpecs(room: {
  capacity: number;
  sizeM2: number;
  amenities: string[];
}): RoomSpec[] {
  return [
    { label: `최대 ${room.capacity}명`, Icon: Users },
    { label: `${room.sizeM2}㎡`, Icon: Ruler },
    ...room.amenities.map((a) => {
      const label = AMENITY_LABEL[a] ?? a;
      return { label, Icon: amenityIcon(label) };
    }),
  ];
}
