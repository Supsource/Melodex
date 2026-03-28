import { create } from 'zustand';

import type { AppInfo, ChatMessage, MenuAction, ProjectSummary, TrackSummary } from '@common/types';
import { getDesktopApi } from '@/lib/ipc';

interface AppState {
  appInfo: AppInfo | null;
  draft: string;
  isBusy: boolean;
  lastAction: MenuAction | null;
  messages: ChatMessage[];
  project: ProjectSummary | null;
  statusLine: string;
  tracks: TrackSummary[];
  initializeApp: () => Promise<void>;
  runProjectAction: (action: MenuAction) => Promise<void>;
  sendChatMessage: () => Promise<void>;
  setDraft: (value: string) => void;
  subscribeToMenu: () => () => void;
}

const INITIAL_MESSAGES: ChatMessage[] = [
  {
    id: 'assistant-welcome',
    role: 'assistant',
    content:
      'Welcome to AI Music OS\nDescribe the music you want to create...\n\nI can scaffold the session now, and later this panel will drive generation, arrangement edits, and export flows.',
    createdAt: new Date().toISOString()
  }
];

function createMessage(role: ChatMessage['role'], content: string): ChatMessage {
  return {
    id: crypto.randomUUID(),
    role,
    content,
    createdAt: new Date().toISOString()
  };
}

export const useAppStore = create<AppState>((set, get) => ({
  appInfo: null,
  draft: '',
  isBusy: false,
  lastAction: null,
  messages: INITIAL_MESSAGES,
  project: null,
  statusLine: 'Ready for the first prompt.',
  tracks: [],
  async initializeApp() {
    const info = await getDesktopApi().app.getInfo();
    set({
      appInfo: info,
      statusLine: `${info.name} is ready on ${info.platform}.`
    });
  },
  async runProjectAction(action) {
    const api = getDesktopApi();

    set({
      isBusy: true,
      lastAction: action,
      statusLine: `Running ${action.replace('project:', '').replace('-', ' ')}...`
    });

    try {
      const result =
        action === 'project:new'
          ? await api.project.newProject()
          : action === 'project:open'
            ? await api.project.openProject()
            : action === 'project:save'
              ? await api.project.saveProject()
              : await api.project.exportStems();

      if (result.success && result.data !== null) {
        set({
          project: result.data,
          statusLine: result.message
        });
      } else {
        set({
          statusLine: result.message
        });
      }

      if (action === 'project:new' && result.success && result.data !== null) {
        set({
          messages: [
            ...INITIAL_MESSAGES,
            createMessage(
              'assistant',
              `Fresh canvas ready. Session tempo is ${result.data.tempo} BPM in ${result.data.key}. Start with a prompt to sketch the arrangement.`
            )
          ],
          draft: ''
        });
      }
    } catch (error) {
      set({
        statusLine: error instanceof Error ? error.message : 'Unexpected desktop bridge error.'
      });
    } finally {
      set({
        isBusy: false
      });
    }
  },
  async sendChatMessage() {
    const draft = get().draft.trim();

    if (draft.length === 0) {
      return;
    }

    const nextMessages = [...get().messages, createMessage('user', draft)];

    set({
      draft: '',
      messages: nextMessages,
      statusLine: 'Prompt staged in chat. Music generation layer will attach here.'
    });

    window.setTimeout(() => {
      set({
        messages: [
          ...nextMessages,
          createMessage(
            'assistant',
            `Prompt captured: "${draft}"\n\nThe MVP shell is ready. Next we can wire this into structured actions, MIDI generation, and timeline edits.`
          )
        ]
      });
    }, 220);
  },
  setDraft(value) {
    set({ draft: value });
  },
  subscribeToMenu() {
    return getDesktopApi().menu.onAction((action) => {
      void get().runProjectAction(action);
    });
  }
}));

