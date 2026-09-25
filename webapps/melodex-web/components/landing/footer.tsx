import { Instagram, LinkedIn, X } from "@aliimam/logos";
import Link from "next/link";
import type { ReactNode } from "react";

import { BrandMark } from "@/components/landing/brand-mark";

const sections = [
  {
    title: "Product",
    links: [
      { name: "Overview", href: "/product" },
      { name: "Pricing", href: "/pricing" },
      { name: "Download", href: "/download" },
      { name: "Changelog", href: "/changelogs" },
    ],
  },
  {
    title: "Compare",
    links: [
      { name: "All comparisons", href: "/compare" },
      { name: "FL Studio", href: "/compare/fl-studio" },
      { name: "Ableton Live", href: "/compare/ableton-live" },
      { name: "Logic Pro", href: "/compare/logic-pro" },
      { name: "Adobe Audition", href: "/compare/adobe-audition" },
      { name: "Pro Tools", href: "/compare/pro-tools" },
    ],
  },
  {
    title: "Company",
    links: [
      { name: "About", href: "/about" },
      { name: "Careers", href: "/careers" },
      { name: "Blog", href: "/blog" },
      { name: "Contact", href: "/contact" },
    ],
  },
  {
    title: "Legal",
    links: [
      { name: "Privacy", href: "/privacy" },
      { name: "Terms", href: "/terms" },
    ],
  },
];

const socialLinks = [
  {
    icon: <Instagram className="size-4" />,
    href: "https://www.instagram.com/melodexstudio",
    label: "Instagram",
  },
  {
    icon: <LinkedIn className="size-4" />,
    href: "https://www.linkedin.com/company/melodexstudio",
    label: "LinkedIn",
  },
  {
    icon: <X className="size-4" />,
    href: "https://x.com/MelodexStudio",
    label: "X",
  },
];

function FooterNavLink({
  href,
  children,
  className,
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  if (href.startsWith("/")) {
    return (
      <Link href={href} className={className}>
        {children}
      </Link>
    );
  }

  return (
    <a href={href} className={className}>
      {children}
    </a>
  );
}

export function Footer() {
  return (
    <footer className="border-t border-mdx-hairline bg-mdx-canvas px-5 py-12 md:px-6">
      <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-12 md:flex-row md:justify-between">
        <div className="max-w-xs">
          <BrandMark size={28} />
          <p className="mt-4 text-[13px] leading-relaxed text-mdx-muted">
            A studio that starts from words and leaves you with tracks you can
            edit.
          </p>
          <ul className="mt-5 flex items-center gap-1 text-mdx-muted">
            {socialLinks.map((social) => (
              <li key={social.label}>
                <a
                  href={social.href}
                  aria-label={social.label}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex size-8 items-center justify-center rounded-full transition-colors hover:bg-mdx-accent hover:text-white"
                >
                  {social.icon}
                </a>
              </li>
            ))}
          </ul>
        </div>

        <div className="grid flex-1 grid-cols-2 gap-10 sm:grid-cols-4 md:max-w-2xl">
          {sections.map((section) => (
            <div key={section.title}>
              <h3 className="mb-3 text-[13px] font-semibold text-mdx-ink">
                {section.title}
              </h3>
              <ul className="space-y-2 text-[13px] text-mdx-muted">
                {section.links.map((link) => (
                  <li key={link.name}>
                    <FooterNavLink
                      href={link.href}
                      className="transition-opacity hover:text-mdx-ink"
                    >
                      {link.name}
                    </FooterNavLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>

      <div className="mx-auto mt-12 flex max-w-[1120px] flex-col justify-between gap-3 border-t border-mdx-hairline pt-6 text-[12px] text-mdx-muted md:flex-row">
        <p>© {new Date().getFullYear()} Melodex Studio</p>
        <div className="flex gap-5">
          <Link href="/privacy" className="hover:text-mdx-ink">
            Privacy
          </Link>
          <Link href="/terms" className="hover:text-mdx-ink">
            Terms
          </Link>
        </div>
      </div>
    </footer>
  );
}
