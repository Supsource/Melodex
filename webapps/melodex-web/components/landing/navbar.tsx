"use client";

import Link from "next/link";
import { useState } from "react";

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

function AuthSlot({ visible }: { visible?: boolean }) {
  return (
    <div className="relative z-20 flex items-center">
      <AuthButton onDark={!visible} />
    </div>
  );
}

export function Navbar() {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  return (
    <ResizableNavbar>
      <NavBody>
        <NavbarLogo />
        <NavItems items={navItems} darkHero />
        <AuthSlot />
      </NavBody>

      <MobileNav>
        <MobileNavHeader>
          <NavbarLogo />
          <MobileNavToggle
            isOpen={isMobileMenuOpen}
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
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
            <AuthButton />
          </div>
        </MobileNavMenu>
      </MobileNav>
    </ResizableNavbar>
  );
}
