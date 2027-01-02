import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  asAnon,
  asUser,
  createAdmin,
  createTestDb,
  createUser,
  type Tx,
} from "./helpers/db";
import { insertActivity, insertBook } from "./helpers/fixtures";

type Table = "activities" | "books";

const INSERT_SQL: Record<Table, string> = {
  activities:
    "insert into public.activities (kind, schedule_type, title, schedule_text) values ('event', 'fixed', 'Nova', 'Sábados') returning id",
  books:
    "insert into public.books (title, file_url) values ('Novo', 'https://example.test/novo.pdf') returning id",
};

let db: PGlite;
let userId: string;
let adminId: string;
let publishedId: string;
let unpublishedId: string;
let bookId: string;

beforeAll(async () => {
  db = await createTestDb();
  userId = await createUser(db);
  adminId = await createAdmin(db);
  publishedId = await insertActivity(db, { title: "Publicada" });
  unpublishedId = await insertActivity(db, {
    title: "Rascunho",
    is_published: false,
  });
  bookId = await insertBook(db, { title: "Original" });
});

afterAll(async () => {
  await db.close();
});

async function activityIds(tx: Tx): Promise<string[]> {
  const result = await tx.query<{ id: string }>(
    "select id from public.activities order by title",
  );
  return result.rows.map((r) => r.id);
}

async function titleOf(table: Table, id: string): Promise<string | undefined> {
  const result = await db.query<{ title: string }>(
    `select title from public.${table} where id = $1`,
    [id],
  );
  return result.rows[0]?.title;
}

function targetOf(table: Table): string {
  return table === "activities" ? publishedId : bookId;
}

describe("activity visibility", () => {
  it("shows only published activities to anon", async () => {
    expect(await asAnon(db, activityIds)).toEqual([publishedId]);
  });

  it("shows only published activities to users", async () => {
    expect(await asUser(db, userId, activityIds)).toEqual([publishedId]);
  });

  it("shows unpublished activities to admins", async () => {
    expect(await asUser(db, adminId, activityIds)).toEqual([
      publishedId,
      unpublishedId,
    ]);
  });
});

describe("book visibility", () => {
  const bookIds = async (tx: Tx) => {
    const result = await tx.query<{ id: string }>(
      "select id from public.books",
    );
    return result.rows.map((r) => r.id);
  };

  it("lets anon read books", async () => {
    expect(await asAnon(db, bookIds)).toEqual([bookId]);
  });

  it("lets users read books", async () => {
    expect(await asUser(db, userId, bookIds)).toEqual([bookId]);
  });
});

describe.each<Table>(["activities", "books"])("%s writes", (table) => {
  it("rejects inserts by users", async () => {
    await expect(
      asUser(db, userId, (tx) => tx.query(INSERT_SQL[table])),
    ).rejects.toThrow(/row-level security/);
  });

  it("rejects inserts by anon", async () => {
    await expect(
      asAnon(db, (tx) => tx.query(INSERT_SQL[table])),
    ).rejects.toThrow(/row-level security|permission denied/);
  });

  it("ignores updates and deletes by users and anon", async () => {
    const id = targetOf(table);
    const update = (tx: Tx) =>
      tx.query(`update public.${table} set title = 'Hack' where id = $1`, [id]);
    const remove = (tx: Tx) =>
      tx.query(`delete from public.${table} where id = $1`, [id]);

    for (const run of [update, remove]) {
      expect((await asUser(db, userId, run)).affectedRows).toBe(0);
      expect((await asAnon(db, run)).affectedRows).toBe(0);
    }
    expect(await titleOf(table, id)).not.toBe("Hack");
    expect(await titleOf(table, id)).toBeDefined();
  });

  it("lets admins insert, update and delete", async () => {
    const inserted = await asUser(db, adminId, (tx) =>
      tx.query<{ id: string }>(INSERT_SQL[table]),
    );
    const id = inserted.rows[0].id;

    const updated = await asUser(db, adminId, (tx) =>
      tx.query(`update public.${table} set title = 'Editado' where id = $1`, [
        id,
      ]),
    );
    expect(updated.affectedRows).toBe(1);
    expect(await titleOf(table, id)).toBe("Editado");

    const deleted = await asUser(db, adminId, (tx) =>
      tx.query(`delete from public.${table} where id = $1`, [id]),
    );
    expect(deleted.affectedRows).toBe(1);
    expect(await titleOf(table, id)).toBeUndefined();
  });
});
