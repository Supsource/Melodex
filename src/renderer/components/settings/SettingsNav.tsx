import { SETTINGS_CATEGORIES, SETTINGS_CATEGORY_LABELS, type SettingsCategory } from './settingsCategories';
import {
  Download,
  Eye,
  Folder,
  Keyboard,
  Piano,
  SlidersHorizontal,
  Sparkles,
  UserRound,
  Volume2
} from 'lucide-react';

const ICONS: Record<SettingsCategory, typeof SlidersHorizontal> = {
  general: SlidersHorizontal,
  appearance: Eye,
  audio: Volume2,
  midi: Piano,
  ai: Sparkles,
  projects: Folder,
  export: Download,
  shortcuts: Keyboard,
  account: UserRound
};

interface SettingsNavProps {
  active: SettingsCategory;
  onSelect: (id: SettingsCategory) => void;
  compact: boolean;
}

export function SettingsNav({ active, onSelect, compact }: SettingsNavProps) {
  if (compact) {
    return (
      <div className="border-b border-white/[0.07] px-4 py-2">
        <select
          className="h-7 w-full rounded-md border border-white/15 bg-black/35 px-2 text-[12px] text-white/90 outline-none focus:border-white/35"
          value={active}
          onChange={(event) => onSelect(event.target.value as SettingsCategory)}
          aria-label="Settings category"
        >
          {SETTINGS_CATEGORIES.map((id) => (
            <option key={id} value={id}>
              {SETTINGS_CATEGORY_LABELS[id]}
            </option>
          ))}
        </select>
      </div>
    );
  }

  return (
    <nav className="flex h-full w-[200px] shrink-0 flex-col border-r border-white/[0.07] bg-[var(--studio-rail,#1a1a1e)] px-2 py-3">
      <div className="mb-2 px-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">Settings</div>
      <div className="flex flex-col gap-0.5">
        {SETTINGS_CATEGORIES.map((id) => {
          const Icon = ICONS[id];
          const isActive = id === active;
          return (
            <button
              key={id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => onSelect(id)}
              className={`relative flex h-8 items-center gap-2 px-2 text-left text-[12px] ${
                isActive ? 'bg-white/[0.08] text-white/95' : 'text-white/55 hover:bg-white/[0.04] hover:text-white/80'
              }`}
            >
              {isActive ? <span className="absolute inset-y-1 left-0 w-0.5 bg-white/70" /> : null}
              <Icon className="size-3.5 shrink-0" />
              {SETTINGS_CATEGORY_LABELS[id]}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
