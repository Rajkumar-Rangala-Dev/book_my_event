"use client";

import { Bookmark, CalendarDays, Compass, Home, LayoutGrid, ReceiptText, UserRound, Wallet } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "@/lib/auth";
import { useLang } from "@/lib/i18n";

/** Bottom navigation for signed-in accounts on mobile. Hidden during the booking flow, which has its own sticky action. */
export function MobileTabBar() {
  const { user } = useAuth();
  const { t } = useLang();
  const pathname = usePathname();
  const visible = Boolean(user) && !pathname.startsWith("/book/") && !pathname.startsWith("/login");

  // Lets other fixed elements (e.g. the mobile booking bar) sit just above the tab bar.
  useEffect(() => {
    const root = document.documentElement;
    if (visible) root.style.setProperty("--tabbar-h", "calc(64px + env(safe-area-inset-bottom))");
    else root.style.removeProperty("--tabbar-h");
    return () => {
      root.style.removeProperty("--tabbar-h");
    };
  }, [visible]);

  if (!user || pathname.startsWith("/book/") || pathname.startsWith("/login")) return null;

  const tabs = user.role === "artist"
    ? [
        { href: "/artist", label: t("nav.studio"), Icon: LayoutGrid, exact: true },
        { href: "/artist/bookings", label: t("nav.bookings"), Icon: ReceiptText },
        { href: "/artist/availability", label: t("nav.calendar"), Icon: CalendarDays },
        { href: "/artist/earnings", label: t("nav.earnings"), Icon: Wallet },
        { href: "/artist/profile", label: t("nav.account"), Icon: UserRound },
      ]
    : [
        { href: "/", label: t("nav.home"), Icon: Home, exact: true },
        { href: "/artists", label: t("nav.explore").split(" ")[0], Icon: Compass },
        { href: "/bookings", label: t("nav.bookings"), Icon: ReceiptText },
        { href: "/saved", label: t("nav.saved"), Icon: Bookmark },
        { href: "/account", label: t("nav.account"), Icon: UserRound },
      ];

  return (
    <nav aria-label="Account" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden">
      <ul className="grid grid-cols-5">
        {tabs.map(({ href, label, Icon, exact }) => {
          const active = exact ? pathname === href : pathname.startsWith(href);
          return (
            <li key={href}>
              <Link href={href} aria-current={active ? "page" : undefined} className={`flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium ${active ? "text-ink" : "text-muted"}`}>
                <Icon className="h-5 w-5" strokeWidth={active ? 2.2 : 1.6} />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
