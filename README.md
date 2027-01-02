# Lab Cobra Grande Website

Web platform for a cultural collective called "Lab Cobra Grande" to manage and publish recurring/sporadic classes, cultural events (with user registration), and a public digital library.

Built with a focus on **near-zero operating costs**, **internal admin management**, **public-repository safety**, and a clean separation of concerns to ease a future **React Native (Expo)** mobile app port.

---

## Design (Penpot)

- Prototype / UI reference: [Penpot Viewer](https://design.penpot.app/?screen=viewer&file-id=542abcb8-15f9-80f7-8008-e59c419ec9c0&page-id=542abcb8-15f9-80f7-8008-e59c419ec9c1&section=interactions&frame-id=bec6b0bc-4739-806e-8008-e64262394b6d&index=0&share-id=ac3e4742-1b8d-41c9-9fce-b5e6ef559edb)

---

## Architecture Overview

- **Frontend:** React + Vite + TypeScript + Tailwind CSS _(SPA)_
- **Auth & Database:** Supabase (PostgreSQL + Row Level Security + Google OAuth)
- **Digital Library Storage:** Google Drive (public read-only folder) — Supabase stores only metadata, lightweight cover images, and direct-download links to stay within the free tier.
- **Hosting:** Cloudflare Pages or Vercel (free tier, auto-deploy via GitHub)
- **Keep-Alive:** GitHub Actions scheduled workflow (prevents Supabase free-tier 7-day inactivity pause)

### Why React + Supabase?

Separating data-fetching, types, validation, and hooks from the UI layer allows future code reuse with **React Native / Expo** (only the UI views need to be rewritten; services, types, and Supabase logic stay intact).

---

## Digital Library Storage (Google Drive)

- PDFs are hosted in a public **read-only** Google Drive folder (_"Anyone with the link can view/download"_).
- The database (`books.file_url`) stores only the file URL.
- In `bookService.ts`, convert standard Google Drive share links into direct download links:

```ts
export function toDriveDirectDownloadUrl(shareUrl: string): string {
  const match = shareUrl.match(/\/d\/([a-zA-Z0-9_-]+)/);
  return match
    ? `[https://drive.google.com/uc?export=download&id=$](https://drive.google.com/uc?export=download&id=$){match[1]}`
    : shareUrl;
}
```

---

## Repository Structure

```text
├── .github/
│   └── workflows/
│       └── supabase-keepalive.yml   # Pings Supabase every 3 days
├── public/
├── src/
│   ├── components/                  # Reusable UI components
│   ├── hooks/                       # Custom hooks (useAuth, useActivities, etc.)
│   ├── lib/
│   │   └── supabase.ts              # Supabase client instance
│   ├── pages/
│   │   ├── Home.tsx
│   │   ├── Classes.tsx
│   │   ├── Events.tsx
│   │   ├── Library.tsx
│   │   └── admin/                   # Protected internal admin panel (/admin)
│   ├── services/                    # Pure API/DB calls (reusable for React Native)
│   │   ├── authService.ts
│   │   ├── activityService.ts
│   │   ├── registrationService.ts
│   │   └── bookService.ts
│   ├── types/                       # Shared TypeScript interfaces
│   └── main.tsx
├── supabase/
│   └── migrations/                  # SQL schema & RLS policies (versioned)
├── .env.example                     # Safe template for environment variables
├── .gitignore
└── README.md
```

---

## Database Schema (PostgreSQL / Supabase)

The schema lives in `supabase/migrations/` as three ordered Supabase CLI migrations: tables (`…_initial_schema.sql`), functions and triggers (`…_initial_schema_functions.sql`), grants and policies (`…_initial_schema_policies.sql`). To create the Supabase project, apply the migrations and configure Google OAuth, see [docs/supabase-setup.md](docs/supabase-setup.md).

Enumerations are `text` + `check` constraints (not Postgres enum types), so they are easy to migrate.

1. **`profiles`** (linked to `auth.users`, created by a trigger on signup)
   - `id` (uuid, PK, references `auth.users.id`, `on delete cascade`)
   - `full_name` (text, from Google `full_name` or `name` metadata)
   - `email` (text)
   - `role` (text: `'user'` | `'admin'`, default `'user'`)
   - `created_at` (timestamptz, default `now()`)

2. **`activities`** _(unified table for classes & events)_
   - `id` (uuid, PK)
   - `kind` (text: `'class'` | `'event'`)
   - `schedule_type` (text: `'fixed'` | `'sporadic'`)
   - `title` (text)
   - `description` (text, nullable)
   - `location` (text, nullable)
   - `schedule_text` (text, required and non-blank for `fixed`, e.g. "Tuesdays, 7 pm")
   - `starts_at` (timestamptz, required for `sporadic`)
   - `ends_at` (timestamptz, nullable, `>= starts_at`)
   - `max_slots` (int, nullable, `> 0`; null = unlimited)
   - `cover_url` (text, nullable)
   - `is_published` (boolean, default true)
   - `created_at` (timestamptz, default `now()`)

3. **`registrations`**
   - `id` (uuid, PK)
   - `user_id` (uuid, FK -> `profiles.id`, `on delete cascade`)
   - `activity_id` (uuid, FK -> `activities.id`, `on delete cascade`)
   - `status` (text: `'confirmed'` | `'waitlist'`, always set by the database)
   - `created_at` (timestamptz, default `now()`)
   - _Unique constraint on `(user_id, activity_id)`; index on `(activity_id, status, created_at)`_
   - _Cancelling a registration is a `DELETE` (there is no `'cancelled'` status)._

4. **`books`** _(public digital library)_
   - `id` (uuid, PK)
   - `title` (text)
   - `author` (text, nullable)
   - `category` (text, nullable)
   - `cover_url` (text, nullable)
   - `file_url` (text, required — Google Drive direct download link)
   - `created_at` (timestamptz, default `now()`)

---

## Security & Public Repository Rules

Since this repository is **public**:

- **Never commit `.env`, `.env.local`, or secret keys.** Only commit `.env.example`.
- **Allowed on client:** `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
- **Strictly forbidden on client/repo:** `SUPABASE_SERVICE_ROLE_KEY`, Google OAuth `Client Secret`, or any private credentials.
- **Row Level Security (RLS) must be enabled on ALL tables:**
  - Admin checks use `public.is_admin()` (`security definer`), which reads `profiles.role` without recursing into `profiles` policies.
  - `activities`: anon and users `SELECT` only `is_published = true` rows; admins `SELECT` all; `INSERT/UPDATE/DELETE` only for admins.
  - `books`: public `SELECT` (anon included); `INSERT/UPDATE/DELETE` only for admins.
  - `registrations`: authenticated users `INSERT` only their own row (`user_id = auth.uid()`), only for a published activity, once per activity; `SELECT` and `DELETE` only their own rows; admins `SELECT` all. Nobody can `UPDATE` a registration (no policy, no grant). Anon has no access.
  - Registration `status` is set by a trigger: `confirmed` while confirmed rows < `max_slots` (always when null), otherwise `waitlist`; any client-sent value is ignored. Deleting a `confirmed` row promotes the oldest `waitlist` row. Changing `max_slots` does not rebalance existing rows.
  - `profiles`: anon has no access; `authenticated` has only `SELECT` and `UPDATE (full_name)` column grants (no `INSERT/DELETE`, so `role` cannot be changed by clients); users read/update only their own row; admins read all.

---

## Supabase Keep-Alive Cron Job

To prevent the Supabase free-tier project from pausing after 7 days of inactivity, add `.github/workflows/supabase-keepalive.yml`:

```yaml
name: Supabase Keep-Alive

on:
  schedule:
    - cron: "0 12 */3 * *" # Runs every 3 days at 12:00 UTC
  workflow_dispatch:

jobs:
  ping:
    runs-on: ubuntu-latest
    steps:
      - name: Ping Supabase REST API
        run: |
          curl -fsS -o /dev/null \
            -H "apikey: ${{ secrets.SUPABASE_ANON_KEY }}" \
            -H "Authorization: Bearer ${{ secrets.SUPABASE_ANON_KEY }}" \
            "${{ secrets.SUPABASE_URL }}/rest/v1/books?select=id&limit=1"
```

Configure `SUPABASE_URL` and `SUPABASE_ANON_KEY` under **GitHub Repository Settings > Secrets and variables > Actions**.

---

## Environment Variables (`.env.example`)

```env
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
```

---

## Implementation Roadmap (Suggested Issues)

1. **Setup & Tooling:** Initialize Vite + React + TypeScript + Tailwind, configure `.gitignore` and `.env.example`.
2. **Supabase Setup:** Create project, configure Google OAuth provider, write initial SQL migration + RLS policies.
3. **Auth Module:** Implement `supabase.ts`, `authService.ts`, and `useAuth` hook with Google login/logout.
4. **Public Digital Library:** Implement `bookService.ts` (including Drive URL converter) and `/library` page (no login required, direct download links).
5. **Classes & Events Listings:** Implement `activityService.ts` and public listing pages (`/classes`, `/events`).
6. **User Registrations:** Implement `registrationService.ts` and register/cancel flows (requires Google login).
7. **Internal Admin Panel (`/admin`):** Role-protected routes for CRUD on classes, events, books, and viewing/exporting registration lists (CSV).
8. **Automation & Deploy:** Add GitHub Actions keep-alive workflow, deploy to Cloudflare Pages / Vercel, and configure custom domain.

---

## Local Development

Requires **Node 22** (`nvm use` reads `.nvmrc`) and npm.

```bash
npm ci
# Only needed once Supabase is wired in (Auth item): copy and fill in your credentials
cp .env.example .env
```

Supabase project, migrations and Google OAuth setup: [docs/supabase-setup.md](docs/supabase-setup.md).

```bash
npm run dev                      # Start the Vite dev server
npm run lint                     # ESLint (0 warnings) + Prettier check
npm run format                   # Format every file with Prettier
npm run typecheck                # Type-check app, config, visual specs and DB tests
npm test                         # Vitest unit tests with coverage (80% thresholds) + offline PGlite DB tests
npx playwright install chromium  # Once: download the browser for visual specs
npm run test:visual              # Playwright visual specs (screenshots in visual-results/)
npm run build                    # Type-check and build to dist/
```

### Internationalization (i18n)

- All UI text lives in `src/i18n/locales/pt-BR.ts`. Plain text in JSX fails `npm run lint`, and an unknown `t()` key fails `npm run typecheck`.
- To add a language, create `src/i18n/locales/<lang>.ts` with the same shape as `ptBR` and register it in `resources` in `src/i18n/index.ts`.
- Admin-entered content (titles, descriptions, books) is data and is not translated.
