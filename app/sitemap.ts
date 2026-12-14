import type {MetadataRoute} from "next";

import {locales} from "@/lib/i18n";
import {prisma} from "@/lib/prisma";
import {languageUrls, localizedUrl} from "@/lib/seo";

// The production catalog is available at request time, outside the Docker build.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [fragrances, collections] = await Promise.all([
    prisma.fragrance.findMany({
      where: {isPublished: true},
      select: {slug: true, updatedAt: true}
    }),
    prisma.collection.findMany({
      where: {
        isOffer: true,
        isPublished: true,
        fragrances: {none: {fragrance: {isPublished: false}}}
      },
      select: {slug: true, updatedAt: true}
    })
  ]);

  const pages: {path: string; lastModified?: Date}[] = [
    {path: ""},
    {path: "/fragrances"},
    {path: "/about-us"},
    {path: "/privacy-policy"},
    {path: "/refund-policy"},
    {path: "/terms-and-conditions"},
    ...fragrances.map(({slug, updatedAt}) => ({
      path: `/fragrances/${encodeURIComponent(slug)}`,
      lastModified: updatedAt
    })),
    ...collections.map(({slug, updatedAt}) => ({
      path: `/collections/${encodeURIComponent(slug)}`,
      lastModified: updatedAt
    }))
  ];

  return pages.flatMap(({path, lastModified}) =>
    locales.map((locale) => ({
      url: localizedUrl(locale, path),
      lastModified,
      alternates: {languages: languageUrls(path)}
    }))
  );
}
