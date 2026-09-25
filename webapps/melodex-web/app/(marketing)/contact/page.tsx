import Link from "next/link";

import { Footer } from "@/components/landing";
import { createPageMetadata } from "@/lib/seo";

export const metadata = createPageMetadata({
  title: "Contact the Melodex Team",
  description:
    "Contact the Melodex Studio team for product questions, partnerships, support, and press.",
  path: "/contact",
});

const contactLinks = [
  {
    title: "Product and support",
    description:
      "Questions about Melodex Studio, your account, downloads, billing, or getting started.",
    href: "mailto:hello@melodexstudio.com",
    label: "hello@melodexstudio.com",
  },
  {
    title: "Partnerships",
    description:
      "Labels, creators, platforms, and teams interested in building with Melodex.",
    href: "mailto:partnerships@melodexstudio.com",
    label: "partnerships@melodexstudio.com",
  },
  {
    title: "Press",
    description:
      "Media requests, launch materials, interviews, and company background.",
    href: "mailto:press@melodexstudio.com",
    label: "press@melodexstudio.com",
  },
];

export default function ContactPage() {
  return (
    <>
      <main className="flex-1 bg-mdx-canvas">
        <section className="px-5 pb-14 pt-28 md:px-6 md:pb-20 md:pt-36">
          <div className="mx-auto max-w-[1120px]">
            <p className="mdx-kicker">Contact us</p>
            <h1
              className="mdx-display mt-3 max-w-4xl text-mdx-ink"
              style={{ fontSize: "clamp(2.6rem, 6vw, 5.1rem)" }}
            >
              Talk to the team building Melodex.
            </h1>
            <p className="mt-6 max-w-2xl text-[17px] leading-relaxed text-mdx-muted">
              Have a question, partnership idea, support issue, or press
              request? Send us a note and the right person from Melodex Studio
              will get back to you.
            </p>

            <div className="mt-10 grid gap-3 md:grid-cols-3">
              {contactLinks.map((item) => (
                <article
                  key={item.title}
                  className="border border-mdx-hairline bg-white p-5"
                >
                  <h2 className="font-sans text-[16px] font-semibold text-mdx-ink">
                    {item.title}
                  </h2>
                  <p className="mt-3 min-h-[66px] text-[14px] leading-relaxed text-mdx-muted">
                    {item.description}
                  </p>
                  <Link
                    href={item.href}
                    className="mt-5 inline-flex text-[14px] font-semibold text-mdx-accent hover:text-mdx-ink"
                  >
                    {item.label}
                  </Link>
                </article>
              ))}
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
