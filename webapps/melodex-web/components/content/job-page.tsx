import Link from "next/link";

import { StoreGhost, StorePill } from "@/components/landing";
import {
  CAREERS_APPLY_HANDLE,
  CAREERS_APPLY_HREF,
  careerApply,
  careerOffer,
  type CareerJob,
} from "@/lib/content/careers";

function JobSection({ title, paragraphs }: { title: string; paragraphs: string[] }) {
  return (
    <section className="border-t border-mdx-hairline pt-8">
      <h2 className="font-sans text-[16px] font-semibold text-mdx-ink">{title}</h2>
      <div className="mt-4 space-y-4">
        {paragraphs.map((paragraph) => (
          <p key={paragraph} className="text-[16px] leading-[1.75] text-mdx-muted">
            {paragraph}
          </p>
        ))}
      </div>
    </section>
  );
}

export function JobPage({ job }: { job: CareerJob }) {
  return (
    <main className="flex-1 bg-mdx-canvas">
      <article className="px-5 pb-20 pt-28 md:px-6 md:pb-28 md:pt-36">
        <div className="mx-auto max-w-3xl">
          <Link
            href="/careers"
            className="text-[13px] font-medium text-mdx-link hover:underline"
          >
            ← All roles
          </Link>

          <p className="mdx-kicker mt-8">{job.team}</p>
          <h1
            className="mdx-display mt-3 text-mdx-ink"
            style={{ fontSize: "clamp(2.4rem, 6vw, 4rem)" }}
          >
            {job.title}
          </h1>
          <p className="mt-4 text-[13px] font-semibold uppercase tracking-[0.12em] text-mdx-muted">
            {job.location} · {job.type} · {job.experience}
          </p>
          <p className="mt-6 text-[17px] leading-relaxed text-mdx-muted">
            {job.excerpt}
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <StorePill href={CAREERS_APPLY_HREF}>
              DM {CAREERS_APPLY_HANDLE} to apply
            </StorePill>
            <StoreGhost href="/careers">See all roles</StoreGhost>
          </div>

          <div className="mt-12 space-y-4">
            {job.about.map((paragraph) => (
              <p
                key={paragraph}
                className="text-[16px] leading-[1.75] text-mdx-ink"
              >
                {paragraph}
              </p>
            ))}
          </div>

          <div className="mt-12 space-y-10">
            <JobSection title="What you will do" paragraphs={job.responsibilities} />
            <JobSection title="Requirements" paragraphs={job.requirements} />
            <JobSection title="Good to have" paragraphs={job.niceToHave} />
            <JobSection title="What we offer" paragraphs={careerOffer} />
            <JobSection title="How to apply" paragraphs={careerApply} />
          </div>

          <div className="mt-12 border border-mdx-hairline bg-white p-6 md:p-8">
            <h2 className="mdx-display text-[28px] text-mdx-ink">
              Apply through X.
            </h2>
            <p className="mt-3 text-[15px] leading-relaxed text-mdx-muted">
              DM {CAREERS_APPLY_HANDLE} with the role title, a short note, and a
              link to your work.
            </p>
            <StorePill href={CAREERS_APPLY_HREF} className="mt-6">
              Open {CAREERS_APPLY_HANDLE}
            </StorePill>
          </div>
        </div>
      </article>
    </main>
  );
}
