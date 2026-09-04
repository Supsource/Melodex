import Image from "next/image";
import Link from "next/link";
import type { SVGProps } from "react";

const navLinks = [
  { label: "Product", href: "/product" },
  { label: "Download", href: "/download" },
  { label: "Pricing", href: "/pricing" },
  { label: "Changelogs", href: "/changelogs" },
  { label: "Blog", href: "/blog" },
  { label: "About", href: "/about" },
  { label: "Privacy", href: "/privacy" },
  { label: "Terms", href: "/terms" },
];

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function InstagramIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      {...props}
    >
      <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
    </svg>
  );
}

function LinkedInIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      {...props}
    >
      <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" />
      <rect width="4" height="12" x="2" y="9" />
      <circle cx="4" cy="4" r="2" />
    </svg>
  );
}

const socialLinks = [
  { label: "Instagram", href: "https://instagram.com", icon: InstagramIcon },
  { label: "LinkedIn", href: "https://linkedin.com", icon: LinkedInIcon },
];

export function Footer() {
  return (
    <footer className="border-t border-[#dee3e9] bg-white px-6 py-16 md:px-10">
      <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-10 md:flex-row md:items-start md:justify-between">
        <div>
          <Link href="/" aria-label="Melodex Studio home">
            <Image
              src="/brand/icon.png"
              alt="Melodex Studio"
              width={80}
              height={45}
              className="h-10 w-auto"
            />
          </Link>
          <p className="mt-2 max-w-xs text-[14px] leading-[1.43] text-[#5d6c7b]">
            An AI-native composition studio.
          </p>
        </div>

        <nav aria-label="Footer">
          <ul className="flex flex-wrap gap-x-8 gap-y-3">
            {navLinks.map((link) => (
              <li key={link.label}>
                <Link
                  href={link.href}
                  className="text-[12px] leading-[1.33] text-[#5d6c7b] hover:underline"
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <ul className="flex items-center gap-3">
          {socialLinks.map(({ label, href, icon: Icon }) => (
            <li key={label}>
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={label}
                className="flex size-9 items-center justify-center rounded-full text-[#5d6c7b] hover:bg-[#f1f4f7] hover:text-[#1c2b33]"
              >
                <Icon size={16} />
              </a>
            </li>
          ))}
        </ul>
      </div>

      <p className="mx-auto mt-12 max-w-[1440px] text-[12px] text-[#5d6c7b]">
        &copy; 2026 Melodex Studio. All rights reserved.
      </p>
    </footer>
  );
}
