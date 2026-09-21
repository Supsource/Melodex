import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { StorePill } from "@/components/landing";
import {
  CAREERS_APPLY_HANDLE,
  CAREERS_APPLY_HREF,
  careerApply,
  careerJobs,
  careerOffer,
} from "@/lib/content/careers";

function JobMeta({
  location,
  type,
  experience,
}: {
  location: string;
  type: string;
  experience: string;
}) {
  return (
    <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-mdx-muted">
      {location} · {type} · {experience}
    </p>
  );
}

export function CareersPage() {
  return (
    <main className="flex-1 bg-mdx-canvas">
      <section className="px-5 pb-14 pt-28 md:px-6 md:pb-20 md:pt-36">
        <div className="mx-auto max-w-[1120px]">
          <p className="mdx-kicker">Careers</p>
          <h1
            className="mdx-display mt-3 max-w-4xl text-mdx-ink"
            style={{ fontSize: "clamp(2.6rem, 6vw, 5.1rem)" }}
          >
            Help us build a studio people can keep working in.
          </h1>
          <p className="mt-6 max-w-2xl text-[17px] leading-relaxed text-mdx-muted">
            Melodex Studio is an AI-native desktop DAW. We generate editable
            music projects, then leave the arrangement, MIDI, instruments, and
            mix in the producer&apos;s hands. These roles are completely remote.
            Apply by DM on X.
          </p>
          <div className="mt-8">
            <StorePill href={CAREERS_APPLY_HREF}>
              DM {CAREERS_APPLY_HANDLE}
            </StorePill>
          </div>
        </div>
      </section>

      <section className="px-5 pb-16 md:px-6 md:pb-24">
        <div className="mx-auto max-w-[1120px]">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="mdx-kicker">Open roles</p>
              <h2
                className="mdx-display mt-3 text-mdx-ink"
                style={{ fontSize: "clamp(1.8rem, 4vw, 2.6rem)" }}
              >
                Two seats. Both remote.
              </h2>
            </div>
            <p className="hidden text-[13px] text-mdx-muted sm:block">
              {careerJobs.length} open positions
            </p>
          </div>

          <div className="mt-8 grid gap-3 md:grid-cols-2">
            {careerJobs.map((job) => (
              <article
                key={job.slug}
                className="flex flex-col border border-mdx-hairline bg-white p-6 md:p-8"
              >
                <JobMeta
                  location={job.location}
                  type={job.type}
                  experience={job.experience}
                />
                <h3 className="mdx-display mt-3 text-[28px] text-mdx-ink">
                  {job.title}
                </h3>
                <p className="mt-2 text-[13px] font-medium text-mdx-ink">
                  {job.team}
                </p>
                <p className="mt-4 flex-1 text-[14px] leading-relaxed text-mdx-muted">
                  {job.excerpt}
                </p>
                <Link
                  href={`/careers/${job.slug}`}
                  className="mt-6 inline-flex items-center gap-2 text-[14px] font-semibold text-mdx-link hover:underline"
                >
                  View role
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="border-y border-mdx-hairline bg-mdx-surface px-5 py-16 md:px-6 md:py-24">
        <div className="mx-auto grid max-w-[1120px] gap-3 md:grid-cols-2">
          <article className="bg-white p-6 ring-1 ring-mdx-hairline md:p-8">
            <p className="mdx-kicker">What we offer</p>
            <h2 className="mdx-display mt-3 text-[28px] text-mdx-ink">
              Competitive pay and a home that can actually host the work.
            </h2>
            <div className="mt-6 space-y-4">
              {careerOffer.map((paragraph) => (
                <p
                  key={paragraph}
                  className="text-[15px] leading-[1.75] text-mdx-muted"
                >
                  {paragraph}
                </p>
              ))}
            </div>
          </article>

          <article className="bg-white p-6 ring-1 ring-mdx-hairline md:p-8">
            <p className="mdx-kicker">How to apply</p>
            <h2 className="mdx-display mt-3 text-[28px] text-mdx-ink">
              Send us a DM on X.
            </h2>
            <div className="mt-4 space-y-4">
              {careerApply.map((paragraph) => (
                <p
                  key={paragraph}
                  className="text-[15px] leading-[1.75] text-mdx-muted"
                >
                  {paragraph}
                </p>
              ))}
            </div>
            <StorePill href={CAREERS_APPLY_HREF} className="mt-8">
              Apply via {CAREERS_APPLY_HANDLE}
            </StorePill>
          </article>
        </div>
      </section>
    </main>
  );
}
