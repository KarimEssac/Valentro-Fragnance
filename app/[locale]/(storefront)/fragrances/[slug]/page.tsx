import {notFound} from "next/navigation";
import {cache} from "react";

import JsonLd from "@/components/storefront/JsonLd";
import ProductDetailClient from "@/components/storefront/product/ProductDetailClient";
import {localizedUrl, pageMetadata, siteName, siteOrigin} from "@/lib/seo";
import {getStorefrontFragranceDetail} from "@/lib/storefront-data";

type ProductDetailPageProps = {
  params: Promise<{locale: string; slug: string}>;
};

const getProduct = cache(async (locale: string, slug: string) => {
  const product = await getStorefrontFragranceDetail(slug);
  if (!product) notFound();

  const ar = locale === "ar";
  const name = ar ? product.nameAr : product.nameEn;
  const tagline = ar ? product.taglineAr : product.taglineEn;
  const description = ar ? product.descriptionAr : product.descriptionEn;
  const path = `/fragrances/${encodeURIComponent(product.slug)}`;
  return {product, name, tagline, description, path};
});

export async function generateMetadata({params}: ProductDetailPageProps) {
  const {locale, slug} = await params;
  const {product, name, tagline, description, path} = await getProduct(locale, slug);
  const title = locale === "ar" ? `عطر ${name} | فالنترو للعطور` : `${name} Perfume | ${siteName}`;

  return pageMetadata(locale, path, title, tagline || description, product.images[0]?.url);
}

export default async function ProductDetailPage({params}: ProductDetailPageProps) {
  const {locale, slug} = await params;
  const {product, name, tagline, description, path} = await getProduct(locale, slug);
  const url = localizedUrl(locale, path);

  return (
    <>
      <JsonLd data={{
        "@context": "https://schema.org",
        "@type": "Product",
        name,
        url,
        description: description || tagline,
        brand: {"@type": "Brand", name: "Valentro"},
        image: product.images.map(({url}) => new URL(url, siteOrigin).href),
        offers: product.variants.map(({sizeML, sku, price, stock}) => ({
          "@type": "Offer",
          name: `${name} ${sizeML} ml`,
          sku,
          url,
          price,
          priceCurrency: "EGP",
          availability: stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock"
        }))
      }} />
      <ProductDetailClient key={slug} slug={slug} initialProduct={product} />
    </>
  );
}
