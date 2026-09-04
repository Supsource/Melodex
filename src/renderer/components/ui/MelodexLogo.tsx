import brandMark from '../../../../assets/images/icon.png';

interface MelodexLogoProps {
  className?: string;
  /** Kept for callers; both variants use the README lockup. */
  variant?: 'full' | 'mark';
  /** Height in pixels. Width follows the README artwork aspect ratio. */
  size?: number;
}

const BRAND_ASPECT = 1672 / 941;

export function MelodexLogo({ className, size = 32 }: MelodexLogoProps) {
  const height = size;
  const width = Math.round(size * BRAND_ASPECT);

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
