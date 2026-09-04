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
          heading="Questions about"
          highlight="Melodex?"
          description="Generations, edits, exports, and how this sits next to the DAW you already use."
          items={homeFaqItems}
        />
      </main>
      <Footer />
    </>
  );
}
