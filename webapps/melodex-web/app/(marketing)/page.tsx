import {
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
        <Integrations />
      </main>
      <Footer />
    </>
  );
}
