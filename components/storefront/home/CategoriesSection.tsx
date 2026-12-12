"use client";

import {useLocale} from "next-intl";
import {useCallback, useRef} from "react";

type Category = {
  title: string;
  gender: "HER" | "HIM" | "UNISEX";
  imageBase: string;
  offset?: boolean;
};

const categories: Category[] = [
  {
    title: "For Her",
    gender: "HER",
    imageBase: "/images/categories/for-her"
  },
  {
    title: "For Him",
    gender: "HIM",
    imageBase: "/images/categories/for-him",
    offset: true
  },
  {
    title: "Unisex",
    gender: "UNISEX",
    imageBase: "/images/categories/unisex"
  }
];

function ArrowIcon({direction}: {direction: "left" | "right"}) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-5 w-5"
    >
      {direction === "left" ? (
        <path d="M15 6l-6 6 6 6" />
      ) : (
        <path d="M9 6l6 6-6 6" />
      )}
    </svg>
  );
}

export default function CategoriesSection() {
  const locale = useLocale();
  const carouselRef = useRef<HTMLDivElement>(null);
  const isArabic = locale === "ar";

  const scrollCarousel = useCallback((direction: "previous" | "next") => {
    const carousel = carouselRef.current;
    if (!carousel) return;

    const card = carousel.querySelector<HTMLElement>("[data-category-card]");
    const scrollAmount = card ? card.offsetWidth + 24 : carousel.clientWidth;

    carousel.scrollBy({
      left: direction === "previous" ? -scrollAmount : scrollAmount,
      behavior: "smooth"
    });
  }, []);

  return (
    <section className="bg-surface px-gutter py-20 text-parchment sm:py-24 lg:py-32">
      <div className="mx-auto max-w-container">
        <header className="mx-auto mb-10 max-w-2xl text-center sm:mb-16">
          <h2 className="font-serif text-4xl leading-tight text-parchment sm:text-6xl">
            Categories
          </h2>
          <p className="mx-auto mt-5 max-w-xl text-base leading-7 text-on-surface/75 sm:text-lg">
            Discover signature scents by mood, wearer, and character.
          </p>
        </header>

        <div className="mb-8 flex items-center justify-center gap-3 md:hidden">
          <button
            type="button"
            aria-label="Previous category"
            onClick={() => scrollCarousel("previous")}
            className="focus-gold flex h-11 w-11 items-center justify-center border border-gold/40 text-xl text-parchment transition-colors hover:border-gold hover:bg-gold/10"
          >
            <ArrowIcon direction={isArabic ? "right" : "left"} />
          </button>
          <button
            type="button"
            aria-label="Next category"
            onClick={() => scrollCarousel("next")}
            className="focus-gold flex h-11 w-11 items-center justify-center border border-gold text-xl text-parchment transition-colors hover:bg-gold/10"
          >
            <ArrowIcon direction={isArabic ? "left" : "right"} />
          </button>
        </div>

        <div
          ref={carouselRef}
          className="no-scrollbar flex snap-x snap-mandatory gap-6 overflow-x-auto scroll-smooth pb-8 md:grid md:grid-cols-3 md:gap-6 md:overflow-visible md:pb-0 lg:gap-8"
        >
          {categories.map((category) => (
            <a
              key={category.title}
              href={`/${locale}/fragrances?gender=${category.gender}`}
              data-category-card
              className={`group block w-[82vw] shrink-0 snap-center sm:w-[420px] md:w-auto ${
                category.offset ? "md:mt-16" : ""
              }`}
            >
              <div className="relative mb-6 aspect-[3/4] overflow-hidden bg-surface-mid/40">
                {/* Serve pre-sized WebP files directly, including on a cold cache. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`${category.imageBase}-480.webp`}
                  srcSet={`${category.imageBase}-480.webp 480w, ${category.imageBase}-720.webp 720w, ${category.imageBase}-960.webp 960w`}
                  sizes="(min-width: 1488px) 459px, (min-width: 1024px) calc((100vw - 112px) / 3), (min-width: 768px) calc((100vw - 96px) / 3), (min-width: 640px) 420px, 82vw"
                  alt=""
                  width={480}
                  height={640}
                  loading="eager"
                  decoding="async"
                  className="h-full w-full object-cover object-center transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.02]"
                />
                <div className="absolute inset-0 bg-parchment/5 transition-colors duration-500 group-hover:bg-transparent" />
              </div>

              <div className="text-center">
                <h3 className="font-serif text-3xl leading-10 text-parchment transition-colors duration-300 group-hover:text-gold">
                  {category.title}
                </h3>
                <span className="label-caps mt-3 inline-block border-b border-transparent pb-1 text-on-surface/75 transition-colors duration-300 group-hover:border-gold group-hover:text-parchment">
                  Explore Collection
                </span>
              </div>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
