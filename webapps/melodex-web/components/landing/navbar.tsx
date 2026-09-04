"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useMotionValueEvent, useScroll } from "motion/react";

import { AuthButton } from "@/components/auth/auth-button";
import {
  Navbar as ResizableNavbar,
  NavBody,
  NavItems,
  MobileNav,
  NavbarLogo,
  MobileNavHeader,
  MobileNavToggle,
  MobileNavMenu,
} from "@/components/ui/resizable-navbar";

const navItems = [
  { name: "Product", link: "/product" },
  { name: "Download", link: "/download" },
  { name: "Changelogs", link: "/changelogs" },
  { name: "Pricing", link: "/pricing" },
  { name: "Blog", link: "/blog" },
  { name: "About", link: "/about" },
];

function isDarkHeroRoute(pathname: string) {
  return (
    pathname === "/" ||
    pathname === "/product" ||
    pathname === "/changelogs" ||
    pathname === "/pricing" ||
    pathname === "/blog" ||
    pathname === "/about" ||
    pathname.startsWith("/blog/")
  );
}

function AuthSlot({
  visible,
  darkHero,
}: {
  visible?: boolean;
  darkHero: boolean;
}) {
  return (
    <div className="relative z-20 flex items-center">
      <AuthButton onDark={Boolean(darkHero && !visible)} />
    </div>
  );
}

export function Navbar() {
  const pathname = usePathname();
  const darkHero = isDarkHeroRoute(pathname);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const { scrollY } = useScroll();
  const [scrolled, setScrolled] = useState(false);

  useMotionValueEvent(scrollY, "change", (latest) => {
    setScrolled(latest > 100);
  });

  return (
    <ResizableNavbar>
      <NavBody>
        <NavbarLogo />
        <NavItems items={navItems} darkHero={darkHero} />
        <AuthSlot darkHero={darkHero} />
      </NavBody>

      <MobileNav>
        <MobileNavHeader>
          <NavbarLogo />
          <MobileNavToggle
            isOpen={isMobileMenuOpen}
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            className={
              darkHero && !scrolled ? "text-white" : "text-[#1c2b33]"
            }
          />
        </MobileNavHeader>

        <MobileNavMenu
          isOpen={isMobileMenuOpen}
          onClose={() => setIsMobileMenuOpen(false)}
        >
          {navItems.map((item, idx) => (
            <Link
              key={`mobile-link-${idx}`}
              href={item.link}
              onClick={() => setIsMobileMenuOpen(false)}
              className="relative text-[#1c2b33]"
            >
              <span className="block text-[16px] font-medium">{item.name}</span>
            </Link>
          ))}
          <div className="flex w-full flex-col gap-4">
            <AuthButton onDark={false} />
          </div>
        </MobileNavMenu>
      </MobileNav>
    </ResizableNavbar>
  );
}
