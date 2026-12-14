"use client";

import { Bell, Bookmark, CalendarDays, ChevronDown, LogOut, Menu, Search, ShoppingBag, UserRound, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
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
              <AccountMenu
                name={user.full_name?.split(" ")[0] || t("nav.account")}
                initial={(user.full_name || "U").slice(0, 1).toUpperCase()}
                items={isArtist
                  ? [{ href: "/artist/profile", label: "Studio profile", Icon: UserRound }, { href: "/artist/bookings", label: t("nav.bookings"), Icon: CalendarDays }]
                  : [{ href: "/account", label: t("nav.account"), Icon: UserRound }, { href: "/bookings", label: t("nav.bookings"), Icon: CalendarDays }, { href: "/saved", label: t("nav.saved"), Icon: Bookmark }]}
                signOutLabel={t("nav.logout")}
                onSignOut={() => { logout(); router.push("/"); }}
              />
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
type MenuItem = { href: string; label: string; Icon: typeof UserRound };
/** Name button with a small dropdown (account pages and sign out). Disclosure pattern: Tab, arrows, Escape. */
function AccountMenu({ name, initial, items, signOutLabel, onSignOut }: { name: string; initial: string; items: MenuItem[]; signOutLabel: string; onSignOut: () => void }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const [openPath, setOpenPath] = useState(pathname);
  if (openPath !== pathname) {
    setOpenPath(pathname);
    setOpen(false);
  }
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  const focusables = () => Array.from(listRef.current?.querySelectorAll<HTMLElement>("a,button") ?? []);
  const onListKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    const els = focusables();
    const i = els.indexOf(document.activeElement as HTMLElement);
    const next = e.key === "Home" ? 0 : e.key === "End" ? els.length - 1 : (i + (e.key === "ArrowDown" ? 1 : -1) + els.length) % els.length;
    els[next]?.focus();
  };
  const onButtonKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      window.requestAnimationFrame(() => focusables()[0]?.focus());
    }
  };
  // Close when keyboard focus moves out of the menu.
  const onBlur = (e: React.FocusEvent) => {
    if (open && !rootRef.current?.contains(e.relatedTarget as Node | null)) setOpen(false);
  };
  const itemCls = "flex h-11 w-full items-center gap-3 rounded-[4px] px-3 text-left text-sm font-medium text-charcoal outline-none transition-colors hover:bg-paper hover:text-ink focus-visible:bg-paper focus-visible:text-ink";
  return (
    <div ref={rootRef} className="relative hidden md:block" onBlur={onBlur}>
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={onButtonKey}
        className={`inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-full border pl-1 pr-3 text-[13px] font-medium transition-colors hover:border-ink ${open ? "border-ink" : "border-line"}`}
      >
        <span aria-hidden className="flex h-8 w-8 items-center justify-center rounded-full bg-ink text-xs font-semibold text-white">{initial}</span>
        {name}
        <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${open ? "rotate-180" : ""}`} aria-hidden />
        <span className="sr-only">, account menu</span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            id={id}
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
            className="glass absolute right-0 top-[calc(100%+10px)] z-50 w-56 p-1.5"
          >
            <ul ref={listRef} onKeyDown={onListKey} className="space-y-0.5">
              {items.map(({ href, label, Icon }) => (
                <li key={href}>
                  <Link href={href} className={itemCls} aria-current={pathname === href ? "page" : undefined} onClick={() => setOpen(false)}>
                    <Icon className="h-4 w-4 shrink-0" strokeWidth={1.7} aria-hidden />{label}
                  </Link>
                </li>
              ))}
              <li className="mt-1 border-t border-dashed border-ink/30 pt-1">
                <button type="button" className={itemCls} onClick={() => { setOpen(false); onSignOut(); }}>
                  <LogOut className="h-4 w-4 shrink-0" strokeWidth={1.7} aria-hidden />{signOutLabel}
                </button>
              </li>
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
