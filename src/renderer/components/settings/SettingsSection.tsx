import type { ReactNode } from 'react';

interface SettingsSectionProps {
  overline: string;
  title: string;
  description?: string;
  children: ReactNode;
}

export function SettingsSection({ overline, title, description, children }: SettingsSectionProps) {
  return (
    <section className="flex flex-col gap-1">
      <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">{overline}</div>
      <h3 className="text-[13px] font-medium text-white/90">{title}</h3>
      {description ? <p className="text-[11px] leading-5 text-white/45">{description}</p> : null}
      <div className="mt-3">{children}</div>
    </section>
  );
}

interface SettingsRowProps {
  label: string;
  hint?: string;
  children: ReactNode;
}

export function SettingsRow({ label, hint, children }: SettingsRowProps) {
  return (
    <div className="flex min-h-[36px] items-start justify-between gap-6 border-t border-white/[0.06] py-2 first:border-t-0">
      <div className="min-w-0 pt-0.5">
        <div className="text-[12px] text-white/88">{label}</div>
        {hint ? <div className="mt-0.5 text-[11px] leading-5 text-white/40">{hint}</div> : null}
      </div>
      <div className="w-[200px] shrink-0 pt-0.5">{children}</div>
    </div>
  );
}

export const settingsControlClass =
  'h-7 w-full rounded-md border border-white/15 bg-black/35 px-2 text-[12px] text-white/90 outline-none focus:border-white/35';
