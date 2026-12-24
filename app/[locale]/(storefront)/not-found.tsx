import Link from "next/link";
import {useLocale, useTranslations} from "next-intl";

export default function StorefrontNotFound() {
  const locale = useLocale();
  const t = useTranslations("notFound");

  return (
    <main className="grid min-h-[32rem] place-items-center border-t border-marble-vein bg-parchment-base px-5 py-20 text-center text-deep-onyx sm:min-h-[38rem] sm:px-8">
      <div className="flex w-full flex-col items-center">
        <span aria-hidden="true" className="font-serif text-5xl leading-none tracking-[0.1em] text-marble-vein sm:text-6xl">
          404
        </span>
        <p className="mt-5 text-[10px] font-semibold uppercase tracking-[0.15em] text-muted-brass">
          {t("label")}
        </p>
        <h1 className="mt-4 max-w-[27rem] text-balance font-serif text-3xl leading-[1.12] sm:text-4xl">
          {t("title")}
        </h1>
        <p className="mt-5 max-w-[26rem] text-sm leading-[1.5] text-muted-brass">
          {t("description")}
        </p>
        <div className="mt-8 flex w-full flex-wrap justify-center gap-3 text-[10px] font-semibold uppercase tracking-[0.14em]">
          <Link
            className="focus-gold inline-flex min-h-11 items-center justify-center border border-deep-onyx bg-deep-onyx px-6 py-3 text-parchment-base transition-colors hover:border-umber hover:bg-umber"
            href={`/${locale}`}
          >
            {t("returnHome")}
          </Link>
          <Link
            className="focus-gold inline-flex min-h-11 items-center justify-center border border-muted-brass/70 px-6 py-3 transition-colors hover:border-deep-onyx hover:bg-marble-vein"
            href={`/${locale}/fragrances`}
          >
            {t("exploreFragrances")}
          </Link>
        </div>
      </div>
    </main>
  );
}
