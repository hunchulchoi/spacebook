"use client";

import { useEffect, useState, useId, useRef } from "react";
import { BookingStep } from "@/components/booking-step";
import { isPracticeDemoPhoto } from "@/lib/practice-rooms";
import { roomSpecs } from "@/lib/room-specs";

export interface RoomDetailData {
  id: string;
  name: string;
  branchName?: string;
  capacity: number;
  sizeM2: number;
  hourlyPrice: number;
  extraPersonFeeHourly?: number;
  openHour: number;
  closeHour: number;
  photoUrl: string | null;
  photoUrls?: string[];
  amenities: string[];
  bufferMinutes?: number;
}

export interface RoomAvailabilityInfo {
  dayStartsUtcMs: number[];
  bookings: { start: string; end: string; status: string }[];
}

export interface RoomOffcanvasProps {
  isOpen: boolean;
  onClose: () => void;
  room: RoomDetailData | null;
  availability?: RoomAvailabilityInfo | null;
  isLoadingAvailability?: boolean;
  errorMessage?: string | null;
  onRetry?: () => void;
}

export function RoomOffcanvas({
  isOpen,
  onClose,
  room,
  availability,
  isLoadingAvailability = false,
  errorMessage,
  onRetry,
}: RoomOffcanvasProps) {
  const titleId = useId();
  const [photoSources, setPhotoSources] = useState<string[]>(() =>
    room?.photoUrls?.length ? room.photoUrls : room?.photoUrl ? [room.photoUrl] : [],
  );
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  // Sync photo URL when room changes
  useEffect(() => {
    setPhotoSources(room?.photoUrls?.length ? room.photoUrls : room?.photoUrl ? [room.photoUrl] : []);
  }, [room?.id, room?.photoUrl, room?.photoUrls]);

  // Lock body scroll, manage focus, and attach ESC keyboard listener when open
  useEffect(() => {
    if (!isOpen) return;

    previousFocusRef.current = document.activeElement as HTMLElement | null;
    // Move focus to close button upon opening for keyboard navigation accessibility
    const focusTimeout = window.setTimeout(() => {
      closeButtonRef.current?.focus();
    }, 50);

    const FOCUSABLE =
      'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }

      if (e.key === "Tab") {
        const dialog = closeButtonRef.current?.closest("[role='dialog']");
        if (!dialog) return;
        const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
          (el) => !el.closest("[aria-hidden='true']") && el.offsetParent !== null,
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];

        if (e.shiftKey) {
          // Shift+Tab: wrap from first → last
          if (document.activeElement === first) {
            e.preventDefault();
            last.focus();
          }
        } else {
          // Tab: wrap from last → first
          if (document.activeElement === last) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.clearTimeout(focusTimeout);
      document.body.style.overflow = originalOverflow;
      window.removeEventListener("keydown", handleKeyDown);
      previousFocusRef.current?.focus?.();
    };
  }, [isOpen, onClose]);


  if (!isOpen || !room) {
    return null;
  }

  const specs = roomSpecs(room);

  return (
    <div className="fixed inset-0 z-50 overflow-hidden" role="presentation">
      {/* Backdrop overlay */}
      <div
        data-testid="offcanvas-backdrop"
        onClick={onClose}
        aria-hidden="true"
        className="offcanvas-backdrop-enter fixed inset-0 bg-scrim/50 backdrop-blur-xs"
      />

      {/* Slide-over Offcanvas Container */}
      {/* the container owns the viewport width so the pl-6 gutter is
          inside the box — an aside of w-screen would overhang 24px on
          mobile (issue #52). pointer-events pass through the empty part
          so backdrop click-to-close still works */}
      <div className="pointer-events-none fixed inset-y-0 right-0 flex w-screen max-w-full justify-end pl-6 sm:pl-10">
        <aside
          data-testid="room-offcanvas"
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          className="offcanvas-panel-enter pointer-events-auto flex w-full max-w-[560px] flex-col bg-surface shadow-2xl md:max-w-[640px] lg:max-w-[720px]"
        >
          {/* Header */}
          <div className="sticky top-0 z-20 flex items-center justify-between border-b border-border bg-surface/95 px-5 py-3.5 backdrop-blur-md">
            <div>
              {room.branchName && (
                <span className="inline-block text-[12px] font-semibold text-accent">
                  {room.branchName}
                </span>
              )}
              <h2
                id={titleId}
                className="text-[17px] font-bold text-ink sm:text-[19px]"
              >
                {room.name}
              </h2>
            </div>

            <button
              ref={closeButtonRef}
              type="button"
              onClick={onClose}
              aria-label="닫기"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-canvas text-muted transition-colors hover:border-accent hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="h-5 w-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>

          {/* Body Content - Scrollable */}
          <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
            {/* Room Image Banner */}
            <ul aria-label="룸 사진" aria-keyshortcuts="ArrowLeft ArrowRight" className="mb-5 flex snap-x gap-3 overflow-x-auto focus-visible:outline-2 focus-visible:outline-accent" role="list" tabIndex={0}>
              {photoSources.length ? photoSources.map((src, index) => (
                <li className="relative min-w-[82%] snap-start overflow-hidden rounded-card border border-border bg-canvas sm:min-w-[72%]" key={`${index}-${src}`}>
                  {src ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={src}
                      alt={`${room.name} 공간 사진 ${index + 1}`}
                      className="aspect-[16/9] w-full object-cover"
                      onError={() => setPhotoSources((current) => current.map((photo, photoIndex) =>
                        photoIndex === index && photo === src
                          ? photo === "/spacebook-practice-hero.jpg" ? "" : "/spacebook-practice-hero.jpg"
                          : photo,
                      ))}
                    />
                  ) : (
                    <div role="img" aria-label={`${room.name} 사진 없음`} className="flex aspect-[16/9] w-full items-center justify-center text-muted">
                      사진 준비 중
                    </div>
                  )}
                  {src && isPracticeDemoPhoto(src) && (
                    <span className="absolute bottom-3 left-3 rounded-chip bg-scrim/75 px-2 py-1 text-[11px] text-inverse-ink">시연 이미지</span>
                  )}
                </li>
              )) : (
                <li role="img" aria-label={`${room.name} 사진 없음`} className="flex aspect-[16/9] w-full items-center justify-center rounded-card border border-border bg-canvas text-muted">
                  사진 준비 중
                </li>
              )}
            </ul>

            {/* Room Basic Spec Badges */}
            <div className="mb-6 rounded-card border border-border bg-canvas/40 p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border/60 pb-3">
                <span className="text-[13px] text-muted">이용 요금</span>
                <span className="text-[18px] font-bold text-accent">
                  {room.hourlyPrice.toLocaleString("ko-KR")}원
                  <span className="text-[12px] font-normal text-muted">
                    {" "}
                    / 시간
                  </span>
                </span>
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                {specs.map((s) => (
                  <span
                    key={s.label}
                    className="flex items-center gap-1 rounded-chip border border-border/80 bg-surface px-2.5 py-1 text-[12px] font-medium text-ink"
                  >
                    <s.Icon
                      className="h-3.5 w-3.5 shrink-0 text-muted"
                      aria-hidden="true"
                    />
                    {s.label}
                  </span>
                ))}
              </div>
            </div>

            {/* Slot Booking Flow */}
            <div className="space-y-4">
              <h3 className="text-[15px] font-bold text-ink">예약 시간 선택</h3>

              {isLoadingAvailability && (
                <div className="flex flex-col items-center justify-center rounded-card border border-border bg-canvas/30 p-8 text-center">
                  <div className="h-6 w-6 animate-spin rounded-full border-2 border-accent border-t-transparent mb-2" />
                  <p className="text-[13px] text-muted">
                    실시간 예약 가능 시간을 불러오는 중입니다...
                  </p>
                </div>
              )}

              {errorMessage && !isLoadingAvailability && (
                <div
                  role="alert"
                  className="flex flex-col items-center justify-center rounded-card border border-border bg-surface p-6 text-center"
                >
                  <p className="text-[13px] font-medium text-muted mb-3">
                    {errorMessage}
                  </p>
                  {onRetry && (
                    <button
                      type="button"
                      onClick={onRetry}
                      className="rounded-chip border border-accent bg-accent-soft px-4 py-2 text-[12px] font-semibold text-accent hover:bg-accent hover:text-white transition-colors"
                    >
                      다시 시도
                    </button>
                  )}
                </div>
              )}

              {!isLoadingAvailability && !errorMessage && availability && (
                <BookingStep
                  roomId={room.id}
                  roomName={room.name}
                  capacity={room.capacity}
                  hourlyPrice={room.hourlyPrice}
                  extraPersonFeeHourly={room.extraPersonFeeHourly}
                  openHour={room.openHour}
                  closeHour={room.closeHour}
                  dayStartsUtcMs={availability.dayStartsUtcMs}
                  bookings={availability.bookings}
                  bufferMinutes={room.bufferMinutes}
                />
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
