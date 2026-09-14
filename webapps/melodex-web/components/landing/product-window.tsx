"use client";

import type { ReactNode } from "react";

import { StoreGhost } from "@/components/landing/store";
import { cn } from "@/lib/utils";

export type ProductWindowTab = {
  id: string;
  label: string;
  actionHref: string;
  actionLabel: string;
};

export function ProductWindow({
  tabs,
  active,
  onChange,
  children,
}: {
  tabs: ProductWindowTab[];
  active: string;
  onChange: (id: string) => void;
  children: ReactNode;
}) {
  const current = tabs.find((tab) => tab.id === active) ?? tabs[0];

  return (
    <div className="overflow-hidden rounded-[12px] bg-[#111110] shadow-mdx-hero ring-1 ring-black/20">
      <div className="flex items-center justify-between gap-3 border-b border-white/8 px-3 py-2">
        <div className="flex items-center gap-1">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChange(tab.id)}
              className={cn(
                "rounded-md px-3 py-1.5 text-[13px] transition-colors",
                active === tab.id
                  ? "bg-white/10 text-white"
                  : "text-white/45 hover:text-white/80"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
        {current ? (
          <StoreGhost
            href={current.actionHref}
            onDark
            className="h-8 border-white/10 px-3 text-[12px]"
          >
            {current.actionLabel}
          </StoreGhost>
        ) : null}
      </div>
      {children}
    </div>
  );
}
