import { describe, it, expect } from "vitest";
import {
  Users,
  Ruler,
  Wifi,
  Frame,
  Drum,
  Bluetooth,
  Piano,
  KeyboardMusic,
  Sparkles,
} from "lucide-react";
import { roomSpecs } from "@/lib/room-specs";

describe("roomSpecs", () => {
  it("prefixes capacity and size chips with semantic icons", () => {
    const specs = roomSpecs({ capacity: 6, sizeM2: 22, amenities: [] });
    expect(specs[0]).toEqual({ label: "최대 6명", Icon: Users });
    expect(specs[1]).toEqual({ label: "22㎡", Icon: Ruler });
    expect(specs).toHaveLength(2);
  });

  it("maps amenity keys through the label map with icons", () => {
    const specs = roomSpecs({
      capacity: 4,
      sizeM2: 10,
      amenities: ["wifi"],
    });
    expect(specs[2]).toEqual({ label: "Wi-Fi", Icon: Wifi });
  });

  it("maps free-text Korean amenities by keyword", () => {
    const specs = roomSpecs({
      capacity: 4,
      sizeM2: 10,
      amenities: [
        "전면 거울",
        "드럼",
        "블루투스 스피커",
        "연습용 피아노",
        "키보드",
      ],
    });
    expect(specs[2].Icon).toBe(Frame);
    expect(specs[3].Icon).toBe(Drum);
    expect(specs[4].Icon).toBe(Bluetooth);
    expect(specs[5].Icon).toBe(Piano);
    expect(specs[6].Icon).toBe(KeyboardMusic);
    // labels preserved verbatim for display
    expect(specs[2].label).toBe("전면 거울");
    expect(specs[4].label).toBe("블루투스 스피커");
  });

  it("falls back to a generic icon for unrecognised amenities", () => {
    const specs = roomSpecs({
      capacity: 4,
      sizeM2: 10,
      amenities: ["공기청정기"],
    });
    expect(specs[2]).toEqual({ label: "공기청정기", Icon: Sparkles });
  });
});
