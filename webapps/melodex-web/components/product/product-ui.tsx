import { cn } from "@/lib/utils";

export const productPrimaryButtonClass =
  "inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-mdx-ink px-4 text-[13px] font-semibold text-white transition-opacity hover:opacity-90";

export const productGhostButtonClass =
  "inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-mdx-hairline bg-white px-4 text-[13px] font-semibold text-mdx-ink transition-colors hover:bg-mdx-surface";

export function ProductPageHeader({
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
        "mb-7 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between",
        className
      )}
    >
      <div>
        <h1 className="font-serif text-[34px] leading-none tracking-[-0.04em] text-mdx-ink">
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
    <div className="border border-mdx-hairline bg-white px-5 py-4 shadow-[0_12px_34px_rgba(15,23,42,0.04)]">
      <p className="text-[12px] font-medium text-mdx-muted">{label}</p>
      <p className="mt-2 text-[28px] font-semibold tracking-tight text-mdx-ink">{value}</p>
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
        "border border-mdx-hairline bg-white p-5 shadow-[0_12px_34px_rgba(15,23,42,0.04)] sm:p-6",
        className
      )}
    >
      {children}
    </div>
  );
}
