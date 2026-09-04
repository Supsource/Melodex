import { cn } from "@/lib/utils";

export const productPrimaryButtonClass =
  "inline-flex h-8 items-center justify-center gap-1.5 rounded-md bg-[#b28735] px-3 text-[13px] font-medium text-white hover:bg-[#946b24]";

export const productGhostButtonClass =
  "inline-flex h-8 items-center justify-center gap-1.5 rounded-md border border-white/[0.1] bg-transparent px-3 text-[13px] font-medium text-[#ededed] hover:bg-white/[0.06]";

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
        "mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between",
        className
      )}
    >
      <div>
        <h1 className="text-lg font-medium tracking-tight text-[#ededed]">{title}</h1>
        {description ? (
          <p className="mt-1 max-w-xl text-[13px] leading-5 text-[#8a8a8a]">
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
    <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] px-4 py-3">
      <p className="text-[12px] text-[#8a8a8a]">{label}</p>
      <p className="mt-1 text-xl font-medium tracking-tight text-[#ededed]">{value}</p>
      {hint ? <p className="mt-0.5 text-[11px] text-[#6f6f6f]">{hint}</p> : null}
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
        "rounded-xl border border-white/[0.08] bg-white/[0.02] p-4 sm:p-5",
        className
      )}
    >
      {children}
    </div>
  );
}
