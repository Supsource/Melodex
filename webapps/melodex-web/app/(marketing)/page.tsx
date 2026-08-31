import {
  Compare,
  Features,
  Footer,
  Hero,
  HomeIntro,
  Integrations,
  TextLoopSection,
} from "@/components/landing";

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
      </main>
      <Footer />
    </>
  );
}
