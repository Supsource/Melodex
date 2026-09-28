import { cn } from "@/lib/utils";

export const productPrimaryButtonClass =
  "inline-flex h-10 items-center justify-center gap-1.5 rounded-md bg-mdx-ink px-4 text-[13px] font-semibold text-mdx-canvas transition-opacity hover:opacity-90";

export const productGhostButtonClass =
  "inline-flex h-10 items-center justify-center gap-1.5 rounded-md border border-mdx-hairline bg-white px-4 text-[13px] font-semibold text-mdx-ink transition-colors hover:bg-mdx-surface";

export function ProductPageHeader({
  eyebrow,
  title,
  description,
  action,
  className,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <header
      className={cn(
        "mb-8 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between",
        className
      )}
    >
      <div>
        {eyebrow && <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-mdx-muted">{eyebrow}</p>}
        <h1 className="text-3xl font-semibold leading-tight tracking-[-0.04em] text-mdx-ink sm:text-[34px]">
          {title}
        </h1>
        {description ? (
          <p className="mt-2 max-w-xl text-[14px] leading-relaxed text-mdx-muted">
            {description}
          </p>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </header>
  );
}

export function ProductStatCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="border-t border-mdx-hairline py-5">
      <p className="text-[12px] font-medium text-mdx-muted">{label}</p>
      <p className="mt-2 text-[22px] tabular-nums break-words font-semibold tracking-tight text-mdx-ink">{value}</p>
      {hint ? <p className="mt-1 text-[12px] text-mdx-muted">{hint}</p> : null}
    </div>
  );
}

export function ProductPanel({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "border-t border-mdx-hairline py-6",
        className
      )}
    >
      {children}
    </div>
  );
}
