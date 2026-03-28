import { useEffect } from 'react';
import { AudioLines, Download, FolderOpen, Save, Sparkles } from 'lucide-react';
import { Group, Panel, Separator as ResizeSeparator, type Layout } from 'react-resizable-panels';

import type { MenuAction } from '@common/types';
import { AppHeader } from '@/components/layout/AppHeader';
import { PanelHandle } from '@/components/layout/PanelHandle';
import { PanelSurface } from '@/components/layout/PanelSurface';
import { ChatPanel } from '@/components/chat/ChatPanel';
import { TimelinePanel } from '@/components/timeline/TimelinePanel';
import { TrackManagerPanel } from '@/components/tracks/TrackManagerPanel';
import { Button } from '@/components/ui/button';
import { useAppStore } from '@/hooks/useAppStore';

const QUICK_ACTIONS: Array<{
  action: MenuAction;
  label: string;
  icon: typeof Sparkles;
}> = [
  { action: 'project:new', label: 'New', icon: Sparkles },
  { action: 'project:open', label: 'Open', icon: FolderOpen },
  { action: 'project:save', label: 'Save', icon: Save },
  { action: 'project:export-stems', label: 'Export', icon: Download }
];

const DEFAULT_LAYOUT: Layout = {
  chat: 24,
  timeline: 56,
  tracks: 20
};
const LAYOUT_STORAGE_KEY = 'ai-music-os.layout.v1';

function readLayout(): Layout {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_LAYOUT };
  }

  try {
    const rawValue = window.localStorage.getItem(LAYOUT_STORAGE_KEY);

    if (!rawValue) {
      return { ...DEFAULT_LAYOUT };
    }

    const parsedValue = JSON.parse(rawValue);

    if (
      typeof parsedValue === 'object' &&
      parsedValue !== null &&
      typeof parsedValue.chat === 'number' &&
      typeof parsedValue.timeline === 'number' &&
      typeof parsedValue.tracks === 'number'
    ) {
      return parsedValue;
    }
  } catch {
    return { ...DEFAULT_LAYOUT };
  }

  return { ...DEFAULT_LAYOUT };
}

function persistLayout(layout: Layout): void {
  try {
    window.localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(layout));
  } catch {
    // Layout persistence is best-effort only.
  }
}

export default function App() {
  const appInfo = useAppStore((state) => state.appInfo);
  const draft = useAppStore((state) => state.draft);
  const initializeApp = useAppStore((state) => state.initializeApp);
  const isBusy = useAppStore((state) => state.isBusy);
  const messages = useAppStore((state) => state.messages);
  const project = useAppStore((state) => state.project);
  const runProjectAction = useAppStore((state) => state.runProjectAction);
  const sendChatMessage = useAppStore((state) => state.sendChatMessage);
  const setDraft = useAppStore((state) => state.setDraft);
  const statusLine = useAppStore((state) => state.statusLine);
  const subscribeToMenu = useAppStore((state) => state.subscribeToMenu);
  const tracks = useAppStore((state) => state.tracks);

  useEffect(() => {
    void initializeApp();
  }, [initializeApp]);

  useEffect(() => subscribeToMenu(), [subscribeToMenu]);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background text-foreground">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(125,92,255,0.16),transparent_32%),radial-gradient(circle_at_top_right,rgba(54,124,255,0.14),transparent_26%),linear-gradient(180deg,rgba(255,255,255,0.02),transparent_20%)]" />
      <AppHeader
        appInfo={appInfo}
        project={project}
        statusLine={statusLine}
        quickActions={
          <div className="flex flex-wrap items-center gap-2">
            {QUICK_ACTIONS.map(({ action, icon: Icon, label }) => (
              <Button
                key={action}
                variant="secondary"
                size="sm"
                onClick={() => void runProjectAction(action)}
                disabled={isBusy}
                className="border-border/80 bg-surface/85 text-[12px] uppercase tracking-[0.24em] text-foreground/88"
              >
                <Icon className="size-3.5" />
                {label}
              </Button>
            ))}
          </div>
        }
      />

      <div className="relative flex min-h-0 flex-1 p-4 pt-0">
        <div className="absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />
        <Group
          orientation="horizontal"
          defaultLayout={readLayout()}
          onLayoutChanged={persistLayout}
          className="relative min-h-0 min-w-0 flex-1"
        >
          <Panel
            id="chat"
            defaultSize={24}
            minSize={18.6}
            className="min-w-[260px]"
          >
            <PanelSurface>
              <ChatPanel
                draft={draft}
                isBusy={isBusy}
                messages={messages}
                onDraftChange={setDraft}
                onSend={sendChatMessage}
              />
            </PanelSurface>
          </Panel>

          <ResizeSeparator className="group mx-2 flex w-2 items-center justify-center bg-transparent outline-none">
            <PanelHandle />
          </ResizeSeparator>

          <Panel
            id="timeline"
            defaultSize={56}
            minSize={34.3}
            className="min-w-[480px]"
          >
            <PanelSurface className="overflow-hidden">
              <TimelinePanel
                onStartFromPrompt={() => void sendChatMessage()}
                project={project}
              />
            </PanelSurface>
          </Panel>

          <ResizeSeparator className="group mx-2 flex w-2 items-center justify-center bg-transparent outline-none">
            <PanelHandle />
          </ResizeSeparator>

          <Panel
            id="tracks"
            defaultSize={20}
            minSize={20}
            className="min-w-[280px]"
          >
            <PanelSurface>
              <TrackManagerPanel tracks={tracks} />
            </PanelSurface>
          </Panel>
        </Group>
      </div>

      <div className="pointer-events-none absolute bottom-6 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full border border-white/8 bg-black/30 px-3 py-1.5 text-[11px] uppercase tracking-[0.32em] text-muted-foreground backdrop-blur-xl">
        <AudioLines className="size-3.5 text-accent-secondary" />
        Secure preload bridge active
      </div>
    </div>
  );
}
