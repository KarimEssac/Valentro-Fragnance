import Image from "next/image";
import Link from "next/link";
import {getLocale, getTranslations} from "next-intl/server";

const features = [
  {
    key: "concentration",
    icon: (
      <>
        <path d="M24 3C21 11 12 19 12 27a12 12 0 1 0 24 0C36 19 27 11 24 3Z" />
        <path d="M16.5 27a7.5 7.5 0 0 0 7.5 7.5M10 37c-3 1-5 2-5 3.5C5 43 14 45 24 45s19-2 19-4.5c0-1.5-2-2.5-5-3.5" />
        <path d="M37 6q0 5 4.5 5Q37 11 37 16q0-5-4.5-5Q37 11 37 6Z" />
      </>
    )
  },
  {
    key: "ingredients",
    icon: (
      <>
        <path d="M8 44c5-12 13-16 19-27M17 31C4 29 10 17 5 11c12 2 18 10 12 20ZM17 31l-5-11" />
        <path d="M25 20C22 9 33 6 41 4c-4 8-1 18-16 16ZM25 20l9-10M14 35c10-12 20-2 29-8-4 11-16 18-29 8Zm0 0c7-1 12 1 20-2" />
      </>
    )
  },
  {
    key: "longevity",
    icon: (
      <>
        <path d="M10 4h28M10 44h28M13 4c0 13 3 15 9 20-6 5-9 7-9 20M35 4c0 13-3 15-9 20 6 5 9 7 9 20M14 8h20M14 40h20" />
        <path d="M17 15c5 2 9-2 14 0m-13 25 6-6 6 6M24 26v1m0 3v1" />
      </>
    )
  },
  {
    key: "projection",
    icon: (
      <>
        <path d="M4 26c10-14 25 12 37-7M5 33c9-11 21 9 36-2M9 40c6-6 13 1 22-1M11 16c5-2 11 4 17 3" />
        <path d="M30 3c.5 6 2 8 7 9-5 1-6.5 3-7 9-.5-6-2-8-7-9 5-1 6.5-3 7-9ZM15 5v6m-3-3h6" />
      </>
    )
  }
] as const;

function ValentroSeal() {
  return (
    <div
      aria-hidden="true"
      className="relative col-span-2 mx-auto aspect-square w-[min(60vw,clamp(12rem,26svh,19rem))] self-center lg:col-span-1 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:w-full"
    >
      <svg viewBox="0 0 400 400" fill="none" className="absolute inset-0 size-full text-[#b1874c]">
        <circle cx="200" cy="200" r="164" stroke="currentColor" strokeWidth=".7" />
        <circle cx="200" cy="200" r="157" stroke="currentColor" strokeWidth=".5" />
        <path
          fill="currentColor"
          d="M200 25q1 10 8 11-7 1-8 11-1-10-8-11 7-1 8-11ZM200 353q1 10 8 11-7 1-8 11-1-10-8-11 7-1 8-11ZM36 192l4 8-4 8-4-8ZM364 192l4 8-4 8-4-8Z"
        />
      </svg>
      <Image
        src="/valentro-logo.png"
        alt=""
        width={1774}
        height={887}
        sizes="(min-width: 1280px) 316px, (min-width: 1024px) 27vw, (min-width: 480px) 231px, 49vw"
        className="absolute left-[12%] top-[29%] w-[76%]"
      />
      <Image
        src="/images/ingredients/patchouli.png"
        alt=""
        width={140}
        height={140}
        className="absolute -top-[3%] left-[7%] w-[33%] rotate-[26deg]"
      />
      <Image
        src="/images/ingredients/bergamot.png"
        alt=""
        width={192}
        height={192}
        className="absolute -left-[3%] top-[9%] w-[30%] -rotate-12"
      />
      <Image
        src="/images/ingredients/floral-bouquet.png"
        alt=""
        width={360}
        height={360}
        sizes="(min-width: 1024px) 16vw, 32vw"
        className="absolute -bottom-[3%] -right-[4%] w-[41%] rotate-[14deg]"
      />
    </div>
  );
}

export default async function WhyChooseSection() {
  const locale = await getLocale();
  const t = await getTranslations({locale, namespace: "whyChoose"});

  return (
    <section
      id="why-valentro"
      aria-labelledby="why-valentro-title"
      className="scroll-mt-16 bg-surface px-gutter py-12 text-center text-parchment sm:py-[clamp(3.5rem,5vw,5rem)] lg:scroll-mt-12"
    >
      <header>
        <p className="label-caps flex items-center justify-center gap-3 tracking-[0.16em] text-gold sm:gap-4 sm:tracking-[0.2em] rtl:text-sm rtl:tracking-normal">
          <span aria-hidden="true" className="h-px w-8 bg-outline after:ms-auto after:block after:size-1.5 after:-translate-y-1/2 after:rotate-45 after:bg-[#ad8044] sm:w-12" />
          {t("eyebrow")}
          <span aria-hidden="true" className="h-px w-8 bg-outline after:block after:size-1.5 after:-translate-y-1/2 after:rotate-45 after:bg-[#ad8044] sm:w-12" />
        </p>
        <h2
          id="why-valentro-title"
          className="mt-3 text-balance font-serif text-[min(8.4vw,2.5rem)] leading-[1.1] tracking-[-0.035em] sm:mt-4 sm:text-[clamp(2.5rem,5vw,4rem)] rtl:leading-snug rtl:tracking-normal"
        >
          {t.rich("title", {
            brand: (name) => <span className="text-[#8a5b23] ltr:italic">{name}</span>
          })}
        </h2>
      </header>

      <div className="mx-auto mt-5 grid max-w-6xl grid-cols-2 gap-x-4 gap-y-6 sm:mt-8 sm:gap-x-12 sm:gap-y-10 lg:grid-cols-[1fr_36%_1fr] lg:grid-rows-2 lg:gap-x-[4%]">
        <ValentroSeal />
        {features.map(({key, icon}) => (
          <div key={key} className="mx-auto max-w-[18rem] lg:self-center">
            <svg
              aria-hidden="true"
              viewBox="0 0 48 48"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="mx-auto mb-2 size-9 text-[#92632a] sm:mb-4 sm:size-11"
            >
              {icon}
            </svg>
            <h3 className="text-balance font-serif text-[clamp(1rem,4.6vw,1.25rem)] leading-snug tracking-[-0.015em] sm:text-2xl sm:tracking-normal rtl:tracking-normal">
              {t(`features.${key}.title`)}
            </h3>
            <p className="mt-1.5 text-balance text-sm leading-[1.5] text-on-surface sm:mt-2 sm:text-base rtl:leading-relaxed">
              {t(`features.${key}.description`)}
            </p>
          </div>
        ))}
      </div>

      <Link
        href={`/${locale}/about-us`}
        className="label-caps focus-gold group mt-6 inline-flex min-h-11 items-center gap-2 border-b border-gold tracking-[0.16em] text-gold sm:mt-8 sm:gap-4 rtl:text-sm rtl:tracking-normal"
      >
        {t("story")}
        <svg
          aria-hidden="true"
          viewBox="0 0 24 12"
          fill="none"
          stroke="currentColor"
          className="w-5 motion-safe:transition-transform sm:w-6 ltr:motion-safe:group-hover:translate-x-1 rtl:rotate-180 rtl:motion-safe:group-hover:-translate-x-1"
        >
          <path d="M0 6h23m-5-5 5 5-5 5" />
        </svg>
      </Link>
    </section>
  );
}
