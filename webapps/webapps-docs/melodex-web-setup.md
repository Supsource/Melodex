# Melodex Web — Product Setup

Marketing site and authenticated product shell for **Melodex Studio** — an AI-native composition environment for music production. Built with Next.js, TypeScript, Tailwind CSS, and Supabase auth.

---

## Table of Contents

1. [Repository access](#repository-access)
2. [Clone the monorepo](#clone-the-monorepo)
3. [Install dependencies](#install-dependencies)
4. [Environment variables](#environment-variables)
5. [Supabase configuration](#supabase-configuration)
6. [Run locally](#run-locally)
7. [Deploy to Vercel](#deploy-to-vercel)
8. [Pages and routes](#pages-and-routes)
9. [Tech stack](#tech-stack)
10. [Project structure](#project-structure)
11. [Design system](#design-system)
12. [Pricing tiers](#pricing-tiers)
13. [Hero video assets](#hero-video-assets)
14. [Adding components](#adding-components)
15. [Notes](#notes)

---

## Repository access

The Melodex monorepo is **private**. You need GitHub access before you can clone it.

- If you do not have access, contact someone on the team to be added to the repository.
- Once you have access, use either method in the next section to clone.

---

## Clone the monorepo

**Option A — GitHub UI**

1. Open [https://github.com/Supsource/Melodex](https://github.com/Supsource/Melodex)
2. Click **Code** → copy the HTTPS or SSH URL
3. Clone in your terminal:

```bash
git clone https://github.com/Supsource/Melodex.git
cd Melodex
```

**Option B — Terminal one-liner**

```bash
git clone https://github.com/Supsource/Melodex.git
cd Melodex
```

The web app lives at `webapps/melodex-web/` inside the monorepo.

---

## Install dependencies

### Prerequisites

- **Node.js 20+**
- **npm** (or pnpm / yarn / bun)

### Install

From the monorepo root:

```bash
cd webapps/melodex-web
npm install
```

---

## Environment variables

Copy the example file and fill in your values:

```bash
cd webapps/melodex-web
cp .env.example .env
```

Example `.env` (see `webapps/melodex-web/.env.example`):

```env
# Supabase (Next.js reads NEXT_PUBLIC_*; VITE_* also supported for compatibility)
NEXT_PUBLIC_SUPABASE_URL=paste_your_supabase_url_here
NEXT_PUBLIC_SUPABASE_ANON_KEY=paste_your_supabase_anon_key_here

# Optional: local site URL for auth helpers
NEXT_PUBLIC_SITE_URL=http://localhost:3000

# Legacy aliases (optional)
VITE_SUPABASE_URL=paste_your_supabase_url_here
VITE_SUPABASE_ANON_KEY=paste_your_supabase_anon_key_here
```

| Variable | Required | Description |
|----------|----------|-------------|
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Supabase project URL (from **Project Settings → API**) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Supabase anonymous (public) key |
| `NEXT_PUBLIC_SITE_URL` | No | Override site URL for auth helpers; use `http://localhost:3000` locally |
| `VITE_SUPABASE_URL` | No | Legacy alias for `NEXT_PUBLIC_SUPABASE_URL` |
| `VITE_SUPABASE_ANON_KEY` | No | Legacy alias for `NEXT_PUBLIC_SUPABASE_ANON_KEY` |

Where to find Supabase values:

1. Open your project in the [Supabase dashboard](https://supabase.com/dashboard)
2. Go to **Project Settings → API**
3. Copy **Project URL** and **anon public** key

> `.env` is gitignored. **Do not commit secrets.**

Restart the dev server after changing `.env`:

```bash
npm run dev
```

---

## Supabase configuration

Auth (Google OAuth and email/password) requires correct URL settings in Supabase.

Go to **Authentication → URL Configuration** in the Supabase dashboard:

| Setting | Value |
|---------|-------|
| **Site URL** | `localhost:3000` |
| **Redirect URLs** | `https://melodex-web.vercel.app/auth/callback` |
| **Redirect URLs** (local dev) | `http://localhost:3000/auth/callback` |

Important:

- OAuth must return to **`/auth/callback`**, not `/app`.
- `http://localhost:3000/app` alone is **not** enough for local Google sign-in.
- Keep the production Site URL even when developing locally; add localhost only under **Redirect URLs**.

For local development, also set in `.env`:

```env
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

The login page shows a local dev hint when running on `localhost` as a reminder to add the redirect URL.

### Enable Google OAuth (optional)

1. Supabase dashboard → **Authentication → Providers → Google**
2. Enable Google and add your OAuth client ID and secret from Google Cloud Console
3. Ensure the Google OAuth redirect URI includes your Supabase auth callback URL

---

## Run locally

```bash
cd webapps/melodex-web
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Other commands

| Command | Description |
|---------|-------------|
| `npm run build` | Production build |
| `npm start` | Serve production build |
| `npm run lint` | Run ESLint |

---

## Deploy to Vercel

1. Connect the `Melodex` repo (or `webapps/melodex-web` as root directory) to Vercel
2. Add these **required** environment variables in the Vercel project settings (**Production**, not Preview-only):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - Billing (must switch as a set when leaving Dodo test mode):
     - `DODO_PAYMENTS_API_KEY` — Live secret key from Dodo Business → API
     - `DODO_PAYMENTS_ENVIRONMENT` — `live_mode` (`live` and `production` also work)
     - `DODO_PAYMENTS_WEBHOOK_KEY` — signing secret from the **Live** webhook
     - `DODO_PRODUCT_HOBBY_MONTHLY`, `DODO_PRODUCT_CREATOR_MONTHLY`, `DODO_PRODUCT_PRODUCER_MONTHLY` — Live product ids. `DODO_PRODUCT_LABEL_MONTHLY` is a legacy alias for Producer.
3. In **Dodo Live** (not test), point a webhook at `https://melodexstudio.com/api/webhooks/dodo`
4. Redeploy after adding or changing env vars. Live product ids with a test API key return `422 Product … does not exist`.

Confirm Supabase redirect URLs include `https://melodex-web.vercel.app/auth/callback`.

---

## Pages and routes

| Route | Description |
|-------|-------------|
| `/` | Landing page with animated hero and site footer |
| `/pricing` | Hobby, Creator, and Label plans with monthly/annual billing toggle |
| `/download` | Platform downloads for macOS, Windows, and Linux |
| `/login` | Sign in / sign up with Google OAuth or email |
| `/auth/callback` | OAuth callback handler (not a user-facing page) |
| `/app` | Authenticated dashboard (requires login) |
| `/app/account` | Profile and account details |
| `/app/pricing` | Plan management and upgrades |
| `/app/usages` | Usage limits and consumption |

Marketing routes live under `app/(marketing)/`. The authenticated product shell lives under `app/(product)/app/`.

---

## Tech stack

| Layer | Choice |
|-------|--------|
| Framework | [Next.js 16](https://nextjs.org) (App Router) |
| Language | TypeScript |
| Styling | Tailwind CSS v4 with custom Melodex design tokens |
| UI | shadcn-style primitives (`Button`, `Separator`) on Radix UI |
| Animation | Framer Motion |
| Icons | Lucide React, `@aliimam/logos`, inline SVGs (Windows, Linux) |
| Auth | Supabase (`@supabase/ssr`, `@supabase/supabase-js`) |

---

## Project structure

```
webapps/melodex-web/
├── app/
│   ├── layout.tsx              # Root layout, fonts, global metadata
│   ├── globals.css             # Design tokens + Tailwind theme
│   ├── (marketing)/            # Public pages (navbar + footer)
│   │   ├── page.tsx            # Home
│   │   ├── pricing/page.tsx
│   │   ├── download/page.tsx
│   │   └── login/page.tsx
│   ├── (product)/app/          # Authenticated product shell
│   │   ├── layout.tsx          # Auth guard + product navbar
│   │   ├── page.tsx            # Dashboard
│   │   ├── account/page.tsx
│   │   ├── pricing/page.tsx
│   │   └── usages/page.tsx
│   └── auth/callback/route.ts  # OAuth callback
├── components/
│   ├── landing/                # Hero, navbar, footer
│   ├── auth/                   # Login form, auth button
│   ├── product/                # Product navbar, shared UI
│   └── ui/                     # Reusable primitives
├── lib/
│   ├── auth-url.ts             # OAuth callback URL builder
│   ├── design-tokens.ts        # Typed token references for JS/TS
│   ├── motion.ts               # Shared Framer Motion presets
│   ├── utils.ts                # cn() helper (clsx + tailwind-merge)
│   └── supabase/               # Client, server, middleware helpers
├── middleware.ts               # Session refresh, /app protection
└── public/                     # Static assets (videos, icons)
```

Path alias: `@/*` maps to the project root (see `tsconfig.json`).

---

## Design system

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

---

## Pricing tiers

| Plan | Monthly | Annual (20% off) |
|------|---------|------------------|
| Hobby | $15 | $12 |
| Creator | $35 | $28 |
| Label | $80 | $64 |

Tier data lives in `components/ui/pricing-section.tsx`.

---

## Hero video assets

The landing hero uses optimized background video in `public/videos/`:

| File | Size (approx.) | Purpose |
|------|----------------|---------|
| `hero-bg.webm` | ~1.3 MB | Primary format (smaller) |
| `hero-bg.mp4` | ~1.7 MB | Fallback for Safari / older browsers |
| `hero-bg-poster.jpg` | ~250 KB | Instant placeholder while video loads |

The original source (`hero-sample-video.mp4`, ~52 MB) is gitignored. Re-encode after replacing the source:

```bash
cd webapps/melodex-web/public/videos
ffmpeg -y -i hero-sample-video.mp4 -an -vf "scale=1280:-2" -c:v libx264 -crf 30 -preset medium -movflags +faststart hero-bg.mp4
ffmpeg -y -i hero-sample-video.mp4 -an -vf "scale=1280:-2" -c:v libvpx-vp9 -crf 35 -b:v 0 -row-mt 1 hero-bg.webm
ffmpeg -y -i hero-sample-video.mp4 -ss 00:00:01 -vframes 1 -q:v 3 hero-bg-poster.jpg
```

The hero defers video download until after first paint and shows the poster immediately.

---

## Adding components

Follow the existing shadcn-style pattern:

1. Place reusable primitives in `components/ui/`
2. Use `cn()` from `@/lib/utils` for conditional classes
3. Prefer Melodex tokens (`bg-mdx-bg`, `text-mdx-fg`, etc.) over hardcoded colors
4. Mark client components with `"use client"` when using hooks, state, or Framer Motion

---

## Notes

- This project targets **Next.js 16** with breaking changes from earlier versions. See `webapps/melodex-web/AGENTS.md` for guidance when working with Next APIs.
- Footer links (`/privacy`, `/terms`, `/contact`) are placeholders for future routes.
- Download buttons are presentational; wire them to release URLs or an API when builds are available.
- Usage and plan data on `/app/usages` and `/app/pricing` are currently UI placeholders — not yet backed by Supabase or Stripe.

---

## Quick start checklist

- [ ] GitHub access to [Supsource/Melodex](https://github.com/Supsource/Melodex)
- [ ] Clone repo and `cd webapps/melodex-web`
- [ ] `npm install`
- [ ] `cp .env.example .env` and fill in Supabase URL + anon key
- [ ] Add `http://localhost:3000/auth/callback` to Supabase Redirect URLs
- [ ] `npm run dev` → open [http://localhost:3000](http://localhost:3000)
- [ ] Test login at `/login` and confirm redirect to `/app`

---

## License

Private — part of the Melodex monorepo.
