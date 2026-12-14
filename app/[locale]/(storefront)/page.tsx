import {getTranslations} from "next-intl/server";

import JsonLd from "@/components/storefront/JsonLd";
import {valentroSocialLinks} from "@/components/storefront/layout/BrandSocial";
import {pageMetadata, siteName, siteOrigin} from "@/lib/seo";
import CategoriesSection from "@/components/storefront/home/CategoriesSection";
import HeroSection from "@/components/storefront/home/HeroSection";
import NewsTicker from "@/components/storefront/home/NewsTicker";
import PremiumPackagingSection from "@/components/storefront/home/PremiumPackagingSection";
import ScentFinder from "@/components/storefront/home/ScentFinder";
import SignatureCollectionSection from "@/components/storefront/home/SignatureCollectionSection";
import TestimonialsSection from "@/components/storefront/home/TestimonialsSection";
import WhyChooseSection from "@/components/storefront/home/WhyChooseSection";
import {
  getActiveAnnouncement,
  getStorefrontFragrances,
  getStorefrontTestimonials
} from "@/lib/storefront-data";

type HomeProps = {params: Promise<{locale: string}>};

export async function generateMetadata({params}: HomeProps) {
  const {locale} = await params;
  const t = await getTranslations({locale, namespace: "meta"});
  return pageMetadata(locale, "", t("title"), t("description"));
}

const organizationId = `${siteOrigin}/#organization`;
const homeSchema = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "OnlineStore",
      "@id": organizationId,
      name: siteName,
      alternateName: ["Valentro", "فالنترو للعطور"],
      url: siteOrigin,
      logo: `${siteOrigin}/valentro-logo.png`,
      sameAs: valentroSocialLinks.map(({href, icon}) => icon === "facebook" ? href : href.split("?")[0])
    },
    {
      "@type": "WebSite",
      "@id": `${siteOrigin}/#website`,
      url: siteOrigin,
      name: siteName,
      alternateName: ["Valentro", "فالنترو للعطور"],
      inLanguage: ["en", "ar"],
      publisher: {"@id": organizationId}
    }
  ]
};

export default async function HomePage() {
  const [announcement, fragrances, testimonials] = await Promise.all([
    getActiveAnnouncement(),
    getStorefrontFragrances({collection: "signature-line", limit: 100}),
    getStorefrontTestimonials(8)
  ]);

  return (
    <main className="min-h-screen bg-bg">
      <JsonLd data={homeSchema} />
      <HeroSection />
      <NewsTicker initialSale={announcement} />
      <SignatureCollectionSection initialFragrances={fragrances} />
      <CategoriesSection />
      <TestimonialsSection initialTestimonials={testimonials} />
      <WhyChooseSection />
      <PremiumPackagingSection />
      <ScentFinder />
    </main>
  );
}
