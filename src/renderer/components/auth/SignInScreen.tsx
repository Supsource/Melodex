import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { MelodexLogo } from '@/components/ui/MelodexLogo';
import { ToastHost } from '@/components/ToastHost';
import { getDesktopApi } from '@/lib/ipc';

interface SignInScreenProps {
  onSignIn: () => void;
}

const PANEL_FINS: Array<{ flex: number; color: string }> = [
  { flex: 1.1, color: '#101114' },
  { flex: 0.7, color: '#1a1c22' },
  { flex: 1.4, color: '#0c0d11' },
  { flex: 0.55, color: '#191b21' },
  { flex: 1.2, color: '#12141a' },
  { flex: 0.85, color: '#08090c' },
  { flex: 1.5, color: '#16181e' },
  { flex: 0.65, color: '#101218' },
  { flex: 1.1, color: '#1c1e24' },
  { flex: 0.9, color: '#0e1014' }
];

function SignInArtwork() {
  return (
    <div className="relative h-full overflow-hidden bg-[#090a0d]">
      <div className="absolute inset-0 flex">
        {PANEL_FINS.map((fin, index) => (
          <div
            key={fin.color + index}
            className="h-full border-r border-black/60"
            style={{ flex: fin.flex, backgroundColor: fin.color }}
          />
        ))}
      </div>

      <div
        aria-hidden
        className="absolute rounded-full border border-white/[0.08] bg-[#12141a]"
        style={{
          width: '156%',
          aspectRatio: '1',
          left: '-58%',
          bottom: '-46%',
          boxShadow: 'inset -16px 10px 36px rgba(0,0,0,0.28)'
        }}
      />
      <div
        aria-hidden
        className="absolute rounded-full bg-[#0c0e13]"
        style={{
          width: '70%',
          aspectRatio: '1',
          right: '-18%',
          bottom: '-30%',
          boxShadow: 'inset 1px 0 0 rgba(255,255,255,0.06)'
        }}
      />
      <div
        aria-hidden
        className="absolute left-0 h-px bg-white/[0.06]"
        style={{ width: '58%', bottom: '22%' }}
      />

      <div className="absolute bottom-7 left-7 z-10">
        <p className="text-[13px] font-medium tracking-[-0.02em] text-white/75">Melodex Studio</p>
        <p className="mt-0.5 text-[12px] text-white/38">AI-native music production.</p>
      </div>
    </div>
  );
}

export function SignInScreen({ onSignIn }: SignInScreenProps) {
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return getDesktopApi().auth.onHandoff((event) => {
      if (event.status === 'waiting') {
        setWaiting(true);
        setError(null);
        return;
      }
      if (event.status === 'error') {
        setWaiting(false);
        setError(event.message);
        return;
      }
      setWaiting(false);
    });
  }, []);

  return (
    <div
      className="flex h-screen w-screen overflow-hidden bg-[#07080b] text-white"
      style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
    >
      <ToastHost />
      <aside className="relative h-full w-[42%] min-w-[320px] shrink-0 overflow-hidden">
        <SignInArtwork />
      </aside>

      <main className="relative flex min-w-0 flex-1 flex-col items-center justify-center bg-[#07080b] px-10">
        <MelodexLogo size={58} className="rounded-[22%] shadow-[0_10px_36px_rgba(90,140,255,0.22)]" />
        <h1 className="mt-5 whitespace-nowrap text-center text-[22px] font-medium tracking-[-0.03em] text-white">
          Melodex Studio
        </h1>
        <p className="mt-1.5 whitespace-nowrap text-center text-[13px] text-white/45">
          AI-native music production.
        </p>

        <Button
          className="mt-7 h-[40px] w-[228px] rounded-[10px] border-transparent bg-[#3b8df0] px-5 text-[13px] font-medium text-white shadow-none hover:bg-[#4c9bff]"
          type="button"
          disabled={waiting}
          style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
          onClick={() => {
            setError(null);
            setWaiting(true);
            onSignIn();
          }}
        >
          {waiting ? 'Waiting for browser…' : 'Continue to login'}
          {waiting ? null : <ArrowRight className="size-4" />}
        </Button>

        {waiting ? (
          <p className="mt-5 max-w-sm text-center text-[13px] leading-5 text-white/45">
            Finish signing in in the browser. When you see Opening Melodex Studio, click the link
            on that page and allow Melodex to open.
          </p>
        ) : null}
        {error ? (
          <p className="mt-5 max-w-sm text-center text-[13px] leading-5 text-red-400">{error}</p>
        ) : null}
      </main>
    </div>
  );
}
