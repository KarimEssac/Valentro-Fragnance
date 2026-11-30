"use client";

import {useLocale, useTranslations} from "next-intl";
import Link from "next/link";
import {useEffect, useRef} from "react";

const highlights = ["texture", "monogram", "gifting"] as const;

export default function PremiumPackagingSection() {
  const locale = useLocale();
  const t = useTranslations("premiumPackaging");
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;

      observer.disconnect();
      void video.play().catch(() => {
        // Keep the poster visible if the browser blocks autoplay.
      });
    }, {threshold: 0.25});

    observer.observe(video);
    return () => observer.disconnect();
  }, []);

  return (
    <section
      aria-labelledby="premium-packaging-title"
      className="bg-surface px-gutter pb-20 text-parchment sm:pb-24 lg:pb-28"
    >
      <div className="mx-auto grid max-w-container items-start gap-y-8 border-t border-outline/60 pt-8 md:grid-cols-[minmax(0,7fr)_minmax(0,10fr)] md:gap-x-[clamp(2rem,4.5vw,3.5rem)] md:pt-12">
        <div className="relative mx-auto w-full max-w-sm md:mx-0 md:max-w-none md:self-stretch">
          <video
            ref={videoRef}
            src="/packaging.mp4"
            poster="/packaging-poster.jpg"
            aria-label={t("videoLabel")}
            width={720}
            height={1280}
            className="block h-auto w-full bg-parchment md:absolute md:inset-0 md:h-full md:object-cover"
            muted
            loop
            playsInline
            preload="none"
          />
        </div>

        <div className="md:pt-3">
          <div className="border-b border-outline/60 pb-6">
            <p className="label-caps text-gold">{t("eyebrow")}</p>
            <h2
              id="premium-packaging-title"
              className="mt-2 max-w-[11.5em] scroll-mt-28 font-serif text-[clamp(2.25rem,4.25vw,3.5rem)] leading-[1.1] tracking-[-0.025em] rtl:tracking-normal"
            >
              {t("title")}
            </h2>
            <p className="mt-5 max-w-[29rem] text-[0.9375rem] leading-6 text-on-surface/80">
              {t("description")}
            </p>
          </div>

          <ol className="space-y-6 border-b border-outline/60 py-6" role="list">
            {highlights.map((highlight) => (
              <li key={highlight} className="border-s border-outline/60 ps-5">
                <p className="label-caps text-gold">
                  <span aria-hidden="true">{t(`highlights.${highlight}.numeral`)} / </span>
                  {t(`highlights.${highlight}.label`)}
                </p>
                <h3 className="mt-1 font-serif text-lg leading-snug sm:text-xl">
                  {t(`highlights.${highlight}.title`)}
                </h3>
                <p className="mt-1.5 text-sm leading-[1.6] text-on-surface/80">
                  {t(`highlights.${highlight}.description`)}
                </p>
              </li>
            ))}
          </ol>

          <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-4 pt-7">
            <p className="max-w-[15rem] font-serif text-sm italic leading-relaxed text-on-surface/90">
              {t("giftNote")}
            </p>
            <Link
              href={`/${locale}/fragrances`}
              className="label-caps focus-gold inline-flex min-h-10 items-center justify-center bg-parchment px-6 py-2 text-center text-surface transition-colors hover:bg-umber"
            >
              {t("cta")}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
