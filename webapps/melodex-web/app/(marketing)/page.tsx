import {
  Compare,
  Features,
  Footer,
  Hero,
  HomeIntro,
  Integrations,
  TextLoopSection,
} from "@/components/landing";
import { FAQ, homeFaqItems } from "@/components/ui/faq-section";

export default function Home() {
  return (
    <>
      <main className="flex-1">
        <Hero />
        <HomeIntro />
        <Features />
        <TextLoopSection />
        <Compare />
        <Integrations />
        <FAQ
          heading="Got some"
          highlight="questions?"
          description="Answers to the most common questions about Melodex Studio — from generations and edits to exports and collaboration."
          items={homeFaqItems}
        />
      </main>
      <Footer />
    </>
  );
}
