const config = {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        background: 'var(--background)',
        foreground: 'var(--foreground)',
        surface: 'var(--surface)',
        'surface-elevated': 'var(--surface-elevated)',
        border: 'var(--border)',
        accent: 'var(--accent)',
        'accent-secondary': 'var(--accent-secondary)',
        muted: 'var(--muted)',
        'muted-foreground': 'var(--muted-foreground)'
      },
      borderRadius: {
        xl: '1.25rem',
        '2xl': '1.5rem'
      },
      boxShadow: {
        glow: '0 0 0 1px rgba(137, 92, 255, 0.18), 0 12px 40px rgba(57, 92, 255, 0.18)'
      },
      fontFamily: {
        sans: ['var(--font-sans)'],
        display: ['var(--font-display)'],
        mono: ['var(--font-mono)']
      }
    }
  },
  plugins: []
};

export default config;

