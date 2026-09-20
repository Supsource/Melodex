import brandMark from '../../../../assets/images/icon.png';

interface MelodexLogoProps {
  className?: string;
  /** Kept for callers; both variants use the square app mark. */
  variant?: 'full' | 'mark';
  /** Width and height in pixels. */
  size?: number;
}

export function MelodexLogo({ className, size = 32 }: MelodexLogoProps) {
  const height = size;
  const width = size;

  return (
    <img
      src={brandMark}
      alt="Melodex Studio"
      width={width}
      height={height}
      className={className}
      draggable={false}
    />
  );
}
