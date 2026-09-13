/** iconutil slot name → designed mac PNG (do not scale 1024 down for 16px). */
export const MAC_ICNS_SLOTS: { name: string; file: string; size: number }[] = [
  { name: 'icon_16x16.png', file: '16-mac.png', size: 16 },
  { name: 'icon_16x16@2x.png', file: '32-mac.png', size: 32 },
  { name: 'icon_32x32.png', file: '32-mac.png', size: 32 },
  { name: 'icon_32x32@2x.png', file: '64-mac.png', size: 64 },
  { name: 'icon_128x128.png', file: '128-mac.png', size: 128 },
  { name: 'icon_128x128@2x.png', file: '256-mac.png', size: 256 },
  { name: 'icon_256x256.png', file: '256-mac.png', size: 256 },
  { name: 'icon_256x256@2x.png', file: '512-mac.png', size: 512 },
  { name: 'icon_512x512.png', file: '512-mac.png', size: 512 },
  { name: 'icon_512x512@2x.png', file: '1024-mac.png', size: 1024 }
];

/** Windows .ico sizes from Square44x44Logo.targetsize-* (actual pixel sizes). */
export const WINDOWS_ICO_SLOTS: { size: number; file: string }[] = [
  { size: 16, file: 'Square44x44Logo.targetsize-16.png' },
  { size: 24, file: 'Square44x44Logo.targetsize-24.png' },
  { size: 32, file: 'Square44x44Logo.targetsize-32.png' },
  { size: 48, file: 'Square44x44Logo.targetsize-48.png' },
  { size: 64, file: 'Square44x44Logo.targetsize-64.png' },
  { size: 256, file: 'Square44x44Logo.targetsize-256.png' }
];
