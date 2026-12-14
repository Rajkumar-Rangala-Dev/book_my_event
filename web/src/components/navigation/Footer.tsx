"use client";

import { Mail, Phone } from "lucide-react";
import Link from "next/link";
import { useLang } from "@/lib/i18n";
import { Logo } from "./Logo";

const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "support@prazio.in";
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
        <div className="md:col-span-6">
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
      </div>
      <div className="border-t border-white/10">
        <div className="container-x flex flex-col justify-between gap-2 py-6 text-xs text-white/40 md:flex-row">
          <p>© {new Date().getFullYear()} Prazio. Serving every district of Andhra Pradesh and Telangana.</p>
          <p>Other states by verified request.</p>
        </div>
      </div>
    </footer>
  );
}
