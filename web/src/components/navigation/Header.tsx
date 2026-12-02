"use client";

import { Bell, Menu, Search, ShoppingBag, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useCart } from "@/lib/cart";
import { useLang } from "@/lib/i18n";
import { Logo } from "./Logo";

export function Header() {
  const { user, logout } = useAuth();
  const { t, lang, setLang } = useLang();
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [scrolled, setScrolled] = useState(false);
  const { items: cartItems } = useCart();

  const [menuPath, setMenuPath] = useState(pathname);
  if (menuPath !== pathname) {
    setMenuPath(pathname);
    setOpen(false);
  }

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!user) return;
    let alive = true;
    const load = () => api<{ count: number }>("/notifications/unread-count").then((r) => alive && setUnread(r.count)).catch(() => {});
    load();
    const id = window.setInterval(load, 60000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [user, pathname]);

  const isArtist = user?.role === "artist";
  const links = isArtist
    ? [{ href: "/artist", label: t("nav.studio") }, { href: "/artist/bookings", label: t("nav.bookings") }, { href: "/artist/availability", label: t("nav.calendar") }, { href: "/artist/earnings", label: t("nav.earnings") }]
    : [
        { href: "/", label: t("nav.home") },
        { href: "/singers", label: t("nav.singers") },
        { href: "/musicians", label: t("nav.musicians") },
        { href: "/artists", label: t("nav.explore") },
        { href: "/how-it-works", label: t("nav.how") },
        { href: "/become-an-artist", label: t("nav.become") },
      ];
  const isActive = (href: string) => (href === "/" || href === "/artist" ? pathname === href : !href.includes("#") && pathname.startsWith(href));

  return (
    <header className={`sticky top-0 z-40 border-b bg-page/92 backdrop-blur-md transition-colors duration-300 ${scrolled ? "border-ink/20" : "border-transparent"}`}>
      <div className="container-x flex h-[72px] items-center justify-between gap-6">
        <Logo />
        <nav className="hidden items-center gap-1 lg:flex" aria-label="Main">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              aria-current={isActive(l.href) ? "page" : undefined}
              className={`relative whitespace-nowrap rounded-full px-3 py-2 text-sm font-medium transition-colors duration-200 hover:text-ink ${isActive(l.href) ? "text-ink" : "text-charcoal/80"}`}
            >
              {l.label}
              {isActive(l.href) && <motion.span layoutId="nav-underline" className="absolute inset-x-3 -bottom-[1px] h-[2px] rounded-full bg-madder" />}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setLang(lang === "en" ? "te" : "en")}
            className="hidden h-10 rounded-full px-3 text-[13px] font-medium text-charcoal hover:bg-paper sm:inline-flex sm:items-center"
            aria-label={lang === "en" ? "Switch to Telugu" : "Switch to English"}
          >
            {lang === "en" ? "తెలుగు" : "English"}
          </button>
          {!isArtist && (
            <Link href="/checkout" className="relative flex h-10 w-10 items-center justify-center rounded-full text-charcoal hover:bg-paper" aria-label={`${t("nav.cart")}${cartItems.length ? `, ${cartItems.length} artist${cartItems.length > 1 ? "s" : ""}` : ", empty"}`}>
              <ShoppingBag className="h-[18px] w-[18px]" strokeWidth={1.75} />
              {cartItems.length > 0 && <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-ink px-1 text-[10px] font-bold text-white">{cartItems.length}</span>}
            </Link>
          )}
          {user ? (
            <>
              <Link href="/notifications" className="relative flex h-10 w-10 items-center justify-center rounded-full text-charcoal hover:bg-paper" aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}>
                <Bell className="h-[18px] w-[18px]" strokeWidth={1.75} />
                {unread > 0 && <span className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-ink px-1 text-[10px] font-bold text-white">{unread > 9 ? "9+" : unread}</span>}
              </Link>
              <Link href={isArtist ? "/artist/profile" : "/account"} className="hidden h-10 items-center gap-2 whitespace-nowrap rounded-full border border-line pl-1 pr-4 text-[13px] font-medium hover:border-ink md:inline-flex">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-ink text-xs font-semibold text-white">{(user.full_name || "U").slice(0, 1).toUpperCase()}</span>
                {user.full_name?.split(" ")[0] || t("nav.account")}
              </Link>
              {!isArtist && <Link href="/artists" className="btn-primary btn-sm hidden whitespace-nowrap 2xl:inline-flex"><Search className="h-4 w-4" />{t("nav.find")}</Link>}
            </>
          ) : (
            <>
              <Link href={`/login?next=${encodeURIComponent(pathname)}`} className="hidden h-10 items-center rounded-full px-4 text-sm font-medium text-ink hover:bg-paper md:inline-flex">{t("nav.signin")}</Link>
              <Link href="/login?mode=register" className="btn-secondary btn-sm hidden whitespace-nowrap md:inline-flex">{t("nav.register")}</Link>
              <Link href="/artists" className="btn-primary btn-sm hidden whitespace-nowrap 2xl:inline-flex"><Search className="h-4 w-4" />{t("nav.find")}</Link>
            </>
          )}
          <button type="button" className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-paper lg:hidden" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="mobile-menu" aria-label={open ? "Close menu" : "Open menu"}>
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {open && (
          <motion.nav
            id="mobile-menu"
            aria-label="Mobile"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden border-t border-ink/20 bg-page lg:hidden"
          >
            <div className="container-x py-4">
              {links.map((l) => (
                <Link key={l.href} href={l.href} className="flex h-14 items-center justify-between border-b border-line font-display text-lg font-semibold">
                  {l.label}
                  <span aria-hidden className="text-muted">→</span>
                </Link>
              ))}
              {!isArtist && <Link href="/event-request" className="flex h-14 items-center border-b border-line text-[15px] text-charcoal">{t("nav.outside")}</Link>}
              <div className="mt-5 flex flex-wrap gap-3">
                {user ? (
                  <button type="button" className="btn-secondary flex-1" onClick={() => { logout(); router.push("/"); }}>{t("nav.logout")}</button>
                ) : (
                  <>
                    <Link href="/login" className="btn-secondary flex-1">{t("nav.signin")}</Link>
                    <Link href="/login?mode=register" className="btn-primary flex-1">{t("nav.register")}</Link>
                  </>
                )}
                <button type="button" onClick={() => setLang(lang === "en" ? "te" : "en")} className="btn-secondary w-full sm:hidden">{lang === "en" ? "తెలుగు" : "English"}</button>
              </div>
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
