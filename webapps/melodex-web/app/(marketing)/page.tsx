import { Features, Footer, Hero, HomeIntro, Integrations } from "@/components/landing";

export default function Home() {
  return (
    <>
      <main className="flex-1">
        <Hero />
        <HomeIntro />
        <Features />
        <Integrations />
      </main>
      <Footer />
    </>
  );
}
