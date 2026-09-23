export interface NavItem {
  href: string;
  label: string;
  /** additional path prefixes that should mark this item active */
  match?: string[];
}

export const CUSTOMER_NAV: NavItem[] = [
  { href: "/book", label: "예약하기", match: ["/book", "/branch"] },
  { href: "/book/lookup", label: "예약 조회" },
];

export const ADMIN_NAV: NavItem[] = [
  { href: "/admin/grid", label: "타임그리드" },
  { href: "/admin/bookings", label: "예약 목록" },
  { href: "/admin/migration", label: "데이터 대사" },
];
