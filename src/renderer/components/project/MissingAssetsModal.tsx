import { useCallback, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';

import type { MissingAssetRef } from '@common/types';
import { Button } from '@/components/ui/button';
import { getDesktopApi, hasElectronBridge } from '@/lib/ipc';
import { useAppStore } from '@/hooks/useAppStore';

interface MissingAssetsModalProps {
  items: MissingAssetRef[];
  projectPath: string;
  onClose: () => void;
}

export function MissingAssetsModal({ items, projectPath, onClose }: MissingAssetsModalProps) {
  const captureProjectOperation = useAppStore((s) => s.captureProjectOperation);
  const commitPreparedProject = useAppStore((s) => s.commitPreparedProject);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [resolved, setResolved] = useState<Record<string, boolean>>({});
  const inputRef = useRef<HTMLInputElement | null>(null);
  const pendingClipId = useRef<string | null>(null);

  const pickFor = useCallback((clipId: string) => {
    pendingClipId.current = clipId;
    inputRef.current?.click();
  }, []);

  const onFileChange = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      const clipId = pendingClipId.current;
      event.target.value = '';

      if (!file || !clipId || !hasElectronBridge()) {
        return;
      }

      const nativePath = 'path' in file && typeof (file as File & { path?: string }).path === 'string'
        ? (file as File & { path: string }).path
        : undefined;

      if (!nativePath) {
        return;
      }

      setBusyId(clipId);
      const operation = captureProjectOperation('project-adoption');

      try {
        const api = getDesktopApi();
        const result = await api.project.relinkAsset(projectPath, clipId, nativePath);

        if (result.success && result.data && operation) {
          const committed = await commitPreparedProject(result.data, operation.token);
          if (!committed) {
            return;
          }
          setResolved((prev) => ({ ...prev, [clipId]: true }));
        }
      } finally {
        setBusyId(null);
        pendingClipId.current = null;
      }
    },
    [captureProjectOperation, commitPreparedProject, projectPath]
  );

  const remaining = items.filter((item) => !resolved[item.clipId]);

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 backdrop-blur-sm">
      <input
        ref={inputRef}
        type="file"
        accept=".wav,.mp3,.flac,audio/*"
        className="hidden"
        onChange={onFileChange}
      />
      <div className="panel-glow flex w-full max-w-md flex-col gap-4 rounded-[20px] border border-white/12 bg-[linear-gradient(180deg,#252830,#16181d)] p-6">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-400" />
          <div className="flex flex-col gap-1">
            <h2 className="text-base font-semibold text-foreground">
              {remaining.length} audio file{remaining.length === 1 ? '' : 's'} missing
            </h2>
            <p className="text-sm text-muted-foreground">
              Re-link each file to copy it into the project archive under <code className="text-xs">audio/</code>.
            </p>
          </div>
        </div>

        <ul className="flex max-h-52 flex-col gap-2 overflow-auto">
          {items.map((item) => (
            <li
              key={item.clipId}
              className="flex items-center justify-between gap-3 rounded-[10px] border border-white/8 bg-white/[0.03] px-3 py-2"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-foreground">{item.originalName}</p>
                <p className="truncate text-[10px] text-muted-foreground">Track / clip id: {item.clipId}</p>
              </div>
              {resolved[item.clipId] ? (
                <span className="text-[10px] uppercase tracking-wider text-emerald-400">Linked</span>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={busyId === item.clipId}
                  className="shrink-0"
                  onClick={() => pickFor(item.clipId)}
                >
                  Choose…
                </Button>
              )}
            </li>
          ))}
        </ul>

        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            {remaining.length === 0 ? 'Done' : 'Dismiss'}
          </Button>
        </div>
      </div>
    </div>
  );
}
