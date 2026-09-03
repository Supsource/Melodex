import { GRID_SIZE_OPTIONS, useTimelineStore } from '@/hooks/useTimelineStore';
import { useLibraryStore } from '@/hooks/useLibraryStore';
import { SettingsRow, SettingsSection, settingsControlClass } from '../SettingsSection';
import { Button } from '@/components/ui/button';

export const STUDIO_LAYOUT_RESET_EVENT = 'melodex-studio:reset-layout';

const LAYOUT_KEYS = [
  'melodex-studio.copilot.open.v1',
  'melodex-studio.copilot.width.v1',
  'melodex-studio.tracks.width.v1',
  'melodex-studio.timeline.zoom.v2',
  'melodex-studio.library.open.v1',
  'melodex-studio.copilot.composer-height.v1'
];

export function AppearanceSettingsPage() {
  const gridSize = useTimelineStore((s) => s.gridSize);
  const setGridSize = useTimelineStore((s) => s.setGridSize);

  return (
    <SettingsSection
      overline="Appearance"
      title="Arrangement"
      description="Snap is shared with the transport grid. Layout reset does not change snap or user preferences."
    >
      <SettingsRow label="Default snap" hint="Applies immediately">
        <select
          className={settingsControlClass}
          value={gridSize}
          onChange={(event) => setGridSize(event.target.value as typeof gridSize)}
        >
          {GRID_SIZE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </SettingsRow>
      <SettingsRow label="Studio layout" hint="Applies immediately">
        <Button
          type="button"
          variant="secondary"
          className="h-7 w-full px-2 text-[11px]"
          onClick={() => {
            for (const key of LAYOUT_KEYS) {
              try {
                window.localStorage.removeItem(key);
              } catch {
                /* ignore */
              }
            }
            useLibraryStore.getState().setLibraryOpen(true);
            window.dispatchEvent(new Event(STUDIO_LAYOUT_RESET_EVENT));
          }}
        >
          Reset studio layout
        </Button>
      </SettingsRow>
    </SettingsSection>
  );
}
