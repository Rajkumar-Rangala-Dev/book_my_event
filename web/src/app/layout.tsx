import type { Metadata, Viewport } from "next";
import { Courier_Prime, Fraunces, Inter, Kalam, Noto_Sans_Telugu, Timmana } from "next/font/google";
// Music notation glyphs (treble clef, notes, sharp) for the flowing staff. Only the music subset is loaded.
import "@fontsource/noto-music/music-400.css";
import { InkFilters } from "@/components/doodles/InkFilters";
import { Footer } from "@/components/navigation/Footer";
import { Header } from "@/components/navigation/Header";
import { MobileTabBar } from "@/components/navigation/MobileTabBar";
import { AuthProvider } from "@/lib/auth";
import { LangProvider } from "@/lib/i18n";
import "./globals.css";

// Headings: a soft, slightly wonky old-style serif that reads like letterpress.
const fraunces = Fraunces({ variable: "--font-fraunces", subsets: ["latin"], axes: ["SOFT", "WONK", "opsz"], display: "swap" });
// Body stays a plain sans so forms and prices are easy to read.
const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });
// Labels, prices and stamps: typewriter.
const courier = Courier_Prime({ variable: "--font-courier", subsets: ["latin"], weight: ["400", "700"], display: "swap" });
// Margin notes and sargam doodles: handwriting for Latin, a hand-lettered face for Telugu.
const kalam = Kalam({ variable: "--font-kalam", subsets: ["latin"], weight: ["400", "700"], display: "swap" });
const teluguHand = Timmana({ variable: "--font-telugu-hand", subsets: ["telugu"], weight: "400", display: "swap" });
const telugu = Noto_Sans_Telugu({ variable: "--font-telugu", subsets: ["telugu"], weight: ["400", "600"], display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"),
  title: { default: "Book My Event · Verified Christian singers & musicians", template: "%s · Book My Event" },
  description:
    "Discover and book verified Christian singers, worship leaders, choirs and bands for church weddings, gospel meetings and Christmas programs across Andhra Pradesh and Telangana.",
  openGraph: { type: "website", siteName: "Book My Event" },
};

export const viewport: Viewport = { themeColor: "#f3ecdf", width: "device-width", initialScale: 1 };

const fontVars = [fraunces, inter, courier, kalam, teluguHand, telugu].map((f) => f.variable).join(" ");

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${fontVars} antialiased`}>
      <body className="flex min-h-screen flex-col">
        <InkFilters />
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-[5px] focus:bg-ink focus:px-4 focus:py-2 focus:text-white">
          Skip to content
        </a>
        <LangProvider>
          <AuthProvider>
            <Header />
            <main id="main" className="flex-1 pb-20 md:pb-0">{children}</main>
            <Footer />
            <MobileTabBar />
          </AuthProvider>
        </LangProvider>
      </body>
    </html>
  );
}
