import { Button } from '@/components/ui/button';
import { MelodexLogo } from '@/components/ui/MelodexLogo';
import { ToastHost } from '@/components/ToastHost';

interface SignInScreenProps {
  onSignIn: () => void;
}

export function SignInScreen({ onSignIn }: SignInScreenProps) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#121214]">
      <ToastHost />
      <MelodexLogo size={48} />
      <Button className="mt-8 h-10 w-[220px]" type="button" onClick={onSignIn}>
        Sign in
      </Button>
    </div>
  );
}
