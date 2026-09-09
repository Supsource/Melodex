"use client";

import { useRef } from "react";

import { gsap, registerGsap, useGSAP } from "@/components/landing/gsap";
import { ProductFrame } from "@/components/landing/product-frame";

registerGsap();

const sessions = [
  { group: "This week", items: ["Midnight Run", "Dusty Rhodes Sketch", "Cue 3 — Rain"] },
  { group: "This month", items: ["Hook in D minor", "Trailer pulse", "Bedroom demo"] },
];

export function CopilotDemo() {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.from(".copilot-msg", {
          y: 10,
          autoAlpha: 0,
          duration: 0.45,
          stagger: 0.12,
          ease: "power2.out",
          scrollTrigger: {
            trigger: root.current,
            start: "top 72%",
          },
        });
      });

      return () => mm.revert();
    },
    { scope: root }
  );

  return (
    <div ref={root}>
      <ProductFrame title="melodex.studio/copilot" className="shadow-mdx-hero">
        <div className="grid min-h-[420px] bg-[#111110] text-[#eceae6] md:grid-cols-[200px_minmax(0,1fr)]">
          <aside className="hidden border-r border-white/8 p-4 md:block">
            {sessions.map((group) => (
              <div key={group.group} className="mb-5">
                <p className="mb-2 text-[11px] text-white/35">{group.group}</p>
                <ul className="space-y-1">
                  {group.items.map((item, index) => (
                    <li
                      key={item}
                      className={
                        index === 0 && group.group === "This week"
                          ? "rounded-sm bg-white/8 px-2 py-1.5 text-[12px]"
                          : "px-2 py-1.5 text-[12px] text-white/55"
                      }
                    >
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </aside>

          <div className="flex flex-col p-4 md:p-5">
            <p className="copilot-msg text-[13px] text-white/90">
              midnight lo-fi beat, dusty Rhodes, 86 BPM, keep the kick dry
            </p>
            <p className="copilot-msg mt-4 text-[12px] text-white/40">
              Explored 8 tracks · 3 searches
            </p>
            <p className="copilot-msg mt-3 max-w-[36rem] text-[13px] leading-relaxed text-white/70">
              On it. I&apos;ll start from a dusty kit, drop a Rhodes in D minor,
              and leave the kick unprocessed so you can mix it.
            </p>
            <p className="copilot-msg mt-4 text-[12px] text-white/40">
              Worked for 38s
            </p>
            <div className="copilot-msg mt-4 rounded-sm border border-white/8 bg-white/[0.03] p-3">
              <p className="text-[12px] font-medium text-white/80">Summary</p>
              <p className="mt-1.5 text-[12px] leading-relaxed text-white/55">
                8-track session at 86 BPM, D minor. Drums, bass, Rhodes, pad,
                and a short hook in the piano roll — all editable.
              </p>
            </div>
            <div className="copilot-msg mt-auto flex items-center justify-between border-t border-white/8 pt-3 text-[12px] text-white/35">
              <span>Add a follow up…</span>
              <span>Copilot · Tansen</span>
            </div>
          </div>
        </div>
      </ProductFrame>
    </div>
  );
}
