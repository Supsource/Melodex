import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  ChevronDown,
  Clock,
  Download,
  Folder,
  LayoutGrid,
  List,
  MoreHorizontal,
  Plus,
  Search,
  X
} from 'lucide-react';

import { getDesktopApi, hasElectronBridge } from '@/lib/ipc';
import { cn } from '@/lib/utils';
import { useAppStore } from '@/hooks/useAppStore';
import { useLibraryStore } from '@/hooks/useLibraryStore';
import { MelodexLogo } from '@/components/ui/MelodexLogo';
import { useToastStore } from '@/hooks/useToastStore';

type BrowserSection = 'projects' | 'recent' | 'templates' | 'samples';
type ViewMode = 'list' | 'grid';

const COVER_GRADIENTS = [
  'radial-gradient(120% 90% at 20% 15%, #f6d2b4 0%, transparent 42%), linear-gradient(155deg, #7f8b99 0%, #2a3340 55%, #151920 100%)',
  'radial-gradient(90% 80% at 70% 20%, #ffd0c2 0%, transparent 46%), linear-gradient(160deg, #c4847a 0%, #6a3d4a 48%, #241820 100%)',
  'radial-gradient(80% 70% at 30% 30%, #d7e4ff 0%, transparent 40%), linear-gradient(150deg, #6f8eb8 0%, #2d4468 50%, #141c28 100%)',
  'radial-gradient(90% 80% at 60% 10%, #efe6c8 0%, transparent 42%), linear-gradient(165deg, #8a7a62 0%, #3d3428 52%, #17140f 100%)',
  'radial-gradient(70% 80% at 40% 80%, #f0c9a0 0%, transparent 50%), linear-gradient(180deg, #c4a07a 0%, #6b4e38 45%, #241910 100%)',
  'radial-gradient(80% 70% at 70% 30%, #e4d4ff 0%, transparent 45%), linear-gradient(155deg, #7a62a8 0%, #3a2a58 50%, #16101f 100%)',
  'radial-gradient(90% 70% at 20% 40%, #d5dde6 0%, transparent 48%), linear-gradient(160deg, #8b939c 0%, #3a4148 50%, #16191c 100%)',
  'radial-gradient(80% 80% at 50% 20%, #1d3a66 0%, transparent 50%), linear-gradient(180deg, #163056 0%, #0c1a30 100%)',
  'radial-gradient(100% 80% at 40% 0%, #fff6e4 0%, transparent 46%), linear-gradient(165deg, #9ec0e0 0%, #5d86b0 40%, #d7c4a4 100%)',
  'radial-gradient(80% 60% at 30% 70%, #9aa3ad 0%, transparent 50%), linear-gradient(180deg, #4a5158 0%, #1a1d21 100%)'
];

function hashIndex(value: string, length: number): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash + value.charCodeAt(i) * (i + 1)) % length;
  }
  return hash;
}

function getDisplayName(name: string, filePath?: string): string {
  if (name && name !== 'Untitled Project') {
    return name;
  }
  if (filePath) {
    const fileName = filePath.split('/').pop() ?? '';
    return fileName.replace(/\.musicproj$/, '');
  }
  return name;
}

function formatLocation(filePath?: string): string {
  if (!filePath) {
    return 'Not saved yet';
  }
  const parts = filePath.split('/').filter(Boolean);
  parts.pop();
  const folder = parts[parts.length - 1];
  return folder ? `~/${folder}` : '~/';
}

function formatOpened(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const now = new Date();
  const time = date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const startOf = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const dayDelta = Math.round((startOf(now) - startOf(date)) / (1000 * 60 * 60 * 24));

  if (dayDelta === 0) return `Today, ${time}`;
  if (dayDelta === 1) return `Yesterday, ${time}`;
  return `${date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${time}`;
}

function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return true;
  return /Mac|iPhone|iPad/.test(navigator.platform);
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
  view: ViewMode;
  onSelect: (id: string, filePath: string | undefined) => void;
  onRemoveFromRecent: (id: string) => void;
}

function ProjectCover({
  id,
  thumbSrc,
  className
}: {
  id: string;
  thumbSrc: string | null;
  className?: string;
}) {
  return (
    <div
      className={cn('shrink-0 overflow-hidden bg-black/30', className)}
      style={thumbSrc ? undefined : { backgroundImage: COVER_GRADIENTS[hashIndex(id, COVER_GRADIENTS.length)] }}
    >
      {thumbSrc ? <img src={thumbSrc} alt="" className="size-full object-cover" /> : null}
    </div>
  );
}

function ProjectActions({
  displayName,
  onOpen,
  onRemove
}: {
  displayName: string;
  onOpen: () => void;
  onRemove: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;

    const onDocMouseDown = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', onDocMouseDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDocMouseDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [menuOpen]);

  return (
    <div ref={menuRef} className="relative shrink-0">
      <button
        type="button"
        aria-expanded={menuOpen}
        aria-haspopup="menu"
        aria-label={`Actions for ${displayName}`}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setMenuOpen((open) => !open);
        }}
        className="flex size-8 items-center justify-center rounded-md text-white/35 hover:bg-white/[0.08] hover:text-white/80"
        data-open={menuOpen}
      >
        <MoreHorizontal className="size-4" />
      </button>
      {menuOpen ? (
        <div
          role="menu"
          className="absolute right-0 z-20 mt-1 min-w-[10rem] rounded-lg border border-white/10 bg-[#2a2b31] py-1 shadow-xl"
        >
          <button
            type="button"
            role="menuitem"
            className="w-full px-3 py-1.5 text-left text-[13px] text-white/90 hover:bg-white/[0.06]"
            onClick={(event) => {
              event.stopPropagation();
              setMenuOpen(false);
              onOpen();
            }}
          >
            Open
          </button>
          <button
            type="button"
            role="menuitem"
            className="w-full px-3 py-1.5 text-left text-[13px] text-red-300/90 hover:bg-white/[0.06]"
            onClick={(event) => {
              event.stopPropagation();
              setMenuOpen(false);
              onRemove();
            }}
          >
            Remove
          </button>
        </div>
      ) : null}
    </div>
  );
}

function useThumbnail(thumbnailPath?: string): string | null {
  const [thumbSrc, setThumbSrc] = useState<string | null>(null);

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

  return thumbSrc;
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
  view,
  onSelect,
  onRemoveFromRecent
}: ProjectRowProps) {
  const displayName = getDisplayName(name, filePath);
  const thumbSrc = useThumbnail(thumbnailPath);
  const open = () => onSelect(id, filePath);

  if (view === 'grid') {
    return (
      <div
        className={cn(
          'group/row relative flex flex-col rounded-xl border border-transparent p-2 transition-colors hover:bg-white/[0.05]',
          isCurrent && 'bg-white/[0.06]'
        )}
      >
        <button type="button" onClick={open} className="text-left outline-none focus-visible:ring-1 focus-visible:ring-white/30">
          <ProjectCover id={id} thumbSrc={thumbSrc} className="aspect-[16/10] w-full rounded-lg" />
          <div className="mt-2.5 truncate text-[13px] font-medium text-white/92">{displayName}</div>
          <div className="mt-0.5 truncate text-[11px] text-white/38">{formatLocation(filePath)}</div>
          <div className="mt-1 truncate text-[11px] text-white/45">
            {musicalKey} · {bpm} BPM · {durationBars} bars
          </div>
        </button>
        <div className="absolute right-2 top-2">
          <ProjectActions displayName={displayName} onOpen={open} onRemove={() => onRemoveFromRecent(id)} />
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'group/row grid cursor-pointer items-center gap-3 rounded-lg px-2 py-2 transition-colors outline-none focus-visible:ring-1 focus-visible:ring-white/30',
        isCurrent ? 'bg-white/[0.07]' : 'hover:bg-white/[0.045]'
      )}
      style={{ gridTemplateColumns: 'minmax(0,1.6fr) 112px 72px 96px 148px 32px' }}
      onClick={open}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          open();
        }
      }}
      role="button"
      tabIndex={0}
    >
      <div className="flex min-w-0 items-center gap-3 text-left">
        <ProjectCover id={id} thumbSrc={thumbSrc} className="size-9 rounded-md" />
        <span className="min-w-0">
          <span className="block truncate text-[13px] font-medium text-white/92">{displayName}</span>
          <span className="mt-0.5 block truncate text-[11px] text-white/36">{formatLocation(filePath)}</span>
        </span>
      </div>
      <span className="truncate text-[13px] text-white/70">{musicalKey}</span>
      <span className="text-[13px] tabular-nums text-white/70">{bpm}</span>
      <span className="text-[13px] text-white/70">{durationBars} bars</span>
      <span className="truncate text-[13px] text-white/55">{formatOpened(lastOpenedAt)}</span>
      <div onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
        <ProjectActions displayName={displayName} onOpen={open} onRemove={() => onRemoveFromRecent(id)} />
      </div>
    </div>
  );
}

interface ProjectBrowserModalProps {
  onClose: () => void;
  onNewProject: () => Promise<void> | void;
  onOpenProject: () => Promise<void> | void;
}

const NAV: Array<{ id: BrowserSection; label: string; icon: typeof Folder }> = [
  { id: 'projects', label: 'Projects', icon: Folder },
  { id: 'recent', label: 'Recent', icon: Clock },
  { id: 'templates', label: 'Templates', icon: LayoutGrid },
  { id: 'samples', label: 'Samples', icon: AudioLines }
];

export function ProjectBrowserModal({ onClose, onNewProject, onOpenProject }: ProjectBrowserModalProps) {
  const recentProjects = useLibraryStore((s) => s.recentProjects);
  const isLoadingRecent = useLibraryStore((s) => s.isLoadingRecent);
  const loadRecentProjects = useLibraryStore((s) => s.loadRecentProjects);
  const removeRecentProjectEntry = useLibraryStore((s) => s.removeRecentProjectEntry);
  const templates = useLibraryStore((s) => s.templates);
  const samples = useLibraryStore((s) => s.samples);
  const currentProject = useAppStore((s) => s.currentProject);

  const [section, setSection] = useState<BrowserSection>('projects');
  const [query, setQuery] = useState('');
  const [view, setView] = useState<ViewMode>('list');
  const [sortAscending, setSortAscending] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const shortcutLabel = isMacPlatform() ? '⌘K' : 'Ctrl K';

  useEffect(() => {
    void loadRecentProjects();
  }, [loadRecentProjects]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleSelectRecent = async (_id: string, filePath: string | undefined) => {
    if (!filePath) {
      useToastStore.getState().pushToast('Project file not found.');
      return;
    }

    const result = await getDesktopApi().project.openProjectPath(filePath);
    if (result.success && result.data) {
      await useAppStore.getState().adoptPersistedProject(result.data, 'open');
      onClose();
      return;
    }

    useToastStore.getState().pushToast(result.message || 'Project file not found.');
  };

  const filteredProjects = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = recentProjects.filter((project) => {
      if (!needle) return true;
      const name = getDisplayName(project.name, project.filePath).toLowerCase();
      return name.includes(needle) || project.key.toLowerCase().includes(needle);
    });
    return [...list].sort((a, b) => {
      const delta = new Date(a.lastOpenedAt).getTime() - new Date(b.lastOpenedAt).getTime();
      return sortAscending ? delta : -delta;
    });
  }, [query, recentProjects, sortAscending]);

  const filteredTemplates = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return templates.filter((template) => {
      if (!needle) return true;
      return (
        template.name.toLowerCase().includes(needle) ||
        template.genre.toLowerCase().includes(needle) ||
        template.key.toLowerCase().includes(needle)
      );
    });
  }, [query, templates]);

  const filteredSamples = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return samples.filter((sample) => {
      if (!needle) return true;
      return sample.name.toLowerCase().includes(needle) || sample.category.toLowerCase().includes(needle);
    });
  }, [query, samples]);

  const heading =
    section === 'templates' ? 'Templates' : section === 'samples' ? 'Samples' : 'Projects';
  const subtitle =
    section === 'templates'
      ? `${filteredTemplates.length} templates`
      : section === 'samples'
        ? `${filteredSamples.length} samples`
        : `${filteredProjects.length} ${filteredProjects.length === 1 ? 'project' : 'projects'} · Sorted by last opened`;

  const searchPlaceholder =
    section === 'templates' ? 'Search templates...' : section === 'samples' ? 'Search samples...' : 'Search projects...';

  const macWindow = isMacPlatform();

  return (
    <div className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-[#1c1d22]">
      {macWindow ? (
        <div
          aria-hidden
          className="h-[var(--studio-chrome-h)] shrink-0"
          style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
        />
      ) : null}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <aside className="flex w-[232px] shrink-0 flex-col border-r border-white/[0.06] bg-[#17181c] px-3 pb-3 pt-4">
          <div className="mb-5 flex items-center gap-2.5 px-1.5">
            <MelodexLogo size={28} className="size-7 rounded-md" />
            <span className="text-[14px] font-medium tracking-[-0.01em] text-white/92">Melodex Studio</span>
          </div>

          <nav className="flex flex-col gap-0.5">
            {NAV.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={cn(
                    'flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-[13px] transition-colors',
                    active ? 'bg-white/[0.08] text-white' : 'text-white/62 hover:bg-white/[0.04] hover:text-white/88'
                  )}
                >
                  <Icon className="size-4 shrink-0 opacity-80" />
                  {item.label}
                </button>
              );
            })}
            <div className="mx-2 my-2 h-px bg-white/[0.08]" />
            <button
              type="button"
              onClick={() => {
                void onOpenProject();
              }}
              className="flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-[13px] text-white/62 transition-colors hover:bg-white/[0.04] hover:text-white/88"
            >
              <Download className="size-4 shrink-0 opacity-80" />
              Import
            </button>
          </nav>
        </aside>

        <section className="flex min-w-0 flex-1 flex-col px-7 pb-4 pt-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="mr-auto min-w-[180px]">
              <h2 className="text-[26px] font-semibold leading-none tracking-[-0.03em] text-white">{heading}</h2>
              <p className="mt-1.5 text-[13px] text-white/40">{subtitle}</p>
            </div>

            <label className="relative w-[240px] max-w-full shrink-0">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-white/35" />
              <input
                ref={searchRef}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={searchPlaceholder}
                className="h-9 w-full rounded-lg border border-white/[0.07] bg-[#2a2b31] pl-8 pr-14 text-[13px] text-white outline-none placeholder:text-white/32 focus:border-white/15"
              />
              <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-white/40">
                {shortcutLabel}
              </kbd>
            </label>

            <div className="flex h-9 items-center rounded-lg border border-white/[0.07] bg-[#2a2b31] p-0.5">
              <button
                type="button"
                aria-label="List view"
                aria-pressed={view === 'list'}
                onClick={() => setView('list')}
                className={cn(
                  'flex size-8 items-center justify-center rounded-md text-white/55',
                  view === 'list' && 'bg-white/[0.08] text-white'
                )}
              >
                <List className="size-4" />
              </button>
              <button
                type="button"
                aria-label="Grid view"
                aria-pressed={view === 'grid'}
                onClick={() => setView('grid')}
                className={cn(
                  'flex size-8 items-center justify-center rounded-md text-white/55',
                  view === 'grid' && 'bg-white/[0.08] text-white'
                )}
              >
                <LayoutGrid className="size-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                void onNewProject();
              }}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[#2f6fed] px-3.5 text-[13px] font-medium text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] hover:bg-[#3d7cf4]"
            >
              <Plus className="size-4" />
              New Project
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex size-9 shrink-0 items-center justify-center rounded-lg text-white/45 hover:bg-white/[0.06] hover:text-white/80"
            >
              <X className="size-4" />
            </button>
          </div>

          <div className="mt-6 min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1">
            {section === 'projects' || section === 'recent' ? (
              filteredProjects.length === 0 && !isLoadingRecent ? (
                <p className="px-2 py-16 text-center text-[13px] text-white/35">
                  {query ? 'No projects match that search.' : 'No recent projects'}
                </p>
              ) : view === 'list' ? (
                <div>
                  <div
                    className="grid items-center gap-3 px-2 pb-2 text-[12px] text-white/38"
                    style={{ gridTemplateColumns: 'minmax(0,1.6fr) 112px 72px 96px 148px 32px' }}
                  >
                    <span>Name</span>
                    <span>Key</span>
                    <span>BPM</span>
                    <span>Length</span>
                    <button
                      type="button"
                      onClick={() => setSortAscending((value) => !value)}
                      className="inline-flex items-center gap-1 text-left text-white/55"
                    >
                      Last opened
                      <ChevronDown className={cn('size-3.5 transition-transform', sortAscending && 'rotate-180')} />
                    </button>
                    <span />
                  </div>
                  {filteredProjects.map((project) => (
                    <ProjectRow
                      key={project.id}
                      id={project.id}
                      name={project.name}
                      bpm={project.bpm}
                      musicalKey={project.key}
                      durationBars={project.durationBars}
                      lastOpenedAt={project.lastOpenedAt}
                      isCurrent={currentProject?.id === project.id}
                      view="list"
                      onSelect={handleSelectRecent}
                      onRemoveFromRecent={(projectId) => removeRecentProjectEntry(projectId)}
                      {...(project.filePath ? { filePath: project.filePath } : {})}
                      {...(project.thumbnailPath ? { thumbnailPath: project.thumbnailPath } : {})}
                    />
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2 xl:grid-cols-3">
                  {filteredProjects.map((project) => (
                    <ProjectRow
                      key={project.id}
                      id={project.id}
                      name={project.name}
                      bpm={project.bpm}
                      musicalKey={project.key}
                      durationBars={project.durationBars}
                      lastOpenedAt={project.lastOpenedAt}
                      isCurrent={currentProject?.id === project.id}
                      view="grid"
                      onSelect={handleSelectRecent}
                      onRemoveFromRecent={(projectId) => removeRecentProjectEntry(projectId)}
                      {...(project.filePath ? { filePath: project.filePath } : {})}
                      {...(project.thumbnailPath ? { thumbnailPath: project.thumbnailPath } : {})}
                    />
                  ))}
                </div>
              )
            ) : null}

            {section === 'templates' ? (
              filteredTemplates.length === 0 ? (
                <p className="px-2 py-16 text-center text-[13px] text-white/35">No templates match that search.</p>
              ) : (
                <div className={cn(view === 'grid' ? 'grid grid-cols-2 gap-2 xl:grid-cols-3' : 'flex flex-col')}>
                  {filteredTemplates.map((template) => (
                    <div
                      key={template.id}
                      className={cn(
                        'rounded-xl text-left',
                        view === 'grid' ? 'p-2' : 'flex items-center gap-3 px-2 py-2'
                      )}
                    >
                      <div
                        className={cn('overflow-hidden rounded-lg', view === 'grid' ? 'aspect-[16/10] w-full' : 'size-9 shrink-0')}
                        style={{ backgroundImage: COVER_GRADIENTS[hashIndex(template.id, COVER_GRADIENTS.length)] }}
                      />
                      <span className={cn('min-w-0', view === 'grid' && 'mt-2.5 block')}>
                        <span className="block truncate text-[13px] font-medium text-white/92">{template.name}</span>
                        <span className="mt-0.5 block truncate text-[11px] text-white/38">{template.description}</span>
                        {view === 'list' ? null : (
                          <span className="mt-1 block text-[11px] text-white/45">
                            {template.key} · {template.bpm} BPM
                          </span>
                        )}
                      </span>
                      {view === 'list' ? (
                        <>
                          <span className="ml-auto shrink-0 text-[13px] text-white/55">{template.key}</span>
                          <span className="w-16 shrink-0 text-[13px] tabular-nums text-white/55">{template.bpm}</span>
                        </>
                      ) : null}
                    </div>
                  ))}
                </div>
              )
            ) : null}

            {section === 'samples' ? (
              filteredSamples.length === 0 ? (
                <p className="px-2 py-16 text-center text-[13px] text-white/35">No samples match that search.</p>
              ) : (
                <div className={cn(view === 'grid' ? 'grid grid-cols-2 gap-2 xl:grid-cols-3' : 'flex flex-col')}>
                  {filteredSamples.map((sample) => (
                    <div
                      key={sample.id}
                      className={cn(
                        'rounded-xl',
                        view === 'grid' ? 'p-2' : 'flex items-center gap-3 px-2 py-2'
                      )}
                    >
                      <div
                        className={cn('overflow-hidden rounded-lg', view === 'grid' ? 'aspect-[16/10] w-full' : 'size-9 shrink-0')}
                        style={{ backgroundImage: COVER_GRADIENTS[hashIndex(sample.id, COVER_GRADIENTS.length)] }}
                      />
                      <span className={cn('min-w-0', view === 'grid' && 'mt-2.5 block')}>
                        <span className="block truncate text-[13px] font-medium text-white/92">{sample.name}</span>
                        <span className="mt-0.5 block truncate text-[11px] text-white/38">{sample.category}</span>
                      </span>
                    </div>
                  ))}
                </div>
              )
            ) : null}
          </div>
        </section>
      </div>
    </div>
  );
}
