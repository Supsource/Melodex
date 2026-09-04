import type { Metadata } from "next";

import { Footer } from "@/components/landing";
import { ProductTour } from "@/components/landing/product-tour";

export const metadata: Metadata = {
  title: "Product — Melodex Studio",
  description:
    "How Melodex Studio works — projects, copilot, piano roll, library, and export.",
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
