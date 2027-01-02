import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asAnon, createTestDb, createUser } from "./helpers/db";
import { insertActivity } from "./helpers/fixtures";

const TABLES = ["activities", "books", "profiles", "registrations"];

const EXPECTED_COLUMNS: Record<string, string[]> = {
  profiles: ["created_at", "email", "full_name", "id", "role"],
  activities: [
    "cover_url",
    "created_at",
    "description",
    "ends_at",
    "id",
    "is_published",
    "kind",
    "location",
    "max_slots",
    "schedule_text",
    "schedule_type",
    "starts_at",
    "title",
  ],
  registrations: ["activity_id", "created_at", "id", "status", "user_id"],
  books: [
    "author",
    "category",
    "cover_url",
    "created_at",
    "file_url",
    "id",
    "title",
  ],
};

const DEFINER_FUNCTIONS = [
  "handle_new_user",
  "is_admin",
  "promote_waitlist",
  "set_registration_status",
];

let db: PGlite;

beforeAll(async () => {
  db = await createTestDb();
});

afterAll(async () => {
  await db.close();
});

async function columnsOf(table: string) {
  const result = await db.query<{
    column_name: string;
    is_nullable: string;
    column_default: string | null;
  }>(
    `select column_name, is_nullable, column_default
     from information_schema.columns
     where table_schema = 'public' and table_name = $1
     order by column_name`,
    [table],
  );
  return result.rows;
}

describe("tables and columns", () => {
  it.each(TABLES)("%s has exactly the expected columns", async (table) => {
    const columns = await columnsOf(table);
    expect(columns.map((c) => c.column_name)).toEqual(EXPECTED_COLUMNS[table]);
  });

  it("makes max_slots nullable and sets column defaults", async () => {
    const activities = await columnsOf("activities");
    const byName = Object.fromEntries(
      activities.map((c) => [c.column_name, c]),
    );
    expect(byName.max_slots.is_nullable).toBe("YES");
    expect(byName.is_published.column_default).toBe("true");

    const profiles = await columnsOf("profiles");
    const role = profiles.find((c) => c.column_name === "role");
    expect(role?.column_default).toMatch(/'user'/);
  });

  it("uses no Postgres enum types", async () => {
    const result = await db.query(
      `select t.typname from pg_type t
       join pg_namespace n on n.oid = t.typnamespace
       where n.nspname = 'public' and t.typtype = 'e'`,
    );
    expect(result.rows).toHaveLength(0);
  });

  it("indexes registrations by (activity_id, status, created_at)", async () => {
    const result = await db.query<{ indexdef: string }>(
      `select indexdef from pg_indexes
       where schemaname = 'public'
         and indexname = 'registrations_activity_status_created_idx'`,
    );
    expect(result.rows[0]?.indexdef).toContain(
      "(activity_id, status, created_at)",
    );
  });
});

describe("check constraints", () => {
  it.each([
    [{ kind: "course" }, "activities_kind_check"],
    [{ schedule_type: "weekly" }, "activities_schedule_type_check"],
    [{ schedule_text: null }, "activities_fixed_schedule_check"],
    [{ schedule_text: "  " }, "activities_fixed_schedule_check"],
    [
      { schedule_type: "sporadic", schedule_text: null },
      "activities_sporadic_schedule_check",
    ],
    [
      {
        starts_at: "2027-01-02T10:00:00Z",
        ends_at: "2027-01-02T09:00:00Z",
      },
      "activities_ends_after_starts_check",
    ],
    [{ max_slots: 0 }, "activities_max_slots_check"],
  ])("rejects activity %o with %s", async (overrides, constraint) => {
    await expect(insertActivity(db, overrides)).rejects.toThrow(
      new RegExp(`violates check constraint "${constraint}"`),
    );
  });

  it("accepts a sporadic activity with starts_at and null max_slots", async () => {
    await expect(
      insertActivity(db, {
        schedule_type: "sporadic",
        schedule_text: null,
        starts_at: "2027-01-02T10:00:00Z",
        ends_at: "2027-01-02T12:00:00Z",
        max_slots: null,
      }),
    ).resolves.toEqual(expect.any(String));
  });

  it("rejects an invalid profile role", async () => {
    const userId = await createUser(db);
    await expect(
      db.query("update public.profiles set role = 'owner' where id = $1", [
        userId,
      ]),
    ).rejects.toThrow(/violates check constraint "profiles_role_check"/);
  });

  it("rejects the 'cancelled' registration status", async () => {
    const userId = await createUser(db);
    const activityId = await insertActivity(db);
    await db.query(
      "insert into public.registrations (user_id, activity_id) values ($1, $2)",
      [userId, activityId],
    );
    await expect(
      db.query(
        "update public.registrations set status = 'cancelled' where user_id = $1",
        [userId],
      ),
    ).rejects.toThrow(/violates check constraint "registrations_status_check"/);
  });

  it("allows one registration per user and activity", async () => {
    const userId = await createUser(db);
    const activityId = await insertActivity(db);
    const insert = () =>
      db.query(
        "insert into public.registrations (user_id, activity_id) values ($1, $2)",
        [userId, activityId],
      );
    await insert();
    await expect(insert()).rejects.toThrow(/duplicate key/);
  });
});

describe("foreign keys cascade on delete", () => {
  it("removes profile and registrations when the auth user is deleted", async () => {
    const userId = await createUser(db);
    const activityId = await insertActivity(db);
    await db.query(
      "insert into public.registrations (user_id, activity_id) values ($1, $2)",
      [userId, activityId],
    );
    await db.query("delete from auth.users where id = $1", [userId]);

    const profiles = await db.query(
      "select 1 from public.profiles where id = $1",
      [userId],
    );
    const registrations = await db.query(
      "select 1 from public.registrations where user_id = $1",
      [userId],
    );
    expect(profiles.rows).toHaveLength(0);
    expect(registrations.rows).toHaveLength(0);
  });

  it("removes registrations when the activity is deleted", async () => {
    const userId = await createUser(db);
    const activityId = await insertActivity(db, { max_slots: 1 });
    await db.query(
      "insert into public.registrations (user_id, activity_id) values ($1, $2)",
      [userId, activityId],
    );
    await db.query("delete from public.activities where id = $1", [activityId]);

    const registrations = await db.query(
      "select 1 from public.registrations where activity_id = $1",
      [activityId],
    );
    expect(registrations.rows).toHaveLength(0);
  });
});

describe("row level security and functions", () => {
  it("enables RLS on every table", async () => {
    const result = await db.query<{ relname: string; relrowsecurity: boolean }>(
      `select c.relname, c.relrowsecurity from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relname = any($1)
       order by c.relname`,
      [TABLES],
    );
    expect(result.rows).toEqual(
      TABLES.map((relname) => ({ relname, relrowsecurity: true })),
    );
  });

  it("applies RLS to client roles but not to the owner", async () => {
    const activityId = await insertActivity(db, { is_published: false });
    const query = "select 1 from public.activities where id = $1";

    const asOwner = await db.query(query, [activityId]);
    const anon = await asAnon(db, (tx) => tx.query(query, [activityId]));
    expect(asOwner.rows).toHaveLength(1);
    expect(anon.rows).toHaveLength(0);
  });

  it("limits security definer to the 4 helpers, all with an empty search_path", async () => {
    const result = await db.query<{
      proname: string;
      proconfig: string[] | null;
      provolatile: string;
    }>(
      `select p.proname, p.proconfig, p.provolatile from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.prosecdef
       order by p.proname`,
    );
    expect(result.rows.map((r) => r.proname)).toEqual(DEFINER_FUNCTIONS);
    for (const row of result.rows) {
      expect(row.proconfig).toContain('search_path=""');
    }
    const isAdmin = result.rows.find((r) => r.proname === "is_admin");
    expect(isAdmin?.provolatile).toBe("s");
  });

  it("exposes only is_admin() to authenticated and no helper to anon", async () => {
    const result = await db.query<{ fn: string; anon: boolean; auth: boolean }>(
      `select f as fn,
              has_function_privilege('anon', f, 'execute') as anon,
              has_function_privilege('authenticated', f, 'execute') as auth
       from unnest($1::text[]) as f
       order by f`,
      [DEFINER_FUNCTIONS.map((name) => `public.${name}()`)],
    );
    expect(result.rows).toEqual(
      DEFINER_FUNCTIONS.map((name) => ({
        fn: `public.${name}()`,
        anon: false,
        auth: name === "is_admin",
      })),
    );
  });

  it("pins an empty search_path on every public function", async () => {
    const result = await db.query<{ proname: string }>(
      `select p.proname from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public'
         and not coalesce('search_path=""' = any(p.proconfig), false)`,
    );
    expect(result.rows).toHaveLength(0);
  });
});
