"use client";

import { useEffect, useRef, useState, useId, useCallback } from "react";
import {
  formatBranchKoreanName,
  getBranchCoordinates,
  spreadOverlappingCoords,
  SEOUL_CENTER_COORDINATES,
} from "@/lib/branches";

export interface BranchMapItem {
  id: string;
  name: string;
  address?: string | null;
  phone?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  roomCount?: number;
}

export interface KakaoBranchMapProps {
  branches: BranchMapItem[];
  /** undefined → first branch; null → explicitly no selection (all view) */
  selectedBranchId?: string | null;
  onSelectBranch?: (branchId: string) => void;
  kakaoJsKey?: string;
  className?: string;
}

declare global {
  interface Window {
    kakao?: {
      maps: {
        load: (callback: () => void) => void;
        LatLng: new (lat: number, lng: number) => {
          getLat: () => number;
          getLng: () => number;
        };
        LatLngBounds: new () => {
          extend: (latlng: unknown) => void;
        };
        Map: new (
          container: HTMLElement,
          options: { center: unknown; level: number },
        ) => {
          setCenter: (latlng: unknown) => void;
          panTo: (latlng: unknown) => void;
          setLevel: (level: number) => void;
          setBounds: (
            bounds: unknown,
            paddingTop?: number,
            paddingRight?: number,
            paddingBottom?: number,
            paddingLeft?: number,
          ) => void;
          relayout: () => void;
        };
        Marker: new (options: {
          position: unknown;
          map: unknown;
          title?: string;
        }) => {
          setMap: (map: unknown) => void;
        };
        CustomOverlay: new (options: {
          position: unknown;
          content: HTMLElement | string;
          yAnchor?: number;
          map?: unknown;
        }) => {
          setMap: (map: unknown) => void;
        };
        event: {
          addListener: (target: unknown, type: string, handler: () => void) => void;
        };
      };
    };
  }
}

interface KakaoMapInstance {
  setCenter: (latlng: unknown) => void;
  panTo: (latlng: unknown) => void;
  setLevel: (level: number) => void;
  setBounds: (
    bounds: unknown,
    paddingTop?: number,
    paddingRight?: number,
    paddingBottom?: number,
    paddingLeft?: number,
  ) => void;
  relayout: () => void;
}

interface KakaoOverlayInstance {
  setMap: (map: unknown) => void;
}

export function KakaoBranchMap({
  branches,
  selectedBranchId,
  onSelectBranch,
  kakaoJsKey,
  className = "",
}: KakaoBranchMapProps) {
  const [isExpanded, setIsExpanded] = useState(true);
  const [sdkLoaded, setSdkLoaded] = useState(false);
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<KakaoMapInstance | null>(null);
  const markersRef = useRef<KakaoOverlayInstance[]>([]);
  const containerId = useId();

  // null = explicit "no branch selected" (all-branches view); undefined
  // falls back to the first branch for standalone usages
  const activeBranch =
    selectedBranchId === null
      ? undefined
      : (branches.find((b) => b.id === selectedBranchId) ?? branches[0]);
  const activeKoreanName = activeBranch
    ? formatBranchKoreanName(activeBranch.name)
    : "";

  const handleSelect = useCallback(
    (branchId: string) => {
      onSelectBranch?.(branchId);
      if (!onSelectBranch && typeof window !== "undefined") {
        const url = new URL(window.location.href);
        url.searchParams.set("branch", branchId);
        window.location.href = url.toString();
      }
    },
    [onSelectBranch],
  );

  // Dynamically load Kakao Maps SDK with StrictMode remount and caching resilience
  useEffect(() => {
    if (!kakaoJsKey || typeof window === "undefined") return;

    let isMounted = true;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let existingScript: HTMLScriptElement | null = null;
    let existingLoadHandler: (() => void) | null = null;

    const onSdkReady = () => {
      // Script may load but fail to initialize kakao.maps (bad key, unregistered
      // domain). Only then keep sdkLoaded=false so the fallback view stays.
      if (!isMounted || !window.kakao?.maps) return;
      if (typeof window.kakao.maps.load === "function") {
        window.kakao.maps.load(() => {
          if (isMounted) setSdkLoaded(true);
        });
      } else {
        setSdkLoaded(true);
      }
    };

    // If window.kakao is already available
    if (window.kakao?.maps) {
      onSdkReady();
      return;
    }

    const scriptId = "kakao-maps-sdk";
    const existing = document.getElementById(scriptId) as HTMLScriptElement | null;

    if (existing) {
      if (existing.dataset.loaded === "true" || window.kakao?.maps) {
        onSdkReady();
        return;
      }
      existingLoadHandler = () => {
        existing.dataset.loaded = "true";
        onSdkReady();
      };
      existing.addEventListener("load", existingLoadHandler);
      existingScript = existing;
    } else {
      const script = document.createElement("script");
      script.id = scriptId;
      script.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${kakaoJsKey}&autoload=false`;
      script.async = true;
      script.onload = () => {
        script.dataset.loaded = "true";
        onSdkReady();
      };
      document.head.appendChild(script);
    }

    // Safety polling for remount / fast-cache environments
    let attempts = 0;
    pollTimer = setInterval(() => {
      attempts++;
      if (window.kakao?.maps) {
        if (pollTimer) clearInterval(pollTimer);
        onSdkReady();
      } else if (attempts >= 20) {
        if (pollTimer) clearInterval(pollTimer);
      }
    }, 100);

    return () => {
      isMounted = false;
      if (pollTimer) clearInterval(pollTimer);
      if (existingScript && existingLoadHandler) {
        existingScript.removeEventListener("load", existingLoadHandler);
      }
    };
  }, [kakaoJsKey]);

  // Fit the viewport so every branch marker stays on screen. Branches are
  // spread across Seoul (e.g. 강남~홍대 ~10km), so a fixed zoom level can push
  // other markers off-screen. Returns false for 0-1 branches.
  const fitAllBranches = useCallback(() => {
    const kakao = typeof window !== "undefined" ? window.kakao : undefined;
    const map = mapInstanceRef.current;
    if (!kakao?.maps || !map || branches.length <= 1) return false;

    const bounds = new kakao.maps.LatLngBounds();
    // fit the *spread* marker positions — raw coords would leave fanned
    // markers outside the viewport (they shift up to ~1km)
    spreadOverlappingCoords(
      branches.map((b) => getBranchCoordinates(b)),
    ).forEach((coords) => {
      bounds.extend(new kakao.maps.LatLng(coords.lat, coords.lng));
    });
    // Padding leaves room for the pill overlays lifted by yAnchor
    map.setBounds(bounds, 64, 48, 64, 48);
    return true;
  }, [branches]);

  // Handle map resizing and viewport refit when expanding
  useEffect(() => {
    if (!isExpanded || !mapInstanceRef.current) return;
    const kakao = typeof window !== "undefined" ? window.kakao : undefined;
    if (!kakao?.maps) return;

    mapInstanceRef.current.relayout();
    if (!fitAllBranches()) {
      const coords = activeBranch
        ? getBranchCoordinates(activeBranch)
        : SEOUL_CENTER_COORDINATES;
      const center = new kakao.maps.LatLng(coords.lat, coords.lng);
      mapInstanceRef.current.setCenter(center);
    }
  }, [isExpanded, activeBranch, fitAllBranches]);

  // Initialize or update Kakao Map when SDK is ready and expanded
  useEffect(() => {
    const kakao = typeof window !== "undefined" ? window.kakao : undefined;
    if (!sdkLoaded || !mapContainerRef.current || !kakao?.maps) return;

    // Render accessible, XSS-safe CustomOverlay markers for each branch.
    // Pins closer than ~1.4km (강남/역삼, plus identical fallback coords)
    // collide at the fit-all zoom — fan close clusters apart (issue #55).
    const adjusted = spreadOverlappingCoords(
      branches.map((b) => getBranchCoordinates(b)),
    );

    // pan/zoom targets the *displayed* (spread) position — the raw pin
    // and the visible pill are ~1km apart inside a cluster
    const activeIdx = activeBranch
      ? branches.findIndex((b) => b.id === activeBranch.id)
      : -1;
    const coords =
      activeIdx >= 0 ? adjusted[activeIdx] : SEOUL_CENTER_COORDINATES;

    const center = new kakao.maps.LatLng(coords.lat, coords.lng);

    // Initialize Map instance if not created
    if (!mapInstanceRef.current) {
      const map = new kakao.maps.Map(mapContainerRef.current, {
        center,
        level: 7,
      });
      mapInstanceRef.current = map;
      fitAllBranches();
    } else {
      mapInstanceRef.current.panTo(center);
    }

    const map = mapInstanceRef.current;

    // Clear existing markers
    markersRef.current.forEach((marker) => marker.setMap(null));
    markersRef.current = [];
    branches.forEach((branch, idx) => {
      const bCoords = adjusted[idx];
      const position = new kakao.maps.LatLng(bCoords.lat, bCoords.lng);
      const isSelected = branch.id === activeBranch?.id;
      const kName = formatBranchKoreanName(branch.name);

      // Create interactive button element safely without innerHTML
      const overlayBtn = document.createElement("button");
      overlayBtn.type = "button";
      overlayBtn.setAttribute("data-testid", `map-overlay-marker-${branch.id}`);
      overlayBtn.setAttribute(
        "aria-label",
        `${kName}${isSelected ? " (선택됨)" : ""}`,
      );
      overlayBtn.className = `cursor-pointer rounded-full border px-3 py-1.5 text-xs font-semibold shadow-card transition-all focus:outline-2 focus:outline-accent ${
        isSelected
          ? "border-accent bg-accent text-white scale-110 ring-4 ring-accent/20"
          : "border-border bg-surface text-ink hover:scale-105"
      }`;

      // Set text safely to prevent XSS
      overlayBtn.textContent = kName;
      overlayBtn.onclick = () => handleSelect(branch.id);

      const overlay = new kakao.maps.CustomOverlay({
        position,
        content: overlayBtn,
        yAnchor: 1.2,
        map,
      });

      markersRef.current.push(overlay);
    });
  }, [sdkLoaded, isExpanded, activeBranch, branches, handleSelect, fitAllBranches]);

  if (branches.length === 0) {
    return null;
  }

  return (
    <div
      data-testid="kakao-branch-map"
      className={`rounded-card border border-border bg-surface shadow-card overflow-hidden transition-all ${className}`}
    >
      {/* Header bar */}
      <div className="flex items-center justify-between gap-3 border-b border-border/80 px-4 py-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-accent-soft text-accent">
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 2a8 8 0 0 0-8 8c0 5.25 8 12 8 12s8-6.75 8-12a8 8 0 0 0-8-8z" />
              <circle cx="12" cy="10" r="3" />
            </svg>
          </span>
          <div className="min-w-0">
            <h2 className="break-keep text-[14px] font-semibold text-ink sm:text-[15px]">
              지도로 지점 찾기
            </h2>
            <p className="text-[11px] text-muted sm:text-[12px]">
              카카오 지도에서 지점을 선택해 주변 룸을 바로 확인하세요.
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {/* Refit the viewport so every branch marker is visible again
              after the user pans or selects a marker */}
          <button
            type="button"
            onClick={() => {
              if (!isExpanded) setIsExpanded(true);
              fitAllBranches();
            }}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-canvas px-3 py-1.5 text-[12px] font-medium text-muted transition-colors hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="h-3.5 w-3.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 2a8 8 0 0 0-8 8c0 5.25 8 12 8 12s8-6.75 8-12a8 8 0 0 0-8-8z" />
              <circle cx="12" cy="10" r="3" />
            </svg>
            <span>전체지점</span>
          </button>

          {/* Collapse/Expand toggle */}
          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            aria-expanded={isExpanded}
            aria-controls={`map-body-${containerId}`}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-canvas px-3 py-1.5 text-[12px] font-medium text-muted transition-colors hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent"
          >
            <span>{isExpanded ? "지도 접기" : "지도 펼치기"}</span>
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              className={`h-3.5 w-3.5 transition-transform duration-200 ${
                isExpanded ? "rotate-180" : ""
              }`}
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M5 7.5l5 5 5-5" />
            </svg>
          </button>
        </div>
      </div>

      {/* Map body (always present in DOM to retain map instance, hidden when collapsed) */}
      <div
        id={`map-body-${containerId}`}
        className={`relative ${isExpanded ? "block" : "hidden"}`}
      >
        {/* Actual Kakao map element (rendered when SDK loads) */}
        <div
          ref={mapContainerRef}
          className={`h-[300px] w-full bg-canvas/40 transition-[height] duration-300 sm:h-[380px] lg:h-[440px] ${
            sdkLoaded ? "block" : "hidden"
          }`}
        />

        {/* Interactive Fallback Map (visible when SDK is loading, unavailable, or in test env) */}
        {!sdkLoaded && (
          <div
            className="relative h-[300px] w-full overflow-hidden bg-gradient-to-br from-canvas via-surface to-accent-soft/20 p-4 transition-[height] duration-300 sm:h-[380px] sm:p-6 lg:h-[440px]"
          >
            {/* Decorative Seoul Map grid lines */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-15"
              style={{
                backgroundImage:
                  "radial-gradient(#1E2A4A 1px, transparent 1px), linear-gradient(to right, rgba(30,42,74,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(30,42,74,0.06) 1px, transparent 1px)",
                backgroundSize: "24px 24px, 48px 48px, 48px 48px",
              }}
            />

            {/* Han River stylized curved SVG representation */}
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full opacity-25"
              preserveAspectRatio="none"
              viewBox="0 0 400 200"
            >
              <path
                d="M0,110 C80,120 140,80 220,105 C300,130 350,115 400,95"
                fill="none"
                stroke="#A8B6CA"
                strokeWidth="16"
                strokeLinecap="round"
              />
              <text
                x="200"
                y="125"
                fill="#7185A3"
                fontSize="10"
                fontWeight="600"
                opacity="0.6"
              >
                한강
              </text>
            </svg>

            {/* Interactive Branch Pins on Map */}
            <div className="relative z-10 flex h-full flex-col justify-between">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-chip border border-accent/20 bg-surface/90 px-2.5 py-1 text-[11px] font-medium text-accent backdrop-blur-sm">
                  <span className="h-1.5 w-1.5 rounded-full bg-accent animate-pulse" />
                  서울 주요 지점 안내
                </span>
                <span className="text-[11px] text-muted">
                  마커를 클릭하여 지점을 선택하세요
                </span>
              </div>

              {/* Map Pins layout */}
              <div className="my-auto grid grid-cols-2 gap-3 sm:grid-cols-4">
                {branches.map((b) => {
                  const isSelected = b.id === activeBranch?.id;
                  const kName = formatBranchKoreanName(b.name);
                  return (
                    <button
                      key={b.id}
                      type="button"
                      data-testid={`branch-pin-${b.id}`}
                      aria-current={isSelected ? "true" : undefined}
                      aria-label={`${kName} 지점 선택`}
                      onClick={() => handleSelect(b.id)}
                      className={`group relative flex flex-col items-center rounded-card border p-3 text-center transition-all duration-300 hover:scale-[1.03] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-accent ${
                        isSelected
                          ? "border-accent bg-surface shadow-card ring-2 ring-accent"
                          : "border-border/80 bg-surface/85 backdrop-blur-sm hover:border-accent/60"
                      }`}
                    >
                      <span
                        className={`mb-2 flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold transition-colors ${
                          isSelected
                            ? "bg-accent text-white"
                            : "bg-canvas text-ink group-hover:bg-accent-soft group-hover:text-accent"
                        }`}
                      >
                        <svg
                          aria-hidden="true"
                          viewBox="0 0 24 24"
                          className="h-4 w-4"
                          fill={isSelected ? "currentColor" : "none"}
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <path d="M12 2a8 8 0 0 0-8 8c0 5.25 8 12 8 12s8-6.75 8-12a8 8 0 0 0-8-8z" />
                          <circle cx="12" cy="10" r="3" fill="currentColor" />
                        </svg>
                      </span>
                      <span className="text-[13px] font-bold text-ink group-hover:text-accent">
                        {kName}
                      </span>
                      {b.roomCount !== undefined && (
                        <span className="mt-0.5 text-[10px] text-muted">
                          룸 {b.roomCount}개
                        </span>
                      )}
                      {isSelected && (
                        <span className="mt-1 rounded-full bg-accent-soft px-2 py-0.5 text-[9px] font-semibold text-accent">
                          선택됨
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="text-center text-[11px] text-muted">
                카카오 지도 API 키 연동 시 실제 지도 위 마커로 표시됩니다
              </div>
            </div>
          </div>
        )}

        {/* Selected branch summary footer inside map */}
        {activeBranch && (
          <div className="border-t border-border/60 bg-surface px-4 py-3 sm:px-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="inline-block h-2 w-2 rounded-full bg-accent" />
                  <span className="text-[13px] font-semibold text-ink sm:text-[14px]">
                    선택된 지점: {activeKoreanName}
                  </span>
                  {activeBranch.roomCount !== undefined && (
                    <span className="rounded-full bg-canvas px-2 py-0.5 text-[11px] text-muted border border-border">
                      룸 {activeBranch.roomCount}개 이용 가능
                    </span>
                  )}
                </div>
                {activeBranch.address && (
                  <p className="mt-0.5 text-[12px] text-muted pl-4">
                    {activeBranch.address}
                  </p>
                )}
              </div>

              {/* Mobile-scrollable quick selection chips */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0 pl-4 sm:pl-0 no-scrollbar">
                {branches.map((b) => {
                  const isSelected = b.id === activeBranch.id;
                  const kName = formatBranchKoreanName(b.name);
                  return (
                    <button
                      key={b.id}
                      type="button"
                      data-testid={`map-select-${b.id}`}
                      aria-pressed={isSelected}
                      onClick={() => handleSelect(b.id)}
                      className={`shrink-0 rounded-chip border px-2.5 py-1 text-[11px] font-medium transition-all focus-visible:outline-2 focus-visible:outline-accent ${
                        isSelected
                          ? "border-accent bg-accent-soft text-accent font-semibold"
                          : "border-border bg-canvas text-muted hover:text-ink hover:border-accent/40"
                      }`}
                    >
                      {kName}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
