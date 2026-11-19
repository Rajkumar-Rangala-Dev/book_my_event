"use client";

import { CalendarDays, Disc3, IdCard, LayoutGrid, ReceiptText, UserRound, Wallet } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { RequireAuth } from "@/components/RequireAuth";

const NAV = [
  { href: "/artist", label: "Overview", Icon: LayoutGrid },
  { href: "/artist/bookings", label: "Booking requests", Icon: ReceiptText },
  { href: "/artist/availability", label: "Availability", Icon: CalendarDays },
  { href: "/artist/profile", label: "Profile", Icon: UserRound },
  { href: "/artist/music", label: "Packages & portfolio", Icon: Disc3 },
  { href: "/artist/earnings", label: "Earnings", Icon: Wallet },
  { href: "/artist/verification", label: "Verification", Icon: IdCard },
];

/** Artist studio shell: same design system, tuned for productivity with a persistent side nav. */
export default function ArtistLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <RequireAuth role="artist">
      <div className="container-x grid gap-8 py-8 md:py-12 lg:grid-cols-[240px_1fr] lg:gap-12">
        <nav aria-label="Artist studio" className="lg:sticky lg:top-24 lg:h-fit">
          <p className="eyebrow mb-4 hidden px-4 lg:block">Artist studio</p>
          <ul className="-mx-5 flex gap-1 overflow-x-auto px-5 no-scrollbar lg:mx-0 lg:flex-col lg:px-0">
            {NAV.map(({ href, label, Icon }) => {
              const active = href === "/artist" ? pathname === "/artist" : pathname.startsWith(href);
              return (
                <li key={href} className="shrink-0">
                  <Link href={href} aria-current={active ? "page" : undefined}
                    className={`flex h-11 items-center gap-3 rounded-xl px-4 text-sm font-medium transition ${active ? "bg-ink text-white" : "text-charcoal hover:bg-paper"}`}>
                    <Icon className="h-4 w-4" strokeWidth={1.7} aria-hidden />{label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="min-w-0">{children}</div>
      </div>
    </RequireAuth>
  );
}
