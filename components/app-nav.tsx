"use client";

import { usePathname } from "next/navigation";
import { SiteNav } from "./site-nav";
import type { NavItem } from "@/lib/nav";

export function AppNav({ items, brand }: { items: NavItem[]; brand?: string }) {
  const pathname = usePathname();
  return <SiteNav items={items} activePath={pathname} brand={brand} />;
}
