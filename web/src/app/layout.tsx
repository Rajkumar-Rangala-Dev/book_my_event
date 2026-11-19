import type { Metadata, Viewport } from "next";
import { Inter, Noto_Sans_Telugu, Plus_Jakarta_Sans } from "next/font/google";
// Music notation glyphs (treble clef, notes, sharp) for the flowing staff. Only the music subset is loaded.
import "@fontsource/noto-music/music-400.css";
import { Footer } from "@/components/navigation/Footer";
import { Header } from "@/components/navigation/Header";
import { MobileTabBar } from "@/components/navigation/MobileTabBar";
import { AuthProvider } from "@/lib/auth";
import { LangProvider } from "@/lib/i18n";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({ variable: "--font-jakarta", subsets: ["latin"], weight: ["600", "700", "800"], display: "swap" });
const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });
const telugu = Noto_Sans_Telugu({ variable: "--font-telugu", subsets: ["telugu"], weight: ["400", "600"], display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"),
  title: { default: "Book My Event · Verified Christian singers & musicians", template: "%s · Book My Event" },
  description:
    "Discover and book verified Christian singers, worship leaders, choirs and bands for church weddings, gospel meetings and Christmas programs across Andhra Pradesh and Telangana.",
  openGraph: { type: "website", siteName: "Book My Event" },
};

export const viewport: Viewport = { themeColor: "#ffffff", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${jakarta.variable} ${inter.variable} ${telugu.variable} antialiased`}>
      <body className="flex min-h-screen flex-col">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-white">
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
