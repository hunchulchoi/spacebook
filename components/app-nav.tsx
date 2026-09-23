"use client";

import { usePathname } from "next/navigation";
import { SiteNav } from "./site-nav";
import type { NavItem } from "@/lib/nav";

export function AppNav({
  items,
  brand,
  maxWidth,
  search = false,
}: {
  items: NavItem[];
  brand?: string;
  maxWidth?: number;
  search?: boolean;
}) {
  const pathname = usePathname() ?? "";
  return (
    <SiteNav
      items={items}
      activePath={pathname}
      brand={brand}
      maxWidth={maxWidth}
      search={search}
    />
  );
}
