"use client";

import { useCallback, useEffect, useState } from "react";
import { BookEntryHeader } from "@/components/book-entry-header";
import {
  BookRoomCatalog,
  type CatalogRoomItem,
} from "@/components/book-room-catalog";
import {
  KakaoBranchMap,
  type BranchMapItem,
} from "@/components/kakao-branch-map";
import { findBranchBySlug, formatBranchKoreanName } from "@/lib/branches";

export interface ExplorerBranch extends BranchMapItem {
  slug: string;
}

export interface BranchExplorerProps {
  branches: ExplorerBranch[];
  roomsByBranch: Record<string, CatalogRoomItem[]>;
  initialBranchId?: string;
  initialRoomId?: string;
  kakaoJsKey?: string;
}

export function BranchExplorer({
  branches,
  roomsByBranch,
  initialBranchId,
  initialRoomId,
  kakaoJsKey,
}: BranchExplorerProps) {
  // "all" = 전체 지점 — the default when no deep link pins a branch
  const [selectedId, setSelectedId] = useState(
    () => initialBranchId ?? "all",
  );
  // After the user switches branches, ?room= is dropped from the URL and the
  // catalog remounts — never re-seed it with the initial room id.
  const [interacted, setInteracted] = useState(false);
  const isAll = selectedId === "all";
  const branch = isAll
    ? undefined
    : (branches.find((b) => b.id === selectedId) ?? branches[0]);
  const branchKoreanName = branch ? formatBranchKoreanName(branch.name) : "";
  const rooms = isAll
    ? branches.flatMap((b) => roomsByBranch[b.id] ?? [])
    : branch
      ? (roomsByBranch[branch.id] ?? [])
      : [];
  // Only seed the drawer when the room actually belongs to this branch.
  const validInitialRoomId =
    !interacted && initialRoomId && rooms.some((r) => r.id === initialRoomId)
      ? initialRoomId
      : undefined;

  // Client-side branch switch — updates state and URL without navigation,
  // dropping any stale ?room= param that belongs to the previous branch.
  const handleSelect = useCallback(
    (branchId: string) => {
      const target = branches.find((b) => b.id === branchId);
      if (branchId !== "all" && !target) return; // unknown id — no state/URL drift
      setInteracted(true);
      setSelectedId(branchId);
      if (typeof window === "undefined") return;
      const url = target
        ? `/branch/${encodeURIComponent(target.slug)}`
        : "/branch/all";
      if (window.location.pathname !== url) {
        window.history.pushState(null, "", url);
      }
    },
    [branches],
  );

  // Browser back/forward: restore selection from the /branch/<slug> path.
  // Matches the assigned slug first, then falls back to name-based lookup.
  useEffect(() => {
    const onPopState = () => {
      const match = window.location.pathname.match(/^\/branch\/(.+)$/);
      if (!match) return;
      let decoded = match[1];
      try {
        decoded = decodeURIComponent(match[1]);
      } catch {
        // keep raw
      }
      if (decoded.toLowerCase() === "all") {
        setInteracted(true);
        setSelectedId("all");
        return;
      }
      const target =
        branches.find(
          (b) => b.slug.toLowerCase() === decoded.toLowerCase(),
        ) ?? findBranchBySlug(branches, decoded);
      if (target) {
        setInteracted(true);
        setSelectedId(target.id);
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [branches]);

  return (
    <div className="space-y-6">
      <BookEntryHeader
        title="음악 연습실 예약"
        subtitle={
          isAll
            ? "전체 지점의 룸을 선택하세요."
            : branch
              ? `${branchKoreanName}의 룸을 선택하세요.`
              : "지점을 선택하세요."
        }
      />

      {branches.length > 0 && (
        <KakaoBranchMap
          branches={branches}
          selectedBranchId={isAll ? null : branch?.id}
          onSelectBranch={handleSelect}
          kakaoJsKey={kakaoJsKey}
        />
      )}

      {branches.length > 1 && (
        <div
          role="group"
          aria-label="지점 선택"
          className="flex gap-2 overflow-x-auto pb-1"
        >
          <button
            type="button"
            data-testid="branch-chip-all"
            aria-current={isAll ? "true" : undefined}
            onClick={() => handleSelect("all")}
            className={`flex min-h-[44px] shrink-0 items-center rounded-chip border px-4 py-2 text-[13px] font-medium transition-all duration-300 [transition-timing-function:cubic-bezier(0.16,1,0.3,1)] hover:scale-[1.02] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 ${
              isAll
                ? "border-accent bg-accent-soft text-accent"
                : "border-border bg-surface text-muted hover:text-ink"
            }`}
          >
            전체
          </button>
          {branches.map((b) => {
            const on = !isAll && b.id === branch?.id;
            const kName = formatBranchKoreanName(b.name);
            return (
              <button
                key={b.id}
                type="button"
                data-testid={`branch-chip-${b.id}`}
                aria-current={on ? "true" : undefined}
                onClick={() => handleSelect(b.id)}
                className={`flex min-h-[44px] shrink-0 items-center rounded-chip border px-4 py-2 text-[13px] font-medium transition-all duration-300 [transition-timing-function:cubic-bezier(0.16,1,0.3,1)] hover:scale-[1.02] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 ${
                  on
                    ? "border-accent bg-accent-soft text-accent"
                    : "border-border bg-surface text-muted hover:text-ink"
                }`}
              >
                {kName}
              </button>
            );
          })}
        </div>
      )}

      {branches.length === 0 ? (
        <p className="break-keep rounded-card border border-border bg-surface p-6 text-center text-[14px] text-muted">
          등록된 지점이 없습니다.
        </p>
      ) : rooms.length === 0 ? (
        <p className="break-keep rounded-card border border-border bg-surface p-6 text-center text-[14px] text-muted">
          {isAll ? "등록된 룸이 없습니다." : "이 지점에 등록된 룸이 없습니다."}
        </p>
      ) : (
        <BookRoomCatalog
          key={selectedId}
          branchName={isAll ? "전체 지점" : branchKoreanName}
          initialSelectedRoomId={validInitialRoomId}
          rooms={rooms}
        />
      )}
    </div>
  );
}
