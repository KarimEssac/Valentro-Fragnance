import Link from "next/link";
import {getTranslations} from "next-intl/server";

import type {Profitability} from "@/lib/admin-profitability";

type Props = {
  locale: string;
  allTime: boolean;
  summary: Profitability;
};

export default async function AdminProfitability({locale, allTime, summary}: Props) {
  const t = await getTranslations({locale, namespace: "admin.costs"});
  const money = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "EGP",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
  });
  const percent = new Intl.NumberFormat(locale, {style: "percent", maximumFractionDigits: 1});
  const count = new Intl.NumberFormat(locale);
  const {sales, cogs, sold, covered, inventoryCost, knownSizes, totalSizes} = summary;
  const profit = sales.minus(cogs);
  const hasSales = covered.gt(0);
  const coverage = sold.gt(0) ? covered.div(sold).toNumber() : 0;
  const metrics = [
    {label: t("sales"), value: money.format(sales.toNumber())},
    {label: t("cogs"), value: money.format(cogs.toNumber())},
    {label: t("profit"), value: money.format(profit.toNumber()), loss: profit.lt(0)},
    {label: t("margin"), value: sales.gt(0) ? percent.format(profit.div(sales).toNumber()) : "—", loss: profit.lt(0) && sales.gt(0)}
  ];

  return (
    <section id="profitability" className="mb-10 scroll-mt-24 border border-outline/60 bg-surface/70 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="font-serif text-3xl text-parchment">{t("heading")}</h2>
        <nav aria-label={t("period")} className="flex border border-outline/60 text-sm">
          {[false, true].map((all) => (
            <Link
              key={String(all)}
              href={`/${locale}/admin${all ? "?costPeriod=all" : ""}#profitability`}
              prefetch={false}
              aria-current={all === allTime ? "page" : undefined}
              className={`px-3 py-2 ${all === allTime ? "bg-gold text-surface-hi" : "text-on-surface/80 hover:text-gold"}`}
            >
              {all ? t("all") : t("recent")}
            </Link>
          ))}
        </nav>
      </div>
      {hasSales ? (
        <dl className="mt-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
          {metrics.map(({label, value, loss}) => (
            <div key={label} className="min-w-0 border-s-2 border-gold/60 ps-4">
              <dt className="text-sm text-on-surface/75">{label}</dt>
              <dd className={`mt-2 break-words font-serif text-2xl sm:text-3xl ${loss ? "text-red-700" : "text-parchment"}`}>
                <bdi>{value}</bdi>
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-6 text-on-surface/80">{sold.isZero() ? t("noSales") : t("noCosts")}</p>
      )}
      <div className="mt-6 grid items-center gap-6 border-t border-outline/50 pt-5 md:grid-cols-[1.5fr_1fr]">
        <div className="text-sm">
          {sold.gt(0) && (
            <>
              <div className="flex justify-between gap-3 text-parchment">
                <span>{t("coverage", {covered: count.format(covered.toNumber()), sold: count.format(sold.toNumber())})}</span>
                <span className="text-gold">{percent.format(coverage)}</span>
              </div>
              <div className="my-3 h-1 bg-surface-mid">
                <div className="h-full bg-gold" style={{width: `${coverage * 100}%`}} />
              </div>
            </>
          )}
          <p className="leading-6 text-on-surface/70">{t("note")}</p>
        </div>
        <div className="text-sm md:border-s md:border-outline/50 md:ps-6">
          {inventoryCost !== null && (
            <p className="flex flex-wrap items-baseline justify-between gap-2 text-parchment">
              {t("stock")}
              <bdi className="font-serif text-xl">{money.format(inventoryCost.toNumber())}</bdi>
            </p>
          )}
          <div className="mt-2 flex flex-wrap justify-between gap-2 text-on-surface/70">
            <span>{t("sizes", {known: count.format(knownSizes), total: count.format(totalSizes)})}</span>
            <Link href={`/${locale}/admin/inventory`} className="text-gold underline underline-offset-4 hover:text-parchment">
              {t("manage")}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
