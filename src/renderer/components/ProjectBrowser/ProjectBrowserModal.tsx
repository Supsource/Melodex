import { useEffect, useRef, useState } from 'react';
import { FolderOpen, MoreHorizontal, Music, Plus, X } from 'lucide-react';

import { getDesktopApi, hasElectronBridge } from '@/lib/ipc';
import { useAppStore } from '@/hooks/useAppStore';
import { useLibraryStore } from '@/hooks/useLibraryStore';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';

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
  thumbnailPath?: string;
  bpm: number;
  musicalKey: string;
  durationBars: number;
  lastOpenedAt: string;
  onSelect: (id: string, filePath: string | undefined) => void;
  onRemoveFromRecent: (id: string) => void;
}

function ProjectCard({
  id,
  name,
  filePath,
  thumbnailPath,
  bpm,
  musicalKey,
  durationBars,
  lastOpenedAt,
  onSelect,
  onRemoveFromRecent
}: ProjectCardProps) {
  const displayName = getDisplayName(name, filePath);
  const [thumbSrc, setThumbSrc] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!thumbnailPath || !hasElectronBridge()) {
      setThumbSrc(null);
      return;
    }

    let cancelled = false;

    void (async () => {
      const result = await getDesktopApi().project.getThumbnailDataUrl(thumbnailPath);

      if (!cancelled && result.success && result.data) {
        setThumbSrc(result.data);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [thumbnailPath]);

  useEffect(() => {
    if (!menuOpen) return;

    const onDocMouseDown = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };

    document.addEventListener('mousedown', onDocMouseDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocMouseDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  return (
    <div
      className="group/card relative overflow-hidden rounded-[14px] border border-white/[0.1] bg-gradient-to-b from-white/[0.055] to-white/[0.02] shadow-black/20 transition-all duration-200 hover:border-white/20 hover:shadow-lg hover:shadow-black/40 hover:-translate-y-0.5 focus-within:border-white/20 focus-within:shadow-lg focus-within:shadow-black/30"
    >
      <button
        type="button"
        onClick={() => onSelect(id, filePath)}
        className="relative block w-full text-left outline-none ring-accent/40 focus-visible:ring-2"
      >
        <div className="relative aspect-[7/4] w-full overflow-hidden bg-[linear-gradient(145deg,#2a2d38_0%,#171923_45%,#12141a_100%)]">
          {thumbSrc ? (
            <img
              src={thumbSrc}
              alt=""
              className="size-full object-cover opacity-95 transition-opacity duration-200 group-hover/card:opacity-100"
            />
          ) : (
            <div className="flex size-full flex-col items-center justify-center gap-2 bg-[radial-gradient(ellipse_80%_70%_at_50%_40%,rgba(120,140,200,0.12),transparent_65%)]">
              <Music className="size-10 text-sky-300/55 transition-colors group-hover/card:text-sky-200/75" aria-hidden />
              <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-400/90">
                No preview
              </span>
            </div>
          )}
        </div>
        <div className="flex flex-col gap-2.5 px-4 pb-4 pt-3.5">
          <div className="flex items-start justify-between gap-3 pr-1">
            <span className="line-clamp-2 min-w-0 flex-1 text-sm font-semibold leading-snug text-foreground">
              {displayName}
            </span>
            <span className="shrink-0 pt-0.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground/85">
              {formatDate(lastOpenedAt)}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium leading-normal text-muted-foreground/90 tabular-nums">
            <span>{bpm} BPM</span>
            <span className="text-white/25">·</span>
            <span>{musicalKey}</span>
            <span className="text-white/25">·</span>
            <span>{durationBars} bars</span>
          </div>
        </div>
      </button>

      <div ref={menuRef} className="absolute right-2 top-2 z-10">
        <button
          type="button"
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          aria-label={`Actions for ${displayName}`}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setMenuOpen((o) => !o);
          }}
          className="flex size-8 items-center justify-center rounded-[9px] border border-white/10 bg-black/55 text-muted-foreground opacity-90 shadow-sm backdrop-blur-sm transition-all hover:border-white/18 hover:bg-black/70 hover:text-foreground hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 supports-[backdrop-filter]:bg-black/40"
        >
          <MoreHorizontal className="size-4" />
        </button>

        {menuOpen ? (
          <div
            role="menu"
            className="absolute right-0 mt-1 min-w-[11rem] rounded-[10px] border border-white/12 bg-[#1e2129]/98 py-1 shadow-xl shadow-black/50 backdrop-blur-md"
          >
            <button
              type="button"
              role="menuitem"
              className="w-full px-3 py-2 text-left text-sm text-foreground transition-colors hover:bg-white/[0.07]"
              onClick={(e) => {
                e.stopPropagation();
                setMenuOpen(false);
                onSelect(id, filePath);
              }}
            >
              Open project
            </button>
            <button
              type="button"
              role="menuitem"
              className="w-full px-3 py-2 text-left text-sm text-red-300/95 transition-colors hover:bg-red-500/15"
              onClick={(e) => {
                e.stopPropagation();
                setMenuOpen(false);
                void onRemoveFromRecent(id);
              }}
            >
              Remove from recent
            </button>
          </div>
        ) : null}
      </div>
    </div>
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
  const removeRecentProjectEntry = useLibraryStore((s) => s.removeRecentProjectEntry);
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="panel-glow flex max-h-[min(720px,85vh)] w-full max-w-5xl flex-col overflow-hidden rounded-[28px] border border-white/12 bg-[linear-gradient(180deg,#252830,#16181d)] shadow-2xl shadow-black/60">
        <div className="flex shrink-0 items-center justify-between border-b border-white/8 px-6 py-4">
          <h2 className="text-base font-semibold text-foreground">Projects</h2>
          <button
            onClick={onClose}
            className="flex size-8 items-center justify-center rounded-[8px] text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-6 px-6 py-6">
          <div className="flex shrink-0 flex-col gap-4 sm:flex-row">
            <Button
              variant="default"
              size="lg"
              onClick={() => {
                onNewProject();
                onClose();
              }}
              className="min-h-11 min-w-0 flex-1 gap-2 sm:basis-0"
            >
              <Plus className="size-4 shrink-0" />
              New Project
            </Button>
            <Button
              variant="secondary"
              size="lg"
              onClick={() => {
                onOpenProject();
                onClose();
              }}
              className="min-h-11 min-w-0 flex-1 gap-2 sm:basis-0"
            >
              <FolderOpen className="size-4 shrink-0" />
              Open Project
            </Button>
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-3">
            <div className="flex shrink-0 items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                Recent Projects
              </h3>
              {isLoadingRecent ? (
                <span className="text-[11px] font-medium text-muted-foreground/65">Loading...</span>
              ) : null}
            </div>

            <ScrollArea className="min-h-[200px] flex-1 pr-2 [&>[data-radix-scroll-area-viewport]]:pb-1">
              <div className="grid grid-cols-1 gap-4 pb-2 sm:grid-cols-2 xl:grid-cols-3">
                {recentProjects.length === 0 && !isLoadingRecent ? (
                  <div className="col-span-full rounded-[12px] border border-dashed border-white/10 bg-white/[0.025] px-5 py-10 text-center">
                    <p className="text-sm font-medium text-muted-foreground">No recent projects</p>
                    <p className="mt-1.5 text-xs text-muted-foreground/65">
                      Create a new project to get started
                    </p>
                  </div>
                ) : null}

                {recentProjects.slice(0, 12).map((project) => (
                  <ProjectCard
                    key={project.id}
                    id={project.id}
                    name={project.name}
                    bpm={project.bpm}
                    musicalKey={project.key}
                    durationBars={project.durationBars}
                    lastOpenedAt={project.lastOpenedAt}
                    onSelect={handleSelectRecent}
                    onRemoveFromRecent={(pid) => removeRecentProjectEntry(pid)}
                    {...(project.filePath ? { filePath: project.filePath } : {})}
                    {...(project.thumbnailPath ? { thumbnailPath: project.thumbnailPath } : {})}
                  />
                ))}
              </div>
            </ScrollArea>
          </div>

          {currentProject ? (
            <div className="shrink-0 rounded-[12px] border border-white/10 bg-white/[0.03] px-4 py-3.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="truncate text-sm font-semibold text-foreground">{currentProject.name}</span>
                  <span className="text-xs font-medium text-muted-foreground/90">
                    {currentProject.bpm} BPM · {currentProject.key}
                  </span>
                </div>
                <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wider text-accent">
                  Current
                </span>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
