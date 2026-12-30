import type {ReactNode} from "react";
import CartNotification from "@/components/storefront/cart/CartNotification";
import Footer from "@/components/storefront/layout/Footer";
import MetaPixel from "@/components/storefront/layout/MetaPixel";
import StorefrontHeader from "@/components/storefront/layout/StorefrontHeader";

type StorefrontLayoutProps = {
  children: ReactNode;
};

export default function StorefrontLayout({children}: StorefrontLayoutProps) {
  return (
    <>
      <MetaPixel />
      <StorefrontHeader />
      {children}
      <Footer />
      <CartNotification />
    </>
  );
}
