import { cn } from "@/lib/utils";

export function LogoIcon({ className }: { className?: string }) {
  return (
    <svg
      className={cn("size-6", className)}
      viewBox="0 0 24 24"
      fill="currentColor"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden
    >
      <title>Melodex Studio</title>
      <rect x="2" y="11" width="3.2" height="8" rx="1" />
      <rect x="7.6" y="5" width="3.2" height="14" rx="1" />
      <rect x="13.2" y="8" width="3.2" height="11" rx="1" />
      <rect x="18.8" y="3" width="3.2" height="16" rx="1" />
    </svg>
  );
}
