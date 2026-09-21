import Link from "next/link";

export type RoomAvailability = "available" | "booked" | "in_use" | "blocked";

export interface RoomCardData {
  id: string;
  name: string;
  capacity: number;
  sizeM2: number;
  hourlyPrice: number;
  photoUrl: string | null;
  amenities: string[];
  availability: RoomAvailability;
}

const BADGE: Record<RoomAvailability, { label: string; cls: string }> = {
  available: {
    label: "예약 가능",
    cls: "bg-slot-available-bg text-slot-available-ink border-slot-available-border",
  },
  booked: {
    label: "예약 완료",
    cls: "bg-slot-booked-bg text-slot-booked-ink border-slot-booked-border",
  },
  in_use: {
    label: "이용 중",
    cls: "bg-slot-inuse-bg text-slot-inuse-ink border-slot-inuse-border",
  },
  blocked: {
    label: "이용 불가",
    cls: "bg-slot-blocked-bg text-slot-blocked-ink border-border",
  },
};

const AMENITY_LABEL: Record<string, string> = {
  wifi: "Wi-Fi",
  projector: "프로젝터",
  whiteboard: "화이트보드",
  tv: "TV",
  speaker: "스피커",
  coffee: "커피머신",
};

export function RoomCard({ room }: { room: RoomCardData }) {
  const badge = BADGE[room.availability];
  return (
    <Link
      href={`/book/${room.id}`}
      className="block rounded-card border border-border bg-surface shadow-card transition-colors focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 hover:border-accent"
    >
      <div className="relative">
        {room.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={room.photoUrl}
            alt={`${room.name} 사진`}
            className="aspect-[16/9] w-full rounded-t-card object-cover"
            loading="lazy"
          />
        ) : (
          <div
            role="img"
            aria-label={`${room.name} 사진 없음`}
            className="flex aspect-[16/9] w-full items-center justify-center rounded-t-card bg-canvas text-muted"
          >
            사진 준비 중
          </div>
        )}
        <span
          className={`absolute right-3 top-3 rounded-chip border px-2.5 py-1 text-[11px] font-medium ${badge.cls}`}
        >
          {badge.label}
        </span>
      </div>
      <div className="p-4">
        <div className="flex items-baseline justify-between">
          <h3 className="text-[17px] font-semibold text-ink">{room.name}</h3>
          <p className="text-[15px] font-medium text-accent">
            {room.hourlyPrice.toLocaleString("ko-KR")}원
            <span className="text-[12px] font-normal text-muted"> /시간</span>
          </p>
        </div>
        <p className="mt-1 text-[13px] text-muted">
          최대 {room.capacity}명 · {room.sizeM2}㎡
        </p>
        {room.amenities.length > 0 && (
          <ul
            role="list"
            aria-label="편의 시설"
            className="mt-3 flex flex-wrap gap-1.5"
          >
            {room.amenities.map((a) => (
              <li
                key={a}
                className="rounded-chip bg-canvas px-2 py-1 text-[11px] text-muted"
              >
                {AMENITY_LABEL[a] ?? a}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Link>
  );
}
