export function HomeIntro() {
  return (
    <section className="bg-white px-6 py-20 md:px-10 md:py-28">
      <div className="mx-auto max-w-[720px] text-center">
        <h2
          className="font-medium tracking-tight text-[#1c2b33]"
          style={{ fontSize: "clamp(2rem, 4.5vw, 3rem)", lineHeight: 1.2 }}
        >
          Less clicking. More music.
        </h2>
        <p className="mx-auto mt-4 max-w-xl text-[18px] leading-[1.44] text-[#5d6c7b]">
          Generate a first arrangement, or build by hand. Copilot writes into
          the same session you mix and export.
        </p>
      </div>
    </section>
  );
}
