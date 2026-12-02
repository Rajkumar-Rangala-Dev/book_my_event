"use client";

import { createContext, useCallback, useContext, useEffect, useSyncExternalStore } from "react";

export type Lang = "en" | "te";

const STRINGS = {
  en: {
    "nav.home": "Home",
    "nav.explore": "Explore Artists",
    "nav.singers": "Singers",
    "nav.musicians": "Musicians",
    "nav.cart": "Your booking",
    "nav.categories": "Categories",
    "nav.how": "How It Works",
    "nav.become": "Become an Artist",
    "nav.outside": "Outside AP & TS",
    "nav.bookings": "Bookings",
    "nav.saved": "Saved",
    "nav.account": "Account",
    "nav.studio": "Studio",
    "nav.calendar": "Calendar",
    "nav.earnings": "Earnings",
    "nav.signin": "Sign in",
    "nav.register": "Register",
    "nav.logout": "Sign out",
    "nav.find": "Find an artist",
    "hero.eyebrow": "Verified Christian singers & musicians · Andhra Pradesh & Telangana",
    "hero.title": "Find the perfect artist for your event.",
    "hero.note": "Pick a date. We only show artists who are free.",
    "hero.sub": "Discover verified singers, worship leaders, choirs and musicians who make your church wedding, gospel meeting or Christmas celebration unforgettable.",
    "search.location": "Location",
    "search.category": "Artist type",
    "search.date": "Event date",
    "search.any": "Any",
    "search.anywhere": "All of AP & Telangana",
    "search.go": "Search",
    "common.from": "From",
    "common.book": "Book this artist",
    "common.view": "View profile",
    "common.verified": "Verified",
    "common.featured": "Featured",
    "common.loading": "Loading",
    "common.continue": "Continue",
    "common.back": "Back",
    "book.step1": "Event",
    "book.step2": "Price",
    "book.step3": "Details",
    "book.step4": "Advance",
    "book.hold": "Your time is held",
    "book.pay": "Pay advance",
    "footer.tag": "Every artist verified. Every event checked. Music that arrives on time.",
  },
  te: {
    "nav.home": "హోమ్",
    "nav.explore": "కళాకారులు",
    "nav.singers": "గాయకులు",
    "nav.musicians": "సంగీతకారులు",
    "nav.cart": "మీ బుకింగ్",
    "nav.categories": "విభాగాలు",
    "nav.how": "ఇది ఎలా పనిచేస్తుంది",
    "nav.become": "కళాకారుడిగా చేరండి",
    "nav.outside": "AP & TS బయట",
    "nav.bookings": "బుకింగ్‌లు",
    "nav.saved": "సేవ్ చేసినవి",
    "nav.account": "ఖాతా",
    "nav.studio": "స్టూడియో",
    "nav.calendar": "క్యాలెండర్",
    "nav.earnings": "ఆదాయం",
    "nav.signin": "సైన్ ఇన్",
    "nav.register": "నమోదు",
    "nav.logout": "సైన్ అవుట్",
    "nav.find": "కళాకారుడిని వెతకండి",
    "hero.eyebrow": "ధృవీకరించబడిన క్రైస్తవ గాయకులు & సంగీతకారులు · ఆంధ్రప్రదేశ్ & తెలంగాణ",
    "hero.title": "మీ వేడుకకు సరైన కళాకారుడిని కనుగొనండి.",
    "hero.note": "తేదీ ఎంచుకోండి. ఆ రోజు ఖాళీగా ఉన్న కళాకారులనే చూపిస్తాము.",
    "hero.sub": "మీ చర్చి వివాహం, సువార్త సభ లేదా క్రిస్మస్ వేడుకను మరపురానిదిగా చేసే ధృవీకరించబడిన గాయకులు, ఆరాధనా నాయకులు, గాయక బృందాలు మరియు సంగీతకారులను కనుగొనండి.",
    "search.location": "ప్రాంతం",
    "search.category": "కళాకారుడి రకం",
    "search.date": "ఈవెంట్ తేదీ",
    "search.any": "ఏదైనా",
    "search.anywhere": "AP & తెలంగాణ అంతటా",
    "search.go": "వెతకండి",
    "common.from": "నుండి",
    "common.book": "ఈ కళాకారుడిని బుక్ చేయండి",
    "common.view": "ప్రొఫైల్ చూడండి",
    "common.verified": "ధృవీకరించబడింది",
    "common.featured": "ప్రత్యేకం",
    "common.loading": "లోడ్ అవుతోంది",
    "common.continue": "కొనసాగించండి",
    "common.back": "వెనుకకు",
    "book.step1": "ఈవెంట్",
    "book.step2": "ధర",
    "book.step3": "వివరాలు",
    "book.step4": "అడ్వాన్స్",
    "book.hold": "మీ సమయం ఉంచబడింది",
    "book.pay": "అడ్వాన్స్ చెల్లించండి",
    "footer.tag": "ప్రతి కళాకారుడు ధృవీకరించబడ్డారు. ప్రతి ఈవెంట్ తనిఖీ చేయబడింది. సమయానికి వచ్చే సంగీతం.",
  },
} as const;

export type StringKey = keyof (typeof STRINGS)["en"];

const KEY = "bme.lang";
const EVENT = "bme:lang";

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}
const getSnapshot = (): Lang => (window.localStorage.getItem(KEY) === "te" ? "te" : "en");
const getServerSnapshot = (): Lang => "en";

type LangState = { lang: Lang; setLang: (l: Lang) => void; t: (k: StringKey) => string };
const LangContext = createContext<LangState | null>(null);

export function LangProvider({ children }: { children: React.ReactNode }) {
  const lang = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((l: Lang) => {
    window.localStorage.setItem(KEY, l);
    window.dispatchEvent(new Event(EVENT));
  }, []);

  const t = useCallback((k: StringKey) => STRINGS[lang][k] ?? STRINGS.en[k], [lang]);

  return <LangContext.Provider value={{ lang, setLang, t }}>{children}</LangContext.Provider>;
}

export function useLang() {
  const ctx = useContext(LangContext);
  if (!ctx) throw new Error("useLang must be used inside LangProvider");
  return ctx;
}
