import Link from "next/link";
import type { SVGProps } from "react";

const navLinks = [
  { label: "Privacy Policy", href: "/privacy" },
  { label: "Terms of Service", href: "/terms" },
  { label: "Contact Us", href: "/contact" },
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
    <footer className="border-t border-mdx-border px-[var(--mdx-content-padding)] py-[var(--mdx-space-xl)]">
      <div className="mx-auto flex w-full max-w-[var(--mdx-max-width)] flex-col items-center gap-[var(--mdx-space-lg)] md:flex-row md:justify-between">
        <nav aria-label="Footer">
          <ul className="flex flex-wrap items-center justify-center gap-x-[var(--mdx-space-lg)] gap-y-[var(--mdx-space-sm)]">
            {navLinks.map((link) => (
              <li key={link.label}>
                <Link
                  href={link.href}
                  className="text-sm text-mdx-fg-muted transition-colors duration-[var(--mdx-duration-fast)] hover:text-mdx-fg"
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <ul className="flex items-center gap-[var(--mdx-space-md)]">
          {socialLinks.map(({ label, href, icon: Icon }) => (
            <li key={label}>
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={label}
                className="flex size-9 items-center justify-center rounded-full border border-mdx-border text-mdx-fg-muted transition-colors duration-[var(--mdx-duration-fast)] hover:border-mdx-accent hover:text-mdx-accent"
              >
                <Icon size={16} />
              </a>
            </li>
          ))}
        </ul>
      </div>

      <p className="mt-[var(--mdx-space-lg)] text-center text-xs text-mdx-fg-subtle">
        &copy; 2026 Melodex Studio. All rights reserved.
      </p>
    </footer>
  );
}
