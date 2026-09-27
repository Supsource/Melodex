"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, Maximize2, Minimize2 } from "lucide-react";

export function Panel({
  title,
  children,
  action,
  defaultOpen = true,
}: {
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  const panel = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!expanded) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panel.current?.focus();

    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") setExpanded(false);
      if (event.key !== "Tab") return;
      const focusable = Array.from(
        panel.current?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], summary, input:not([disabled]), [tabindex="0"]',
        ) ?? [],
      ).filter((element) => element.getClientRects().length > 0);
      const first = focusable[0];
      const last = focusable.at(-1);
      if (
        event.shiftKey &&
        (document.activeElement === first ||
          document.activeElement === panel.current)
      ) {
        event.preventDefault();
        last?.focus();
      } else if (
        !event.shiftKey &&
        (document.activeElement === last ||
          document.activeElement === panel.current)
      ) {
        event.preventDefault();
        first?.focus();
      }
    }

    document.addEventListener("keydown", handleKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKey);
      previousFocus?.focus();
    };
  }, [expanded]);

  return (
    <section
      ref={panel}
      role={expanded ? "dialog" : undefined}
      aria-modal={expanded || undefined}
      aria-label={title}
      tabIndex={expanded ? -1 : undefined}
      className={`min-w-0 rounded-2xl border border-mdx-border bg-white ${expanded ? "panel-expanded fixed inset-3 z-[60] flex flex-col overflow-auto shadow-[0_0_0_100vmax_#0006] md:inset-8" : "mt-4"}`}
    >
      <div className="flex min-h-16 items-center gap-3 border-b border-mdx-border px-5">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
          className="flex min-w-0 flex-1 items-center gap-3 py-4 text-left"
        >
          <ChevronDown
            className={`size-4 shrink-0 text-mdx-fg-muted transition-transform ${open ? "" : "-rotate-90"}`}
          />
          <h2 className="text-sm font-medium">{title}</h2>
        </button>
        {action}
        <button
          type="button"
          aria-label={`${expanded ? "Restore" : "Expand"} ${title}`}
          aria-pressed={expanded}
          onClick={() => {
            setExpanded(!expanded);
            setOpen(true);
          }}
          className="rounded-lg p-2 text-mdx-fg-muted hover:bg-mdx-bg-subtle"
        >
          {expanded ? (
            <Minimize2 className="size-4" />
          ) : (
            <Maximize2 className="size-4" />
          )}
        </button>
      </div>
      <div id={id} hidden={!open} className="min-w-0 p-5">
        {children}
      </div>
    </section>
  );
}
