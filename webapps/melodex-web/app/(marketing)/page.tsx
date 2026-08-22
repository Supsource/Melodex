import { Features, Footer, Hero, HomeIntro } from "@/components/landing";

export default function Home() {
  return (
    <>
      <main className="flex-1">
        <Hero />
        <HomeIntro />
        <Features />
      </main>
      <Footer />
    </>
  );
}
