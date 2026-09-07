import { useEffect, useRef, useState } from 'react';
import { FolderOpen, MoreHorizontal, Music, Plus, X } from 'lucide-react';

import { getDesktopApi, hasElectronBridge } from '@/lib/ipc';
import { useAppStore } from '@/hooks/useAppStore';
import { useLibraryStore } from '@/hooks/useLibraryStore';
import { Button } from '@/components/ui/button';
import { useToastStore } from '@/hooks/useToastStore';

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
    return `${diffDays}d`;
  }

  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric'
  });
}

interface ProjectRowProps {
  id: string;
  name: string;
  filePath?: string;
  thumbnailPath?: string;
  bpm: number;
  musicalKey: string;
  durationBars: number;
  lastOpenedAt: string;
  isCurrent: boolean;
  onSelect: (id: string, filePath: string | undefined) => void;
  onRemoveFromRecent: (id: string) => void;
}

function ProjectRow({
  id,
  name,
  filePath,
  thumbnailPath,
  bpm,
  musicalKey,
  durationBars,
  lastOpenedAt,
  isCurrent,
  onSelect,
  onRemoveFromRecent
}: ProjectRowProps) {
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
      className={`group/row relative flex items-center gap-3 rounded-md px-2 py-1.5 ${
        isCurrent ? 'bg-white/[0.07]' : 'hover:bg-white/[0.05]'
      }`}
    >
      <button
        type="button"
        onClick={() => onSelect(id, filePath)}
        className="flex min-w-0 flex-1 items-center gap-3 text-left outline-none focus-visible:ring-1 focus-visible:ring-white/30"
      >
        <div className="flex h-10 w-[72px] shrink-0 items-center justify-center overflow-hidden rounded bg-black/40">
          {thumbSrc ? (
            <img src={thumbSrc} alt="" className="size-full object-cover" />
          ) : (
            <Music className="size-4 text-white/30" aria-hidden />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] text-white/90">{displayName}</div>
          <div className="mt-0.5 truncate font-mono text-[11px] tabular-nums text-white/35">
            {bpm} BPM · {musicalKey} · {durationBars} bars
          </div>
        </div>
        <span className="hidden shrink-0 text-[11px] text-white/35 sm:block">{formatDate(lastOpenedAt)}</span>
      </button>

      <div ref={menuRef} className="relative shrink-0">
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
          className="flex size-7 items-center justify-center rounded text-white/35 hover:bg-white/[0.08] hover:text-white/80"
        >
          <MoreHorizontal className="size-4" />
        </button>

        {menuOpen ? (
          <div
            role="menu"
            className="absolute right-0 z-20 mt-1 min-w-[10rem] rounded-md border border-white/10 bg-[#1a1a1e] py-1 shadow-lg"
          >
            <button
              type="button"
              role="menuitem"
              className="w-full px-3 py-1.5 text-left text-[13px] text-white/85 hover:bg-white/[0.06]"
              onClick={(e) => {
                e.stopPropagation();
                setMenuOpen(false);
                onSelect(id, filePath);
              }}
            >
              Open
            </button>
            <button
              type="button"
              role="menuitem"
              className="w-full px-3 py-1.5 text-left text-[13px] text-red-300/90 hover:bg-white/[0.06]"
              onClick={(e) => {
                e.stopPropagation();
                setMenuOpen(false);
                void onRemoveFromRecent(id);
              }}
            >
              Remove
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

interface ProjectBrowserModalProps {
  onClose: () => void;
  onNewProject: () => Promise<void> | void;
  onOpenProject: () => Promise<void> | void;
}

export function ProjectBrowserModal({ onClose, onNewProject, onOpenProject }: ProjectBrowserModalProps) {
  const recentProjects = useLibraryStore((s) => s.recentProjects);
  const isLoadingRecent = useLibraryStore((s) => s.isLoadingRecent);
  const loadRecentProjects = useLibraryStore((s) => s.loadRecentProjects);
  const removeRecentProjectEntry = useLibraryStore((s) => s.removeRecentProjectEntry);
  const currentProject = useAppStore((s) => s.currentProject);
  const adoptPersistedProject = useAppStore((s) => s.adoptPersistedProject);

  useEffect(() => {
    void loadRecentProjects();
  }, [loadRecentProjects]);

  const handleSelectRecent = async (_id: string, filePath: string | undefined) => {
    if (!filePath) {
      useToastStore.getState().pushToast('Project file not found.');
      return;
    }

    const api = getDesktopApi();
    const result = await api.project.openProjectPath(filePath);

    if (result.success && result.data) {
      await adoptPersistedProject(result.data, 'open');
      onClose();
      return;
    }

    useToastStore.getState().pushToast(result.message || 'Project file not found.');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black p-4">
      <div className="flex h-[min(560px,80vh)] w-full max-w-xl flex-col overflow-hidden rounded-lg border border-white/[0.08] bg-[#161618]">
        <div className="flex h-11 shrink-0 items-center gap-2 border-b border-white/[0.07] px-3">
          <h2 className="mr-auto text-[13px] font-medium text-white/85">Projects</h2>
          <Button
            variant="default"
            size="sm"
            onClick={() => {
              void (async () => {
                await onNewProject();
              })();
            }}
            className="h-7 gap-1.5 px-2.5 text-[12px]"
          >
            <Plus className="size-3.5" />
            New
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              void (async () => {
                await onOpenProject();
              })();
            }}
            className="h-7 gap-1.5 px-2.5 text-[12px]"
          >
            <FolderOpen className="size-3.5" />
            Open
          </Button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex size-7 items-center justify-center rounded text-white/40 hover:bg-white/[0.06] hover:text-white/80"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
          {recentProjects.length === 0 && !isLoadingRecent ? (
            <p className="px-2 py-10 text-center text-[13px] text-white/35">No recent projects</p>
          ) : (
            recentProjects.map((project) => (
              <ProjectRow
                key={project.id}
                id={project.id}
                name={project.name}
                bpm={project.bpm}
                musicalKey={project.key}
                durationBars={project.durationBars}
                lastOpenedAt={project.lastOpenedAt}
                isCurrent={currentProject?.id === project.id}
                onSelect={handleSelectRecent}
                onRemoveFromRecent={(pid) => removeRecentProjectEntry(pid)}
                {...(project.filePath ? { filePath: project.filePath } : {})}
                {...(project.thumbnailPath ? { thumbnailPath: project.thumbnailPath } : {})}
              />
            ))
          )}
        </div>
      </div>
    </div>
  );
}
