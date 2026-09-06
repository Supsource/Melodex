import TextLoop from "@/components/ui/text-loop";

export function TextLoopSection() {
  return (
    <section className="bg-black px-6 py-20 md:px-10 md:py-24">
      <div className="mx-auto flex w-full max-w-[1440px] items-center justify-center overflow-hidden">
        <TextLoop
          staticText="Make"
          rotatingTexts={["hooks", "beats", "choruses that stick", "your next demo"]}
          className="max-w-full font-medium"
          staticTextClassName="text-white"
          rotatingTextClassName="bg-gradient-to-r from-[#b28735] to-[#b28735] bg-clip-text text-transparent"
          backgroundClassName="from-transparent via-[#b28735]/20 to-[#b28735]/35"
          cursorClassName="bg-[#b28735]"
        />
      </div>
    </section>
  );
}
