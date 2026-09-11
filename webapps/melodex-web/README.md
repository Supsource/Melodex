<p align="center">
  <img src="../../assets/images/icon.png" alt="Melodex Studio" width="220" />
</p>

# Melodex Web

Marketing site for **Melodex Studio** — an AI-native composition environment for music production. Built with Next.js, TypeScript, and Tailwind CSS.

## Pages

| Route | Description |
|-------|-------------|
| `/` | Landing page with animated hero and site footer |
| `/pricing` | Hobby, Creator, and Label plans with monthly/annual billing toggle |
| `/download` | Platform downloads for macOS and Windows |
| `/login` | Sign in / sign up with Google OAuth or email |
| `/app` | Authenticated dashboard (requires login) |
| `/app/account` | Profile and account details |
| `/app/pricing` | Plan management and upgrades |
| `/app/usages` | Usage limits and consumption |

## Tech Stack

- **Framework:** [Next.js 16](https://nextjs.org) (App Router)
- **Language:** TypeScript
- **Styling:** Tailwind CSS v4 with custom Melodex design tokens
- **UI:** shadcn-style primitives (`Button`, `Separator`) on Radix UI
- **Animation:** Framer Motion
- **Icons:** Lucide React, `@aliimam/logos`, inline SVGs (Windows)

## Getting Started

### Prerequisites

- Node.js 20+
- npm (or pnpm / yarn / bun)

### Install

```bash
cd webapps/melodex-web
npm install
```

### Environment variables

Copy the example file and fill in your values:

```bash
cp .env.example .env
```

| Variable | Description |
|----------|-------------|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anonymous key |

`VITE_SUPABASE_*` names are also supported if you already use them in `.env`.

In the Supabase dashboard (**Authentication → URL Configuration**):

| Setting | Production | Local dev (add to Redirect URLs) |
|---------|------------|----------------------------------|
| **Site URL** | `https://melodex-web.vercel.app` | keep production URL here |
| **Redirect URLs** | `https://melodex-web.vercel.app/auth/callback` | `http://localhost:3000/auth/callback` |

`http://localhost:3000/app` alone is **not** enough — OAuth must return to `/auth/callback`.

Optional: set `NEXT_PUBLIC_SITE_URL=http://localhost:3000` in `.env` for local development.

### Vercel deployment

Add these environment variables in the Vercel project settings (required for auth middleware):

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`

Redeploy after adding them.

> `.env` is gitignored. Do not commit secrets.

### Development

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Production

```bash
npm run build
npm start
```

### Lint

```bash
npm run lint
```

## Project Structure

```
melodex-web/
├── app/
│   ├── layout.tsx          # Root layout, fonts, global metadata
│   ├── page.tsx            # Home (hero + footer)
│   ├── globals.css         # Design tokens + Tailwind theme
│   ├── pricing/page.tsx    # Pricing page
│   └── download/page.tsx   # Download page
├── components/
│   ├── landing/            # Page-level sections (hero, footer)
│   └── ui/                 # Reusable primitives (button, pricing, download)
├── lib/
│   ├── design-tokens.ts    # Typed token references for JS/TS
│   ├── motion.ts           # Shared Framer Motion presets
│   └── utils.ts            # cn() helper (clsx + tailwind-merge)
└── public/                 # Static assets
```

Path alias: `@/*` maps to the project root (see `tsconfig.json`).

## Design System

Melodex uses a dark, warm palette defined as CSS custom properties in `app/globals.css` and exposed to Tailwind via `@theme inline`.

| Token | Purpose |
|-------|---------|
| `--mdx-bg`, `--mdx-bg-elevated`, `--mdx-bg-subtle` | Surface colors |
| `--mdx-fg`, `--mdx-fg-muted`, `--mdx-fg-subtle` | Text hierarchy |
| `--mdx-accent` | Warm gold accent (`#c4a574`) |
| `--mdx-border` | Borders and dividers |

Typography:

- **Sans:** Inter (`--font-inter`)
- **Serif / display:** Instrument Serif (`--font-instrument-serif`)
- **Mono:** Geist Mono (`--font-geist-mono`)

Use `lib/design-tokens.ts` when you need token values in JavaScript (e.g. Framer Motion). Use `lib/motion.ts` for shared animation variants and easing.

## Pricing Tiers

| Plan | Monthly | Annual (20% off) |
|------|---------|------------------|
| Hobby | $15 | $12 |
| Creator | $35 | $28 |
| Label | $80 | $64 |

Tier data lives in `components/ui/pricing-section.tsx`.

## Hero Video Assets

The landing hero uses optimized background video in `public/videos/`:

| File | Size (approx.) | Purpose |
|------|----------------|---------|
| `hero-bg.webm` | ~1.3 MB | Primary format (smaller) |
| `hero-bg.mp4` | ~1.7 MB | Fallback for Safari / older browsers |
| `hero-bg-poster.jpg` | ~250 KB | Instant placeholder while video loads |

The original source (`hero-sample-video.mp4`, ~52 MB) is gitignored. Re-encode after replacing the source:

```bash
cd public/videos
ffmpeg -y -i hero-sample-video.mp4 -an -vf "scale=1280:-2" -c:v libx264 -crf 30 -preset medium -movflags +faststart hero-bg.mp4
ffmpeg -y -i hero-sample-video.mp4 -an -vf "scale=1280:-2" -c:v libvpx-vp9 -crf 35 -b:v 0 -row-mt 1 hero-bg.webm
ffmpeg -y -i hero-sample-video.mp4 -ss 00:00:01 -vframes 1 -q:v 3 hero-bg-poster.jpg
```

The hero defers video download until after first paint and shows the poster immediately.

## Adding Components

Follow the existing shadcn-style pattern:

1. Place reusable primitives in `components/ui/`
2. Use `cn()` from `@/lib/utils` for conditional classes
3. Prefer Melodex tokens (`bg-mdx-bg`, `text-mdx-fg`, etc.) over hardcoded colors
4. Mark client components with `"use client"` when using hooks, state, or Framer Motion

## Notes

- Dodo live billing on Vercel Production needs `DODO_PAYMENTS_ENVIRONMENT=live_mode`, the Live API key, the Live webhook secret, and live `DODO_PRODUCT_*` ids together. The Live webhook URL is `https://melodexstudio.com/api/webhooks/dodo`. See `.env.example`.
- This project targets **Next.js 16** with breaking changes from earlier versions. See `AGENTS.md` for guidance when working with Next APIs.
- Footer links (`/privacy`, `/terms`, `/contact`) are placeholders for future routes.
- Download buttons are presentational; wire them to release URLs or an API when builds are available.

## License

Private — part of the Melodex monorepo.
