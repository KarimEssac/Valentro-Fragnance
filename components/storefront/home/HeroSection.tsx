import {getLocale, getTranslations} from "next-intl/server";
import Image from "next/image";
import Link from "next/link";

const DESKTOP_HERO_IMAGE = "/magnito-christmas-snowflakes.webp";
const MOBILE_HERO_IMAGES = "/magnito-christmas-portrait-576.webp 576w, /magnito-christmas-portrait.webp 941w";
const PRODUCT_SLUG = "magnito";

export default async function HeroSection() {
  const locale = await getLocale();
  const t = await getTranslations({locale, namespace: "hero"});
  const isRtl = locale === "ar";

  const collectionName = t("product.collection");
  const productName = t("product.name");
  const productTagline = t("product.tagline");

  return (
    <section
      data-hero-section
      className="relative h-[100svh] w-full overflow-hidden bg-bg max-md:landscape:bg-[#20140e]"
    >
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute inset-0 max-md:landscape:right-auto max-md:landscape:w-[min(65%,110svh)]">
          <picture className="absolute inset-0 block">
            <source
              media="not all and (min-width: 768px)"
              srcSet={MOBILE_HERO_IMAGES}
              sizes="(orientation: landscape) min(65vw, 110svh), max(100vw, 56.3svh)"
            />
            <Image
              src={DESKTOP_HERO_IMAGE}
              alt={t("product.alt")}
              fill
              loading="eager"
              fetchPriority="high"
              unoptimized
              className="object-cover object-[42%_61%] max-md:landscape:object-[center_37%] md:object-bottom
                md:max-[853px]:origin-[28%_58%] md:max-[853px]:scale-[1.08] md:max-[853px]:object-[22%_48%]
                md:max-[853px]:[@media(min-height:380px)]:scale-[1.22]"
            />
          </picture>
          <div className="absolute inset-0 hidden bg-gradient-to-l from-[#20140e] to-transparent to-[38%] max-md:landscape:block" />
        </div>
        <div className="absolute inset-0 bg-gradient-to-t from-[#20140e]/40 to-transparent to-[26%] max-md:landscape:hidden md:hidden" />
        <div className="absolute inset-0 hidden bg-gradient-to-r from-transparent via-bg/10 to-bg/75 md:block" />
        <div className="absolute inset-0 hidden bg-gradient-to-t from-bg/70 via-transparent to-bg/30 md:block" />
      </div>

      <div
        dir="ltr"
        className="absolute inset-0 z-10 mx-auto flex max-w-[1600px] items-end justify-center px-gutter pb-[max(env(safe-area-inset-bottom),clamp(1.25rem,calc(25svh_-_18vw),8rem))] max-md:landscape:items-center max-md:landscape:justify-end max-md:landscape:pb-0 max-md:landscape:pt-24 md:justify-end md:pb-[18vh] md:pr-2 lg:pr-3 xl:pr-4"
      >
        <div
          dir={isRtl ? "rtl" : "ltr"}
          className="relative w-full text-center max-md:landscape:w-[45%] md:w-[45%] md:text-left rtl:md:text-right lg:w-[36%] xl:w-[30%]"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-x-12 -inset-y-20 mx-auto max-w-[30rem] bg-[radial-gradient(ellipse_closest-side_at_center,rgba(247,238,223,0.96)_15%,rgba(247,238,223,0.85)_45%,rgba(247,238,223,0.35)_75%,transparent)] md:-inset-x-16 md:-inset-y-12 md:max-w-none md:bg-[radial-gradient(circle,rgba(247,238,223,0.95)_0%,rgba(247,238,223,0.55)_60%,transparent_100%)] md:blur-3xl"
          />

          <div className="relative flex w-full flex-col items-center md:items-start">
            <p className="label-caps mb-1.5 w-full text-gold md:mb-4">
              {collectionName}
            </p>
            <h1 className="max-w-full font-serif text-[clamp(2.375rem,9vw,3.25rem)] leading-none text-parchment max-md:landscape:text-[clamp(1.75rem,7vw,3rem)] md:whitespace-nowrap md:text-5xl md:leading-tight lg:text-6xl xl:text-7xl">
              {productName}
            </h1>
            <p className="mt-4 hidden max-w-md font-sans text-lg font-light leading-7 text-on-surface md:block">
              {productTagline}
            </p>

            <div className="mt-4 flex w-full justify-center md:mt-8 md:justify-start">
              <Link
                href={`/${locale}/fragrances/${PRODUCT_SLUG}`}
                className="focus-gold inline-flex min-h-12 items-center justify-center border border-parchment bg-parchment px-10 py-4 text-sm font-semibold uppercase tracking-[0.14em] text-surface-hi transition-all duration-300 hover:border-gold hover:bg-gold hover:text-surface-hi hover:shadow-gold"
              >
                {t("shopNow")}
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Scroll indicator */}
      <div
        aria-hidden="true"
        className="absolute bottom-8 left-1/2 z-20 hidden h-[60px] w-px -translate-x-1/2 bg-gold/80 animate-scroll-pulse md:block"
      />
    </section>
  );
}
