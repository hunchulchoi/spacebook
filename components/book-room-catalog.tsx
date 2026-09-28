"use client";

import { useEffect, useState, useCallback } from "react";
import { RoomCard, type RoomAvailability, type RoomCardData } from "@/components/room-card";
import {
  RoomOffcanvas,
  type RoomDetailData,
  type RoomAvailabilityInfo,
} from "@/components/room-offcanvas";

export interface CatalogRoomItem {
  id: string;
  name: string;
  capacity: number;
  sizeM2: number;
  hourlyPrice: number;
  extraPersonFeeHourly?: number;
  openHour: number;
  closeHour: number;
  photoUrl: string | null;
  photoUrls?: string[];
  amenities: string[];
  availability: RoomAvailability;
  bufferMinutes?: number;
  /** all-branches view — the room's own site name (overrides the group name) */
  branchName?: string;
  /** preloaded availability from server if available */
  initialAvailability?: RoomAvailabilityInfo;
}

export interface BookRoomCatalogProps {
  branchName: string;
  rooms: CatalogRoomItem[];
  initialSelectedRoomId?: string;
  className?: string;
}

export function BookRoomCatalog({
  branchName,
  rooms,
  initialSelectedRoomId,
  className = "",
}: BookRoomCatalogProps) {
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(
    initialSelectedRoomId ?? null,
  );
  const [availabilityMap, setAvailabilityMap] = useState<
    Record<string, RoomAvailabilityInfo>
  >(() => {
    const initial: Record<string, RoomAvailabilityInfo> = {};
    for (const r of rooms) {
      if (r.initialAvailability) {
        initial[r.id] = r.initialAvailability;
      }
    }
    return initial;
  });
  const [loadingRoomId, setLoadingRoomId] = useState<string | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Sync selected room from URL search parameter on mount & popstate
  useEffect(() => {
    if (typeof window === "undefined") return;

    const onPopState = () => {
      const p = new URLSearchParams(window.location.search);
      const urlRoom = p.get("room");
      if (urlRoom && rooms.some((r) => r.id === urlRoom)) {
        setSelectedRoomId(urlRoom);
      } else {
        setSelectedRoomId(null);
      }
    };

    // On mount, URL search param takes precedence if present
    const p = new URLSearchParams(window.location.search);
    const urlRoom = p.get("room");
    if (urlRoom && rooms.some((r) => r.id === urlRoom)) {
      setSelectedRoomId(urlRoom);
    }

    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("popstate", onPopState);
    };
  }, [rooms]);

  const fetchAvailability = useCallback((roomId: string) => {
    let isMounted = true;
    setLoadingRoomId(roomId);
    setFetchError(null);

    const apiUrl =
      typeof window !== "undefined" && window.location.origin
        ? `${window.location.origin}/api/rooms/${roomId}/availability`
        : `/api/rooms/${roomId}/availability`;

    fetch(apiUrl, { cache: "no-store" })
      .then((res) => {
        if (!res.ok) throw new Error("예약 가능 시간 정보를 불러오지 못했습니다.");
        return res.json();
      })
      .then((data) => {
        if (isMounted) {
          const dayStarts = (data.dayStarts as string[]).map((ds) =>
            new Date(ds).getTime(),
          );
          setAvailabilityMap((prev) => ({
            ...prev,
            [roomId]: {
              dayStartsUtcMs: dayStarts,
              bookings: data.bookings,
            },
          }));
        }
      })
      .catch((err: Error) => {
        if (isMounted) {
          setFetchError(err.message || "예약 가능 시간을 불러오지 못했습니다.");
        }
      })
      .finally(() => {
        if (isMounted) setLoadingRoomId(null);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // Fetch slot availability when selected room changes and not already cached
  useEffect(() => {
    if (!selectedRoomId) {
      setFetchError(null);
      return;
    }
    if (availabilityMap[selectedRoomId]) {
      setFetchError(null);
      return;
    }

    return fetchAvailability(selectedRoomId);
  }, [selectedRoomId, availabilityMap, fetchAvailability]);

  const handleSelectRoom = useCallback((roomData: RoomCardData) => {
    setSelectedRoomId(roomData.id);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("room", roomData.id);
      window.history.pushState(null, "", url.toString());
    }
  }, []);

  const handleCloseOffcanvas = useCallback(() => {
    setSelectedRoomId(null);
    setFetchError(null);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (url.searchParams.has("room")) {
        url.searchParams.delete("room");
        window.history.pushState(null, "", url.toString());
      }
    }
  }, []);

  const selectedRoom = rooms.find((r) => r.id === selectedRoomId) ?? null;
  const selectedRoomDetail: RoomDetailData | null = selectedRoom
    ? {
        id: selectedRoom.id,
        name: selectedRoom.name,
        branchName: selectedRoom.branchName ?? branchName,
        capacity: selectedRoom.capacity,
        sizeM2: selectedRoom.sizeM2,
        hourlyPrice: selectedRoom.hourlyPrice,
        extraPersonFeeHourly: selectedRoom.extraPersonFeeHourly,
        openHour: selectedRoom.openHour,
        closeHour: selectedRoom.closeHour,
        photoUrl: selectedRoom.photoUrl,
        photoUrls: selectedRoom.photoUrls,
        amenities: selectedRoom.amenities,
        bufferMinutes: selectedRoom.bufferMinutes,
      }
    : null;

  return (
    <div className={className}>
      {/* Responsive Grid for Rooms (Expanded Desktop View) */}
      <ul
        role="list"
        aria-label="룸 목록"
        className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3 sm:gap-6"
      >
        {rooms.map((r) => (
          <li key={r.id}>
            <RoomCard
              room={{
                id: r.id,
                name: r.name,
                capacity: r.capacity,
                sizeM2: r.sizeM2,
                hourlyPrice: r.hourlyPrice,
                photoUrl: r.photoUrl,
                amenities: r.amenities,
                availability: r.availability,
                branchName: r.branchName,
              }}
              onSelect={handleSelectRoom}
            />
          </li>
        ))}
      </ul>

      {/* Offcanvas Drawer for Room Details & Booking */}
      <RoomOffcanvas
        isOpen={Boolean(selectedRoomDetail)}
        onClose={handleCloseOffcanvas}
        room={selectedRoomDetail}
        availability={selectedRoomId ? availabilityMap[selectedRoomId] : null}
        isLoadingAvailability={loadingRoomId === selectedRoomId}
        errorMessage={fetchError}
        onRetry={
          selectedRoomId ? () => fetchAvailability(selectedRoomId) : undefined
        }
      />
    </div>
  );
}
