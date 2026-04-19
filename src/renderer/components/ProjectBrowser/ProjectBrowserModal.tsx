import { useEffect } from 'react';
import { FolderOpen, Plus, X } from 'lucide-react';

import { getDesktopApi } from '@/lib/ipc';
import { useAppStore } from '@/hooks/useAppStore';
import { useLibraryStore } from '@/hooks/useLibraryStore';
import { Button } from '@/components/ui/button';

function getDisplayName(name: string, filePath?: string): string {
  if (name && name !== 'Untitled Project') {
    return name;
  }
  if (filePath) {
    const parts = filePath.split('/');
    const fileName = parts[parts.length - 1] ?? '';
    return fileName.replace('.musicproj', '');
  }
  return name;
}

function formatDate(isoString: string): string {
  const date = new Date(isoString);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffDays === 0) {
    return 'Today';
  }
  if (diffDays === 1) {
    return 'Yesterday';
  }
  if (diffDays < 7) {
    return `${diffDays} days ago`;
  }

  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined
  });
}

interface ProjectCardProps {
  id: string;
  name: string;
  filePath?: string;
  bpm: number;
  musicalKey: string;
  durationBars: number;
  lastOpenedAt: string;
  onSelect: (id: string, filePath: string | undefined) => void;
}

function ProjectCard({ id, name, filePath, bpm, musicalKey, durationBars, lastOpenedAt, onSelect }: ProjectCardProps) {
  const displayName = getDisplayName(name, filePath);
  return (
    <button
      onClick={() => onSelect(id, filePath)}
      className="group flex w-full items-center justify-between rounded-[10px] border border-white/8 bg-white/[0.03] px-4 py-3 text-left transition-all hover:border-white/16 hover:bg-white/[0.06]"
    >
        <div className="flex min-w-0 flex-col gap-1">
        <span className="truncate text-sm font-medium text-foreground">{displayName}</span>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span>{bpm} BPM</span>
          <span className="text-white/20">·</span>
          <span>{musicalKey}</span>
          <span className="text-white/20">·</span>
          <span>{durationBars} bars</span>
        </div>
      </div>
      <span className="shrink-0 text-[10px] uppercase tracking-wider text-muted-foreground/60">
        {formatDate(lastOpenedAt)}
      </span>
    </button>
  );
}

interface ProjectBrowserModalProps {
  onClose: () => void;
  onNewProject: () => void;
  onOpenProject: () => void;
}

export function ProjectBrowserModal({ onClose, onNewProject, onOpenProject }: ProjectBrowserModalProps) {
  const recentProjects = useLibraryStore((s) => s.recentProjects);
  const isLoadingRecent = useLibraryStore((s) => s.isLoadingRecent);
  const loadRecentProjects = useLibraryStore((s) => s.loadRecentProjects);
  const currentProject = useAppStore((s) => s.currentProject);
  const setCurrentProject = useAppStore((s) => s.setCurrentProject);

  useEffect(() => {
    void loadRecentProjects();
  }, [loadRecentProjects]);

  const handleSelectRecent = async (id: string, filePath: string | undefined) => {
    const api = getDesktopApi();
    let result;
    
    if (filePath) {
      console.log('[ProjectBrowser] Opening project at:', filePath);
      result = await api.project.openProjectPath(filePath);
    } else {
      console.log('[ProjectBrowser] Restoring project by ID:', id);
      result = await api.project.openProjectById(id);
    }
    
    console.log('[ProjectBrowser] openProject result:', result);
    if (result.success && result.data) {
      await setCurrentProject(result.data);
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="panel-glow flex w-full max-w-lg flex-col rounded-[28px] border border-white/12 bg-[linear-gradient(180deg,#252830,#16181d)]">
        <div className="flex items-center justify-between border-b border-white/8 px-6 py-4">
          <h2 className="text-base font-semibold text-foreground">Projects</h2>
          <button
            onClick={onClose}
            className="flex size-8 items-center justify-center rounded-[8px] text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="flex flex-1 flex-col gap-6 p-6">
          <div className="flex gap-3">
            <Button
              variant="default"
              size="lg"
              onClick={() => {
                onNewProject();
                onClose();
              }}
              className="flex-1 gap-2"
            >
              <Plus className="size-4" />
              New Project
            </Button>
            <Button
              variant="secondary"
              size="lg"
              onClick={() => {
                onOpenProject();
                onClose();
              }}
              className="flex-1 gap-2"
            >
              <FolderOpen className="size-4" />
              Open Project
            </Button>
          </div>

          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Recent Projects
              </h3>
              {isLoadingRecent && (
                <span className="text-[10px] text-muted-foreground/60">Loading...</span>
              )}
            </div>

            <div className="flex flex-col gap-2">
              {recentProjects.length === 0 && !isLoadingRecent && (
                <div className="rounded-[10px] border border-dashed border-white/8 bg-white/[0.02] px-4 py-8 text-center">
                  <p className="text-sm text-muted-foreground">No recent projects</p>
                  <p className="mt-1 text-xs text-muted-foreground/60">
                    Create a new project to get started
                  </p>
                </div>
              )}

              {recentProjects.slice(0, 6).map((project) => (
                <ProjectCard
                  key={project.id}
                  id={project.id}
                  name={project.name}
                  bpm={project.bpm}
                  musicalKey={project.key}
                  durationBars={project.durationBars}
                  lastOpenedAt={project.lastOpenedAt}
                  onSelect={handleSelectRecent}
                  {...(project.filePath ? { filePath: project.filePath } : {})}
                />
              ))}
            </div>
          </div>

          {currentProject && (
            <div className="rounded-[10px] border border-white/8 bg-white/[0.02] px-4 py-3">
              <div className="flex items-center justify-between">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="truncate text-sm font-medium text-foreground">
                    {currentProject.name}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {currentProject.bpm} BPM · {currentProject.key}
                  </span>
                </div>
                <span className="shrink-0 text-[10px] uppercase tracking-wider text-accent">
                  Current
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
