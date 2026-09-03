import { useEffect, useState } from 'react';

import type { EntitlementSnapshot } from '@common/types';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { SettingsNav } from './SettingsNav';
import {
  SETTINGS_CATEGORY_LABELS,
  SETTINGS_CATEGORY_STORAGE_KEY,
  isSettingsCategory,
  type SettingsCategory
} from './settingsCategories';
import { AccountSettingsPage } from './pages/AccountSettingsPage';
import { AiSettingsPage } from './pages/AiSettingsPage';
import { AppearanceSettingsPage } from './pages/AppearanceSettingsPage';
import { AudioSettingsPage } from './pages/AudioSettingsPage';
import { ExportSettingsPage } from './pages/ExportSettingsPage';
import { GeneralSettingsPage } from './pages/GeneralSettingsPage';
import { MidiSettingsPage } from './pages/MidiSettingsPage';
import { ProjectsSettingsPage } from './pages/ProjectsSettingsPage';
import { ShortcutsSettingsPage } from './pages/ShortcutsSettingsPage';

function readCategory(): SettingsCategory {
  try {
    const raw = window.localStorage.getItem(SETTINGS_CATEGORY_STORAGE_KEY);
    if (raw && isSettingsCategory(raw)) {
      return raw;
    }
  } catch {
    /* ignore */
  }
  return 'general';
}

interface SettingsScreenProps {
  onClose: () => void;
  userEmail?: string | null;
  isAuthenticated?: boolean;
  entitlement?: EntitlementSnapshot | null;
  onSignOut?: () => void;
  onManageBilling?: () => void;
}

export function SettingsScreen({
  onClose,
  userEmail,
  isAuthenticated,
  entitlement,
  onSignOut,
  onManageBilling
}: SettingsScreenProps) {
  const [category, setCategory] = useState<SettingsCategory>(readCategory);
  const [compact, setCompact] = useState(
    () => (typeof window !== 'undefined' ? window.innerWidth < 900 : false)
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    const onResize = () => setCompact(window.innerWidth < 900);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const selectCategory = (id: SettingsCategory) => {
    setCategory(id);
    try {
      window.localStorage.setItem(SETTINGS_CATEGORY_STORAGE_KEY, id);
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[var(--background,#121214)]" role="main">
      <header className="flex h-9 shrink-0 items-center justify-between border-b border-white/[0.07] px-4">
        <div className="flex items-baseline gap-3">
          <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">Settings</span>
          <span className="text-[13px] font-medium text-white/90">{SETTINGS_CATEGORY_LABELS[category]}</span>
        </div>
        <Button type="button" variant="secondary" className="h-7 px-2.5 text-[11px]" onClick={onClose}>
          Back to studio
        </Button>
      </header>
      <div className="flex min-h-0 flex-1">
        <SettingsNav active={category} onSelect={selectCategory} compact={compact} />
        <ScrollArea className="min-h-0 min-w-0 flex-1">
          <div className="max-w-[720px] px-6 py-5">
            {category === 'general' ? <GeneralSettingsPage /> : null}
            {category === 'appearance' ? <AppearanceSettingsPage /> : null}
            {category === 'audio' ? <AudioSettingsPage /> : null}
            {category === 'midi' ? <MidiSettingsPage /> : null}
            {category === 'ai' ? <AiSettingsPage /> : null}
            {category === 'projects' ? <ProjectsSettingsPage /> : null}
            {category === 'export' ? <ExportSettingsPage /> : null}
            {category === 'shortcuts' ? <ShortcutsSettingsPage /> : null}
            {category === 'account' ? (
              <AccountSettingsPage
                userEmail={userEmail}
                isAuthenticated={isAuthenticated}
                entitlement={entitlement}
                {...(onSignOut ? { onSignOut } : {})}
                {...(onManageBilling ? { onManageBilling } : {})}
              />
            ) : null}
          </div>
        </ScrollArea>
      </div>
    </div>
  );
}
