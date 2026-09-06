import { Instagram, LinkedIn, X } from "@aliimam/logos";

import { Footer7 } from "@/components/ui/footer-7";

const sections = [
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

const socialLinks = [
  {
    icon: <Instagram className="size-5" />,
    href: "https://www.instagram.com/melodexstudio",
    label: "Instagram",
  },
  {
    icon: <LinkedIn className="size-5" />,
    href: "https://www.linkedin.com/company/melodexstudio",
    label: "LinkedIn",
  },
  {
    icon: <X className="size-5" />,
    href: "https://x.com/MelodexStudio",
    label: "X",
  },
];

const legalLinks = [
  { name: "Privacy Policy", href: "/privacy" },
  { name: "Terms and Conditions", href: "/terms" },
];

export function Footer() {
  return (
    <Footer7
      logo={{
        url: "/",
        src: "/brand/icon.png",
        alt: "Melodex Studio",
        title: "Melodex Studio",
      }}
      sections={sections}
      description="A studio that starts from words."
      socialLinks={socialLinks}
      copyright={`© ${new Date().getFullYear()} Melodex Studio. All rights reserved.`}
      legalLinks={legalLinks}
    />
  );
}
