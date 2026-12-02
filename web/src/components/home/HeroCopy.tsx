"use client";
import { motion, useReducedMotion } from "motion/react";
import { ArrowDoodle, ScribbleUnderline } from "@/components/doodles/Doodles";
import { useLang } from "@/lib/i18n";

/** Hero headline and supporting copy, translated. The last word gets a red pen underline. */
export function HeroCopy() {
  const { t } = useLang();
  const reduce = useReducedMotion();
  const enter = (delay: number) => (reduce ? {} : { initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.5, delay, ease: [0.22, 1, 0.36, 1] as const } });
  const words = t("hero.title").split(" ");
  const last = words.pop();
  return (
    <>
      <motion.p {...enter(0)} className="eyebrow">{t("hero.eyebrow")}</motion.p>
      <motion.h1 {...enter(0.06)} className="display mt-6 max-w-4xl text-[2.9rem] text-ink sm:text-6xl lg:text-[5.6rem]">
        {words.join(" ")}{" "}
        <span className="relative inline-block whitespace-nowrap">
          {last}
          <ScribbleUnderline className="absolute -bottom-2 left-0 h-4 w-full text-madder md:-bottom-3 md:h-5" />
        </span>
      </motion.h1>
      <motion.p {...enter(0.14)} className="mt-8 max-w-xl text-base leading-relaxed text-charcoal md:text-lg">{t("hero.sub")}</motion.p>
    </>
  );
}

/** Handwritten margin note pointing down at the date field. Hidden on small screens. */
export function HeroNote() {
  const { t } = useLang();
  return (
    <p className="hand pointer-events-none absolute -top-16 right-4 hidden max-w-[19rem] -rotate-2 text-xl leading-tight text-madder md:block lg:right-[14%]">
      {t("hero.note")}
      <ArrowDoodle flip className="absolute -bottom-12 left-0 h-11 w-11" />
    </p>
  );
}
