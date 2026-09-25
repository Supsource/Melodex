import Link from "next/link";
import type { ReactElement, ReactNode } from "react";

interface FooterLogo {
  url: string;
  src: string;
  alt: string;
  title: string;
}

interface FooterLink {
  name: string;
  href: string;
}

interface FooterSection {
  title: string;
  links: FooterLink[];
}

interface FooterSocialLink {
  icon: ReactElement;
  href: string;
  label: string;
}

interface Footer7Props {
  logo?: FooterLogo;
  sections?: FooterSection[];
  description?: string;
  socialLinks?: FooterSocialLink[];
  copyright?: string;
  legalLinks?: FooterLink[];
}

const defaultSections: FooterSection[] = [
  {
    title: "Product",
    links: [
      { name: "Overview", href: "/product" },
      { name: "Pricing", href: "/pricing" },
      { name: "Download", href: "/download" },
      { name: "Changelogs", href: "/changelogs" },
    ],
  },
  {
    title: "Company",
    links: [
      { name: "About", href: "/about" },
      { name: "Careers", href: "/careers" },
      { name: "Blog", href: "/blog" },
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

const defaultLegalLinks: FooterLink[] = [
  { name: "Privacy Policy", href: "/privacy" },
  { name: "Terms and Conditions", href: "/terms" },
];

function isInternalHref(href: string) {
  return href.startsWith("/");
}

function FooterNavLink({
  href,
  children,
  className,
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  if (isInternalHref(href)) {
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

export const Footer7 = ({
  logo = {
    url: "/",
    src: "/brand/icon.png",
    alt: "Melodex Studio",
    title: "Melodex Studio",
  },
  sections = defaultSections,
  description = "An AI-native composition studio.",
  socialLinks = [],
  copyright = `© ${new Date().getFullYear()} Melodex Studio. All rights reserved.`,
  legalLinks = defaultLegalLinks,
}: Footer7Props) => {
  return (
    <footer className="border-t border-[#dee3e9] bg-white px-6 py-16 md:px-10">
      <div className="mx-auto w-full max-w-[1440px]">
        <div className="flex w-full flex-col justify-between gap-10 lg:flex-row lg:items-start">
          <div className="flex w-full max-w-sm flex-col gap-6">
            <FooterNavLink
              href={logo.url}
              className="flex items-center gap-2"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={logo.src}
                alt={logo.alt}
                title={logo.title}
                width={32}
                height={32}
                className="size-8 rounded-[22%] object-contain"
              />
              <span className="text-xl font-semibold text-[#1c2b33]">
                {logo.title}
              </span>
            </FooterNavLink>
            <p className="max-w-[70%] text-sm leading-relaxed text-[#5d6c7b]">
              {description}
            </p>
            {socialLinks.length > 0 ? (
              <ul className="flex items-center gap-2 text-[#5d6c7b]">
                {socialLinks.map((social) => (
                  <li key={social.label}>
                    <a
                      href={social.href}
                      aria-label={social.label}
                      target={isInternalHref(social.href) ? undefined : "_blank"}
                      rel={
                        isInternalHref(social.href)
                          ? undefined
                          : "noopener noreferrer"
                      }
                      className="flex size-9 items-center justify-center rounded-full transition-colors hover:bg-[#f1f4f7] hover:text-[#1c2b33]"
                    >
                      {social.icon}
                    </a>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <div className="grid w-full gap-10 sm:grid-cols-2 md:grid-cols-3 lg:gap-20">
            {sections.map((section) => (
              <div key={section.title}>
                <h3 className="mb-4 text-sm font-bold text-[#1c2b33]">
                  {section.title}
                </h3>
                <ul className="space-y-3 text-sm text-[#5d6c7b]">
                  {section.links.map((link) => (
                    <li
                      key={link.name}
                      className="font-medium transition-colors hover:text-[#1c2b33]"
                    >
                      <FooterNavLink href={link.href}>
                        {link.name}
                      </FooterNavLink>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
        <div className="mt-12 flex flex-col justify-between gap-4 border-t border-[#dee3e9] py-8 text-xs font-medium text-[#5d6c7b] md:flex-row md:items-center">
          <p className="order-2 md:order-1">{copyright}</p>
          <ul className="order-1 flex flex-col gap-2 md:order-2 md:flex-row md:gap-6">
            {legalLinks.map((link) => (
              <li
                key={link.name}
                className="transition-colors hover:text-[#1c2b33]"
              >
                <FooterNavLink href={link.href}>{link.name}</FooterNavLink>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </footer>
  );
};

export type {
  Footer7Props,
  FooterLink,
  FooterLogo,
  FooterSection,
  FooterSocialLink,
};
