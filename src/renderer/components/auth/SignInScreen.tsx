import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import { MelodexLogo } from '@/components/ui/MelodexLogo';
import { ToastHost } from '@/components/ToastHost';
import { getDesktopApi } from '@/lib/ipc';

interface SignInScreenProps {
  onSignIn: () => void;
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
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#121214] px-6">
      <ToastHost />
      <MelodexLogo size={48} />
      <Button
        className="mt-8 h-10 w-[220px]"
        type="button"
        disabled={waiting}
        onClick={() => {
          setError(null);
          setWaiting(true);
          onSignIn();
        }}
      >
        {waiting ? 'Waiting for browser…' : 'Sign in'}
      </Button>
      {waiting ? (
        <p className="mt-6 max-w-sm text-center text-[13px] leading-5 text-white/55">
          Finish signing in in the browser. When you see Opening Melodex Studio, click the link
          on that page and allow Electron to open.
        </p>
      ) : null}
      {error ? (
        <p className="mt-6 max-w-sm text-center text-[13px] leading-5 text-red-400">{error}</p>
      ) : null}
    </div>
  );
}
