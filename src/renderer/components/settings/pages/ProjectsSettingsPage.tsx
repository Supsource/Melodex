import { NEW_PROJECT_KEY_OPTIONS, NEW_PROJECT_TIME_SIGNATURE_OPTIONS } from '@common/userPreferences';
import { useAppStore } from '@/hooks/useAppStore';
import { getDesktopApi, hasElectronBridge } from '@/lib/ipc';
import { useLibraryStore } from '@/hooks/useLibraryStore';
import { Button } from '@/components/ui/button';
import { SettingsRow, SettingsSection, settingsControlClass } from '../SettingsSection';

export function ProjectsSettingsPage() {
  const newProject = useAppStore((s) => s.userPreferences.newProject);
  const patchUserPreferences = useAppStore((s) => s.patchUserPreferences);
  const loadRecentProjects = useLibraryStore((s) => s.loadRecentProjects);

  return (
    <>
      <SettingsSection
        overline="Projects"
        title="New project defaults"
        description="These values apply only when creating a new project. The open project is not changed."
      >
        <SettingsRow label="BPM" hint="New projects only">
          <input
            type="number"
            min={20}
            max={300}
            className={settingsControlClass}
            value={newProject.bpm}
            onChange={(event) => {
              void patchUserPreferences({
                newProject: { ...newProject, bpm: Number(event.target.value) }
              });
            }}
          />
        </SettingsRow>
        <SettingsRow label="Key" hint="New projects only">
          <select
            className={settingsControlClass}
            value={newProject.key}
            onChange={(event) => {
              void patchUserPreferences({ newProject: { ...newProject, key: event.target.value } });
            }}
          >
            {NEW_PROJECT_KEY_OPTIONS.map((key) => (
              <option key={key} value={key}>
                {key}
              </option>
            ))}
          </select>
        </SettingsRow>
        <SettingsRow label="Time signature" hint="New projects only">
          <select
            className={settingsControlClass}
            value={newProject.timeSignature}
            onChange={(event) => {
              void patchUserPreferences({
                newProject: { ...newProject, timeSignature: event.target.value }
              });
            }}
          >
            {NEW_PROJECT_TIME_SIGNATURE_OPTIONS.map((ts) => (
              <option key={ts} value={ts}>
                {ts}
              </option>
            ))}
          </select>
        </SettingsRow>
      </SettingsSection>
      <div className="mt-8">
        <SettingsSection overline="Recent" title="Recent projects">
          <SettingsRow label="Clear list" hint="Applies immediately">
            <Button
              type="button"
              variant="secondary"
              className="h-7 w-full px-2 text-[11px] text-[var(--danger,#e25555)]"
              onClick={() => {
                void (async () => {
                  if (!hasElectronBridge()) {
                    return;
                  }
                  const api = getDesktopApi();
                  const listed = await api.project.listRecent();
                  const rows = listed.data ?? [];
                  for (const row of rows) {
                    await api.project.removeRecent(row.id);
                  }
                  await loadRecentProjects();
                })();
              }}
            >
              Clear recent projects
            </Button>
          </SettingsRow>
        </SettingsSection>
      </div>
    </>
  );
}
