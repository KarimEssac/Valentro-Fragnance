import type {Metadata} from "next";

export const siteOrigin = "https://valentro-fragrance.com";
export const siteName = "Valentro Fragrance";

export function localizedUrl(locale: string, path: string) {
  return `${siteOrigin}/${locale}${path}`;
}

export function languageUrls(path: string) {
  return {
    en: localizedUrl("en", path),
    ar: localizedUrl("ar", path),
    "x-default": `${siteOrigin}/en${path}`
  };
}

export function pageMetadata(
  locale: string,
  path: string,
  title: string,
  description: string,
  image = "/magnito-hero.png"
): Metadata {
  const url = localizedUrl(locale, path);
  return {
    title,
    description,
    alternates: {canonical: url, languages: languageUrls(path)},
    openGraph: {
      type: "website",
      url,
      siteName,
      title,
      description,
      locale: locale === "ar" ? "ar_EG" : "en_EG",
      images: [new URL(image, siteOrigin).href]
    }
  };
}
