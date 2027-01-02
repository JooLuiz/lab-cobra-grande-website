# Supabase setup (manual steps)

These steps need a person with access to the Supabase and Google Cloud accounts. The automated flow does not perform them. Use placeholders such as `<project-ref>` with your own values and never commit real keys.

> **Never commit** `.env`, `.env.local`, the Supabase **service-role key** or the Google OAuth **client secret**. Only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` may reach the client.

## 1. Create the Supabase project and local `.env`

1. Create a project at [supabase.com](https://supabase.com) (free tier).
2. In **Project Settings > API**, copy the **Project URL** and the **anon public** key.
3. Locally, create `.env` from the template and fill in both values:

   ```bash
   cp .env.example .env
   ```

   ```env
   VITE_SUPABASE_URL=https://<project-ref>.supabase.co
   VITE_SUPABASE_ANON_KEY=<anon-key>
   ```

`.env` is ignored by git. Do not use the service-role key anywhere in this repository.

## 2. Apply the migrations

The schema is split into three ordered files in `supabase/migrations/`:

1. `20261231000000_initial_schema.sql` (tables, constraints, index, RLS enabled)
2. `20261231000100_initial_schema_functions.sql` (helper functions and triggers)
3. `20261231000200_initial_schema_policies.sql` (grants and RLS policies)

**Option A: Supabase CLI**

```bash
npx supabase login
npx supabase link --project-ref <project-ref>
npx supabase db push --remote
```

- `<project-ref>` is the subdomain of the Project URL (`https://<project-ref>.supabase.co`).
- `link` asks for the database password (the `postgres` password set at project creation; reset it in **Project Settings > Database** if needed).
- Without `--remote`, `db push` targets the local Docker stack instead of the linked project.
- `supabase/config.jsonc` is already committed (no secrets). The CLI keeps the link state in `supabase/.temp/`, which is git-ignored.

**Option B: SQL editor**

In **SQL Editor**, run each file in the order above, one file per run.

## 3. Configure Google OAuth

1. In the [Google Cloud Console](https://console.cloud.google.com/), create an **OAuth client ID** of type **Web application**.
2. Add the authorized redirect URI:

   ```text
   https://<project-ref>.supabase.co/auth/v1/callback
   ```

3. In Supabase, open **Authentication > Providers > Google**, enable it and paste the client ID and client secret. The secret stays in Supabase only; never put it in the repository.
4. In **Authentication > URL Configuration**, set the **Site URL** and add every site URL to the redirect allow-list, for example `http://localhost:5173` for local development and the production URL once it exists.
5. In **Authentication > Providers**, disable the **Email** provider (the site signs in with Google only). If you keep it, leave **Confirm email** enabled.

## 4. Promote the first admin

After the first admin has signed in with Google once (which creates their `profiles` row), run in the **SQL Editor**:

```sql
update public.profiles set role = 'admin' where email = '…';
```

Check that the statement updated exactly 1 row.

Clients cannot change `role`; only the project owner can, through the SQL editor.

## 5. Keep-alive repository secrets (later)

For the keep-alive workflow (Automation & deploy item), add these under **GitHub repository Settings > Secrets and variables > Actions**:

- `SUPABASE_URL`: the Project URL
- `SUPABASE_ANON_KEY`: the anon public key

## Running the database tests

`npm test` also runs the DB tests in `supabase/tests/`. They apply every migration to an in-process Postgres ([PGlite](https://pglite.dev)) with a test-only stub of the Supabase `auth` schema and roles (`supabase/tests/helpers/supabase-stub.sql`). They need no Supabase project, Docker, network or credentials.
