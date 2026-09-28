export interface NavItem {
  href: string;
  label: string;
  /** additional path prefixes that should mark this item active */
  match?: string[];
  /** named window target — e.g. "spacebook-admin" reuses one window
   *  instead of opening a new tab on every click */
  target?: string;
}

export const CUSTOMER_NAV: NavItem[] = [
  { href: "/book", label: "예약하기", match: ["/book", "/branch"] },
  { href: "/book/lookup", label: "예약 조회" },
  { href: "/admin", label: "어드민", target: "spacebook-admin" },
];

export const ADMIN_NAV: NavItem[] = [
  { href: "/admin/grid", label: "타임그리드" },
  { href: "/admin/bookings", label: "예약 목록" },
];
