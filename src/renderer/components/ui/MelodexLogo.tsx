interface MelodexLogoProps {
  className?: string;
  variant?: 'full' | 'mark';
  size?: number;
}

const FULL_LOGO = (
  <svg xmlns="http://www.w3.org/2000/svg" width="500" height="500" viewBox="0 0 500 500">
    <defs>
      <linearGradient id="melodexGradient" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#00f0ff" />
        <stop offset="50%" stopColor="#a855f7" />
        <stop offset="100%" stopColor="#f472b6" />
      </linearGradient>
    </defs>
    <rect x="100" y="120" width="300" height="260" rx="40" fill="url(#melodexGradient)" />
    <path d="M180 250 L250 180 L320 250 M250 180 L250 320" stroke="#0a0a0a" strokeWidth="45" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <circle cx="250" cy="95" r="35" fill="url(#melodexGradient)" />
  </svg>
);

const MARK_LOGO = (
  <svg xmlns="http://www.w3.org/2000/svg" width="500" height="500" viewBox="0 0 500 500">
    <defs>
      <linearGradient id="melodexGradient" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#00f0ff" />
        <stop offset="50%" stopColor="#a855f7" />
        <stop offset="100%" stopColor="#f472b6" />
      </linearGradient>
    </defs>
    <rect x="120" y="140" width="260" height="220" rx="35" fill="url(#melodexGradient)" />
    <path d="M200 250 L250 200 L300 250" stroke="#0a0a0a" strokeWidth="35" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </svg>
);

export function MelodexLogo({ className, variant = 'full', size = 32 }: MelodexLogoProps) {
  const logo = variant === 'mark' ? MARK_LOGO : FULL_LOGO;
  return (
    <div className={className} style={{ width: size, height: size }}>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 500 500"
        width={size}
        height={size}
        fill="none"
      >
        <defs>
          <linearGradient id={`melodexGradient-${variant}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#00f0ff" />
            <stop offset="50%" stopColor="#a855f7" />
            <stop offset="100%" stopColor="#f472b6" />
          </linearGradient>
        </defs>
        {variant === 'full' ? (
          <>
            <rect x="100" y="120" width="300" height="260" rx="40" fill={`url(#melodexGradient-${variant})`} />
            <path
              d="M180 250 L250 180 L320 250"
              stroke="#0a0a0a"
              strokeWidth="45"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
            <circle cx="250" cy="95" r="35" fill={`url(#melodexGradient-${variant})`} />
          </>
        ) : (
          <>
            <rect x="120" y="140" width="260" height="220" rx="35" fill={`url(#melodexGradient-${variant})`} />
            <path
              d="M200 250 L250 200 L300 250"
              stroke="#0a0a0a"
              strokeWidth="35"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          </>
        )}
      </svg>
    </div>
  );
}