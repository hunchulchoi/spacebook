"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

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

export function RoomCard({
  room,
  onSelect,
}: {
  room: RoomCardData;
  onSelect?: (room: RoomCardData) => void;
}) {
  const badge = BADGE[room.availability];
  const [imgSrc, setImgSrc] = useState<string | null>(room.photoUrl);

  useEffect(() => {
    setImgSrc(room.photoUrl);
  }, [room.photoUrl]);

  const specs = [
    `최대 ${room.capacity}명`,
    `${room.sizeM2}㎡`,
    ...room.amenities.map((a) => AMENITY_LABEL[a] ?? a),
  ];

  const cardInner = (
    <>
      <div className="relative overflow-hidden rounded-t-card">
        {imgSrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imgSrc}
            alt={`${room.name} 공간 사진`}
            className="aspect-[16/9] w-full object-cover transition-transform duration-500 [transition-timing-function:cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.03]"
            loading="lazy"
            decoding="async"
            onError={() => {
              if (imgSrc !== "/spacebook-practice-hero.jpg") {
                setImgSrc("/spacebook-practice-hero.jpg");
              } else {
                setImgSrc(null);
              }
            }}
          />
        ) : (
          <div
            role="img"
            aria-label={`${room.name} 사진 없음`}
            className="flex aspect-[16/9] w-full items-center justify-center bg-canvas text-muted"
          >
            사진 준비 중
          </div>
        )}
        <span
          className={`absolute right-3 top-3 rounded-chip border px-2.5 py-1 text-[12px] font-medium ${badge.cls}`}
        >
          {badge.label}
        </span>
        {imgSrc &&
          (/\/rooms\/[a-z-]+-practice\.jpg(?:\?|$)/.test(imgSrc) ||
            imgSrc === "/spacebook-practice-hero.jpg") && (
            <span className="absolute bottom-3 left-3 rounded-chip bg-scrim/75 px-2 py-1 text-[11px] text-inverse-ink">
              시연 이미지
            </span>
          )}
      </div>
      <div className="p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <h3 className="break-keep text-[17px] font-semibold text-ink">
            {room.name}
          </h3>
          <p className="tabular-nums text-[15px] font-medium text-accent">
            {room.hourlyPrice.toLocaleString("ko-KR")}원
            <span className="text-[12px] font-normal text-muted"> /시간</span>
          </p>
        </div>
        <ul
          role="list"
          aria-label="룸 스펙"
          className="mt-3 flex flex-wrap gap-1.5"
        >
          {specs.map((s) => (
            <li
              key={s}
              className="rounded-chip bg-canvas px-2.5 py-1 text-[12px] text-muted"
            >
              {s}
            </li>
          ))}
        </ul>
      </div>
    </>
  );

  const sharedCls =
    "group block w-full text-left rounded-card border border-border bg-surface shadow-card transition-all duration-500 [transition-timing-function:cubic-bezier(0.16,1,0.3,1)] hover:scale-[1.01] hover:border-accent hover:shadow-modal active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2";

  if (onSelect) {
    return (
      <button
        type="button"
        onClick={() => onSelect(room)}
        className={sharedCls}
      >
        {cardInner}
      </button>
    );
  }

  return (
    <Link href={`/book/${room.id}`} className={sharedCls}>
      {cardInner}
    </Link>
  );
}
