import { cn } from "@/lib/utils";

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
        "mb-8 flex flex-col gap-4 sm:mb-10 sm:flex-row sm:items-end sm:justify-between",
        className
      )}
    >
      <div>
        {eyebrow ? (
          <p className="text-xs font-medium uppercase tracking-widest text-mdx-accent">
            {eyebrow}
          </p>
        ) : null}
        <h1 className="mt-1 font-serif text-3xl tracking-tight text-mdx-fg sm:text-4xl">
          {title}
        </h1>
        {description ? (
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-mdx-fg-muted">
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
    <div className="rounded-xl border border-mdx-border/80 bg-mdx-bg-elevated/50 px-4 py-3.5 backdrop-blur-sm">
      <p className="text-xs font-medium uppercase tracking-wide text-mdx-fg-subtle">
        {label}
      </p>
      <p className="mt-1 text-2xl font-medium tracking-tight text-mdx-fg">
        {value}
      </p>
      {hint ? (
        <p className="mt-0.5 text-xs text-mdx-fg-muted">{hint}</p>
      ) : null}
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
        "rounded-2xl border border-mdx-border/80 bg-mdx-bg-elevated/40 p-6 backdrop-blur-sm sm:p-8",
        className
      )}
    >
      {children}
    </div>
  );
}
