import type { Metadata } from "next";

import { Footer } from "@/components/landing";
import { ProductTour } from "@/components/landing/product-tour";

export const metadata: Metadata = {
  title: "Product — Melodex Studio",
  description:
    "See how Melodex Studio works: describe an idea, edit the session, export stems or MIDI.",
};

export default function ProductPage() {
  return (
    <>
      <main className="flex-1">
        <ProductTour />
      </main>
      <Footer />
    </>
  );
}
