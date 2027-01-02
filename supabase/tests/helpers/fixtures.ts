import type { PGlite } from "@electric-sql/pglite";

type ActivityInput = {
  kind: string;
  schedule_type: string;
  title: string;
  schedule_text: string | null;
  starts_at: string | null;
  ends_at: string | null;
  max_slots: number | null;
  is_published: boolean;
};

type BookInput = {
  title: string;
  author: string | null;
  file_url: string;
};

const ACTIVITY_DEFAULTS: ActivityInput = {
  kind: "class",
  schedule_type: "fixed",
  title: "Aula teste",
  schedule_text: "Terças, 19h",
  starts_at: null,
  ends_at: null,
  max_slots: null,
  is_published: true,
};

const BOOK_DEFAULTS: BookInput = {
  title: "Livro teste",
  author: null,
  file_url: "https://example.test/book.pdf",
};

// Column names come from the typed keys above, never from user input.
async function insertRow(
  db: PGlite,
  table: "activities" | "books",
  row: Record<string, unknown>,
): Promise<string> {
  const columns = Object.keys(row);
  const placeholders = columns.map((_, i) => `$${i + 1}`);
  const result = await db.query<{ id: string }>(
    `insert into public.${table} (${columns.join(", ")}) values (${placeholders.join(", ")}) returning id`,
    Object.values(row),
  );
  return result.rows[0].id;
}

/** Inserts a valid activity as superuser (bypasses RLS). */
export function insertActivity(
  db: PGlite,
  overrides: Partial<ActivityInput> = {},
): Promise<string> {
  return insertRow(db, "activities", { ...ACTIVITY_DEFAULTS, ...overrides });
}

/** Inserts a valid book as superuser (bypasses RLS). */
export function insertBook(
  db: PGlite,
  overrides: Partial<BookInput> = {},
): Promise<string> {
  return insertRow(db, "books", { ...BOOK_DEFAULTS, ...overrides });
}
