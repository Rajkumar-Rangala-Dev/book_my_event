"use client";

import { Mail, MessageCircle, Phone } from "lucide-react";

/* Minimal outline marks in the same stroke style as Lucide (brand icons are not shipped by Lucide). */
type IconProps = { className?: string; strokeWidth?: number; "aria-label"?: string };
const svgBase = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
const Instagram = ({ strokeWidth = 1.6, ...p }: IconProps) => (
  <svg {...svgBase} strokeWidth={strokeWidth} role="img" {...p}><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r="0.6" fill="currentColor" /></svg>
);
const Youtube = ({ strokeWidth = 1.6, ...p }: IconProps) => (
  <svg {...svgBase} strokeWidth={strokeWidth} role="img" {...p}><rect x="2.5" y="5.5" width="19" height="13" rx="4" /><path d="m10 9.5 4.5 2.5-4.5 2.5z" /></svg>
);
const Facebook = ({ strokeWidth = 1.6, ...p }: IconProps) => (
  <svg {...svgBase} strokeWidth={strokeWidth} role="img" {...p}><path d="M14.5 8H16V4.5h-2.2C11.6 4.5 10.5 6 10.5 8.2V10H8v3.4h2.5V20H14v-6.6h2.3l.4-3.4H14V8.6c0-.4.2-.6.5-.6z" /></svg>
);
import Link from "next/link";
import { useLang } from "@/lib/i18n";
import { Logo } from "./Logo";

const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "support@bookmyevent.in";
const SUPPORT_PHONE = process.env.NEXT_PUBLIC_SUPPORT_PHONE || "";

const COLUMNS = [
  { title: "Explore", links: [["Singers", "/singers"], ["Musicians", "/musicians"], ["Explore all artists", "/artists"], ["How it works", "/how-it-works"], ["Events outside AP & TS", "/event-request"]] },
  { title: "Artists", links: [["Become an artist", "/become-an-artist"], ["Artist sign in", "/login?role=artist"], ["Artist agreement", "/policies#artists"]] },
  { title: "Company", links: [["About", "/about"], ["Customer support", "/support"], ["Privacy policy", "/policies#privacy"], ["Terms & cancellation", "/policies"]] },
];

export function Footer() {
  const { t } = useLang();
  return (
    <footer className="on-dark grain bg-ink text-white">
      <div className="container-x grid gap-12 py-16 md:grid-cols-12 md:py-20">
        <div className="md:col-span-4">
          <Logo tone="light" />
          <p className="mt-5 max-w-xs text-sm leading-relaxed text-white/60">{t("footer.tag")}</p>
          <ul className="mt-6 space-y-2 text-sm text-white/80">
            <li><a href={`mailto:${SUPPORT_EMAIL}`} className="inline-flex items-center gap-2 hover:text-white"><Mail className="h-4 w-4" strokeWidth={1.6} />{SUPPORT_EMAIL}</a></li>
            {SUPPORT_PHONE && <li><a href={`tel:${SUPPORT_PHONE}`} className="inline-flex items-center gap-2 hover:text-white"><Phone className="h-4 w-4" strokeWidth={1.6} />{SUPPORT_PHONE}</a></li>}
          </ul>
        </div>
        {COLUMNS.map((c) => (
          <div key={c.title} className="md:col-span-2 md:col-start-auto">
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-white/40">{c.title}</p>
            <ul className="mt-5 space-y-3 text-sm">
              {c.links.map(([label, href]) => <li key={href}><Link href={href} className="text-white/80 transition hover:text-white">{label}</Link></li>)}
            </ul>
          </div>
        ))}
        <div className="md:col-span-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-white/40">Follow</p>
          <ul className="mt-5 flex flex-wrap gap-2">
            {([[Instagram, "Instagram"], [Youtube, "YouTube"], [Facebook, "Facebook"], [MessageCircle, "WhatsApp"]] as const).map(([Icon, label]) => {
              const I = Icon as React.ComponentType<IconProps>;
              return (
                <li key={label as string}>
                  <span title={`${label} (coming soon)`} className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 text-white/60">
                    <I className="h-4 w-4" strokeWidth={1.6} aria-label={`${label} (coming soon)`} />
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="container-x flex flex-col justify-between gap-2 py-6 text-xs text-white/40 md:flex-row">
          <p>© {new Date().getFullYear()} Book My Event. Serving every district of Andhra Pradesh and Telangana.</p>
          <p>Other states by verified request.</p>
        </div>
      </div>
    </footer>
  );
}
