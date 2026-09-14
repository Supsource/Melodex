"use client";

import { useState } from "react";

import { cn } from "@/lib/utils";

export function PlanQuestions() {
  const [choice, setChoice] = useState(0);
  const options = [
    "Soft pad intro, drums enter at bar 9",
    "Kick and bass from bar 1",
    "Let Copilot choose from the prompt",
  ];

  return (
    <div className="overflow-hidden rounded-[12px] bg-[#111110] text-[#eceae6] shadow-mdx-hero ring-1 ring-black/10">
      <div className="border-b border-white/8 px-5 py-4">
        <p className="text-[15px] tracking-[-0.02em]">
          How should this track start?
        </p>
      </div>
      <ol className="space-y-2 px-5 py-4">
        {options.map((option, index) => (
          <li key={option}>
            <button
              type="button"
              onClick={() => setChoice(index)}
              className={cn(
                "flex w-full items-start gap-3 rounded-md px-3 py-2.5 text-left text-[13px] leading-snug transition-colors",
                choice === index
                  ? "bg-white/10 text-white"
                  : "text-white/60 hover:bg-white/5 hover:text-white/80"
              )}
            >
              <span className="mt-px w-4 shrink-0 text-white/35">
                {index + 1}
              </span>
              {option}
            </button>
          </li>
        ))}
      </ol>
      <div className="flex items-center justify-between border-t border-white/8 px-5 py-3">
        <span className="text-[12px] text-white/35">Add follow-up…</span>
        <div className="flex gap-2">
          <span className="rounded-full px-3 py-1 text-[12px] text-white/45">
            Skip
          </span>
          <span className="rounded-full bg-white px-3 py-1 text-[12px] text-[#111110]">
            Continue
          </span>
        </div>
      </div>
    </div>
  );
}

export function ParallelPasses() {
  const passes = [
    { title: "Lay down drums", status: "Writing MIDI · Tansen" },
    { title: "Bass in D minor", status: "Building groove · Copilot" },
    { title: "Rhodes voicings", status: "Writing tests · Tansen" },
    { title: "Hook melody", status: "Pending · you" },
  ];

  return (
    <div className="overflow-hidden rounded-[12px] bg-[#111110] text-[#eceae6] shadow-mdx-hero ring-1 ring-black/10">
      <div className="border-b border-white/8 px-5 py-3 text-[12px] text-white/45">
        Started 4 passes
      </div>
      <ul>
        {passes.map((pass, index) => (
          <li
            key={pass.title}
            className="flex items-center justify-between gap-4 border-b border-white/6 px-5 py-3 last:border-b-0"
          >
            <div>
              <p className="text-[13px]">{pass.title}</p>
              <p className="mt-0.5 text-[12px] text-white/40">{pass.status}</p>
            </div>
            <span
              className={cn(
                "size-1.5 rounded-full",
                index === 3 ? "bg-white/20" : "bg-[#f54e00]"
              )}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function LibrarySearch() {
  return (
    <div className="overflow-hidden rounded-[12px] bg-[#111110] text-[#eceae6] shadow-mdx-hero ring-1 ring-black/10">
      <div className="border-b border-white/8 px-5 py-3">
        <p className="rounded-md bg-white/6 px-3 py-2 text-[13px] text-white/55">
          dusty rhodes 86bpm
        </p>
      </div>
      <ul className="px-2 py-2">
        {[
          { name: "Dusty Rhodes", meta: "Keys · 86 BPM · D minor" },
          { name: "Tape Kit", meta: "Drums · 84–90 BPM" },
          { name: "Upright bass loop", meta: "MIDI · 8 bars" },
          { name: "Lo-fi pad", meta: "Instrument · warm" },
        ].map((item, index) => (
          <li
            key={item.name}
            className={cn(
              "flex items-center justify-between rounded-md px-3 py-2.5",
              index === 0 && "bg-white/8"
            )}
          >
            <span className="text-[13px]">{item.name}</span>
            <span className="text-[12px] text-white/35">{item.meta}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SessionCheckpoints() {
  const points = [
    { title: "Empty session", when: "Sep 8" },
    { title: "First draft from Copilot", when: "Sep 8" },
    { title: "Rewrote drums", when: "Yesterday" },
    { title: "Exported stems", when: "Now" },
  ];

  return (
    <div className="overflow-hidden rounded-[12px] bg-[#111110] px-5 py-5 text-[#eceae6] shadow-mdx-hero ring-1 ring-black/10">
      <ol className="space-y-0">
        {points.map((point, index) => (
          <li key={point.title} className="flex gap-4">
            <div className="flex flex-col items-center">
              <span
                className={cn(
                  "size-2 rounded-full",
                  index === points.length - 1 ? "bg-white" : "bg-white/30"
                )}
              />
              {index < points.length - 1 ? (
                <span className="h-10 w-px bg-white/10" />
              ) : null}
            </div>
            <div className="-mt-1 flex flex-1 items-baseline justify-between pb-6 last:pb-0">
              <p className="text-[13px]">{point.title}</p>
              <p className="text-[12px] text-white/35">{point.when}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function DebugListen() {
  const steps = [
    "Listening to the drop",
    "Muting the second guitar",
    "Swapping the kit",
    "Found it: kick fights the bass at 86 Hz.",
  ];

  return (
    <div className="overflow-hidden rounded-[12px] bg-[#111110] text-[#eceae6] shadow-mdx-hero ring-1 ring-black/10">
      <div className="border-b border-white/8 px-5 py-4">
        <p className="text-[14px]">The chorus feels crowded after the drop.</p>
      </div>
      <ul className="space-y-2 px-5 py-4">
        {steps.map((step, index) => (
          <li key={step} className="flex items-center gap-3 text-[13px]">
            <span
              className={cn(
                "size-1.5 rounded-full",
                index === steps.length - 1 ? "bg-[#f54e00]" : "bg-white/25"
              )}
            />
            <span
              className={index === steps.length - 1 ? "text-white" : "text-white/55"}
            >
              {step}
            </span>
          </li>
        ))}
      </ul>
      <div className="border-t border-white/8 px-5 py-3 font-mono text-[12px] text-white/45">
        kick.wav · high-pass 86 Hz
      </div>
    </div>
  );
}

export function WorkspaceBoard() {
  const today = [
    { title: "Midnight Run", meta: "Generating · dusty-rhodes" },
    { title: "Cue 3 — Rain", meta: "Editing · trailer" },
    { title: "Hook in D minor", meta: "2 files +18 −4 · demo" },
  ];
  const week = [
    { title: "Bedroom demo", meta: "Exported stems" },
    { title: "Tape sketch", meta: "4 tracks · lofi" },
  ];

  return (
    <div className="overflow-hidden rounded-[12px] bg-[#111110] text-[#eceae6] shadow-mdx-hero ring-1 ring-black/10">
      <div className="border-b border-white/8 px-5 py-3 text-[13px]">
        Projects
      </div>
      <div className="px-5 py-4">
        <p className="text-[11px] uppercase tracking-[0.08em] text-white/35">
          Today
        </p>
        <ul className="mt-2 space-y-2">
          {today.map((item) => (
            <li key={item.title}>
              <p className="text-[13px]">{item.title}</p>
              <p className="text-[12px] text-white/40">{item.meta}</p>
            </li>
          ))}
        </ul>
        <p className="mt-5 text-[11px] uppercase tracking-[0.08em] text-white/35">
          This week
        </p>
        <ul className="mt-2 space-y-2">
          {week.map((item) => (
            <li key={item.title}>
              <p className="text-[13px]">{item.title}</p>
              <p className="text-[12px] text-white/40">{item.meta}</p>
            </li>
          ))}
        </ul>
      </div>
      <div className="border-t border-white/8 px-5 py-3 text-[12px] text-white/35">
        Ask Melodex to generate, plan, fix…
      </div>
    </div>
  );
}

export function PromptComposer() {
  return (
    <div className="overflow-hidden rounded-[12px] bg-[#111110] text-[#eceae6] shadow-mdx-hero ring-1 ring-black/10">
      <div className="min-h-[220px] px-5 py-5">
        <p className="text-[14px] leading-relaxed text-white/80">
          midnight lo-fi beat, dusty Rhodes, 86 BPM, keep the kick dry
        </p>
        <p className="mt-6 text-[12px] text-white/35">
          Read arrangement · searched Tape Kit · wrote 8 tracks
        </p>
      </div>
      <ComposerBar />
    </div>
  );
}

export function ComposerBar() {
  return (
    <div className="flex items-center justify-between rounded-[10px] border border-white/10 bg-[#111110]/92 px-4 py-3 text-[12px] text-white/70 shadow-mdx-hero backdrop-blur-md">
      <span>Ask Melodex to plan or build anything</span>
      <span className="text-white/35">Copilot · Tansen</span>
    </div>
  );
}
