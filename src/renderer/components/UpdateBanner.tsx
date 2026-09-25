import { useEffect, useState } from 'react';
import { ArrowDown, Check, Sparkles, X } from 'lucide-react';

import { shouldShowUpdateNotice, type UpdateStatus } from '@common/updateNotice';
import { useUpdateStore } from '@/hooks/useUpdateStore';
import { cn } from '@/lib/utils';

const FOCUS =
  'outline-none focus-visible:ring-2 focus-visible:ring-[#4d9bff]/80 focus-visible:ring-offset-1 focus-visible:ring-offset-[#1a1d22]';

export function UpdateBannerView({
  status,
  onDownload,
  onInstall,
  onDismiss
}: {
  status: UpdateStatus;
  onDownload: () => void;
  onInstall: () => void;
  onDismiss: () => void;
}) {
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setEntered(true));
    return () => window.cancelAnimationFrame(frame);
  }, [status.status, 'version' in status ? status.version : '']);

  if (status.status === 'idle' || status.status === 'checking' || status.status === 'error') {
    return null;
  }

  const version = status.version;
  const title =
    status.status === 'downloading'
      ? `Downloading Melodex ${version}...`
      : `Melodex ${version} is ready`;
  const subtitle =
    status.status === 'available'
      ? 'A new update is available'
      : status.status === 'downloaded'
        ? 'Restart to finish the update'
        : status.percent == null
          ? 'Downloading'
          : `${status.percent}%`;
  const Icon = status.status === 'downloaded' ? Check : status.status === 'downloading' ? ArrowDown : Sparkles;
  const action =
    status.status === 'downloaded'
      ? { label: 'Restart', onClick: onInstall }
      : status.status === 'available'
        ? { label: 'Update', onClick: onDownload }
        : null;

  return (
    <div
      className={cn(
        'pointer-events-auto w-[340px] rounded-lg border border-white/10 bg-[#1a1d22]/95 px-3 py-2.5 shadow-lg backdrop-blur-sm',
        'motion-reduce:translate-y-0 motion-reduce:opacity-100',
        entered ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0',
        'transition duration-200 ease-out motion-reduce:transition-none'
      )}
      role="status"
      aria-live="polite"
    >
      <div className="flex items-start gap-2.5">
        <Icon className="mt-0.5 size-3.5 shrink-0 text-white/55" aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[13px] font-medium leading-snug text-foreground/95">{title}</p>
            <button
              type="button"
              onClick={onDismiss}
              className={cn(
                'shrink-0 rounded px-1 text-[11px] text-muted-foreground hover:text-foreground',
                FOCUS
              )}
              aria-label="Dismiss update"
            >
              <X className="size-3.5" aria-hidden />
            </button>
          </div>
          <div className="mt-1 flex items-center justify-between gap-2">
            <p className="text-[12px] leading-snug text-muted-foreground">{subtitle}</p>
            {action ? (
              <button
                type="button"
                onClick={action.onClick}
                className={cn(
                  'shrink-0 rounded-md border border-white/10 bg-white/[0.06] px-2 py-0.5 text-[12px] text-foreground/90 hover:bg-white/[0.1]',
                  FOCUS
                )}
              >
                {action.label}
              </button>
            ) : null}
          </div>
          {status.status === 'downloading' ? (
            <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/[0.08]" aria-hidden>
              <div
                className={cn(
                  'h-full rounded-full bg-white/45',
                  status.percent == null ? 'w-1/3 motion-safe:animate-pulse' : ''
                )}
                style={status.percent == null ? undefined : { width: `${status.percent}%` }}
              />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function UpdateBanner() {
  const status = useUpdateStore((s) => s.status);
  const dismissedVersion = useUpdateStore((s) => s.dismissedVersion);
  const bind = useUpdateStore((s) => s.bind);
  const dismiss = useUpdateStore((s) => s.dismiss);
  const download = useUpdateStore((s) => s.download);
  const install = useUpdateStore((s) => s.install);

  useEffect(() => bind(), [bind]);

  if (!shouldShowUpdateNotice(status, dismissedVersion)) {
    return null;
  }

  return (
    <div className="pointer-events-none fixed right-4 bottom-28 z-40">
      <UpdateBannerView
        status={status}
        onDownload={download}
        onInstall={install}
        onDismiss={dismiss}
      />
    </div>
  );
}
