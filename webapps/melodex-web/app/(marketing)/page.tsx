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
          description="What you get, what you can change, and how it fits with the DAW you already use."
          items={homeFaqItems}
        />
      </main>
      <Footer />
    </>
  );
}
