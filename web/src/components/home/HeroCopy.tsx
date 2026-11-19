"use client";

import { motion, useReducedMotion } from "motion/react";
import { useLang } from "@/lib/i18n";

/** Hero headline and supporting copy, translated, with a soft entrance. */
export function HeroCopy() {
  const { t } = useLang();
  const reduce = useReducedMotion();
  const enter = (delay: number) => (reduce ? {} : { initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.8, delay, ease: [0.22, 1, 0.36, 1] as const } });
  return (
    <>
      <motion.p {...enter(0)} className="text-[11px] font-semibold uppercase tracking-[0.24em] text-white/70">{t("hero.eyebrow")}</motion.p>
      <motion.h1 {...enter(0.08)} className="display mt-6 max-w-4xl text-[2.9rem] text-white sm:text-6xl lg:text-[5.4rem]">{t("hero.title")}</motion.h1>
      <motion.p {...enter(0.18)} className="mt-6 max-w-xl text-base leading-relaxed text-white/75 md:text-lg">{t("hero.sub")}</motion.p>
    </>
  );
}
