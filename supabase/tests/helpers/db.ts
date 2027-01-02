import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { PGlite, type Transaction } from "@electric-sql/pglite";

export type Tx = Transaction;

type ClientRole = "anon" | "authenticated";

const STUB_URL = new URL("./supabase-stub.sql", import.meta.url);
const MIGRATIONS_DIR = fileURLToPath(
  new URL("../../migrations/", import.meta.url),
);

let userCounter = 0;

async function applyMigrations(db: PGlite): Promise<void> {
  const files = (await readdir(MIGRATIONS_DIR))
    .filter((name) => name.endsWith(".sql"))
    .sort();

  for (const name of files) {
    const sql = await readFile(`${MIGRATIONS_DIR}${name}`, "utf8");
    try {
      await db.transaction((tx) => tx.exec(sql));
    } catch (err) {
      throw new Error(`Migration ${name} failed: ${(err as Error).message}`);
    }
  }
}

/** Fresh in-memory database with the Supabase stub and every migration applied. */
export async function createTestDb(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(await readFile(STUB_URL, "utf8"));
  await applyMigrations(db);
  return db;
}

/** Inserts an auth user (as superuser), which fires the profile trigger. */
export async function createUser(
  db: PGlite,
  opts: { email?: string; meta?: Record<string, unknown> } = {},
): Promise<string> {
  userCounter += 1;
  const email = opts.email ?? `user-${userCounter}@example.test`;
  const result = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2::jsonb) returning id",
    [email, JSON.stringify(opts.meta ?? {})],
  );
  return result.rows[0].id;
}

export async function createAdmin(
  db: PGlite,
  opts: { email?: string } = {},
): Promise<string> {
  const id = await createUser(db, opts);
  await db.query("update public.profiles set role = 'admin' where id = $1", [
    id,
  ]);
  return id;
}

// Role and claim are transaction-local, so they reset on commit or rollback.
function actAs<T>(
  db: PGlite,
  role: ClientRole,
  userId: string | null,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [
      userId ?? "",
    ]);
    await tx.exec(`set local role ${role}`);
    return fn(tx);
  });
}

export function asAnon<T>(db: PGlite, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return actAs(db, "anon", null, fn);
}

/** Acts as an authenticated user; pass an admin id to act as an admin. */
export function asUser<T>(
  db: PGlite,
  userId: string,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  return actAs(db, "authenticated", userId, fn);
}
