import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  asAnon,
  asUser,
  createAdmin,
  createTestDb,
  createUser,
} from "./helpers/db";

type Profile = {
  id: string;
  email: string | null;
  full_name: string | null;
  role: string;
};

let db: PGlite;

beforeAll(async () => {
  db = await createTestDb();
});

afterAll(async () => {
  await db.close();
});

async function profileOf(id: string): Promise<Profile> {
  const result = await db.query<Profile>(
    "select id, email, full_name, role from public.profiles where id = $1",
    [id],
  );
  return result.rows[0];
}

describe("signup trigger", () => {
  it("creates a user profile with email and full_name", async () => {
    const id = await createUser(db, {
      email: "ana@example.test",
      meta: { full_name: "Ana" },
    });
    expect(await profileOf(id)).toEqual({
      id,
      email: "ana@example.test",
      full_name: "Ana",
      role: "user",
    });
  });

  it("falls back to the name metadata key", async () => {
    const id = await createUser(db, { meta: { name: "Bia" } });
    expect((await profileOf(id)).full_name).toBe("Bia");
  });

  it("prefers full_name over name", async () => {
    const id = await createUser(db, {
      meta: { full_name: "Carla Souza", name: "Carla" },
    });
    expect((await profileOf(id)).full_name).toBe("Carla Souza");
  });

  it("leaves full_name null without name metadata", async () => {
    const id = await createUser(db);
    expect((await profileOf(id)).full_name).toBeNull();
  });
});

describe("is_admin()", () => {
  const query = "select public.is_admin() as value";

  it("is true only for an admin caller", async () => {
    const userId = await createUser(db);
    const adminId = await createAdmin(db);

    const asRegular = await asUser(db, userId, (tx) =>
      tx.query<{ value: boolean }>(query),
    );
    const asAdmin = await asUser(db, adminId, (tx) =>
      tx.query<{ value: boolean }>(query),
    );

    expect(asRegular.rows[0].value).toBe(false);
    expect(asAdmin.rows[0].value).toBe(true);
  });

  it("cannot be called by anon", async () => {
    await expect(asAnon(db, (tx) => tx.query(query))).rejects.toThrow(
      /permission denied for function is_admin/,
    );
  });
});

describe("profile access for users", () => {
  let userId: string;
  let otherId: string;

  beforeAll(async () => {
    userId = await createUser(db, { meta: { full_name: "Própria" } });
    otherId = await createUser(db, { meta: { full_name: "Outra" } });
  });

  it("reads only the own profile", async () => {
    const result = await asUser(db, userId, (tx) =>
      tx.query<{ id: string }>("select id from public.profiles"),
    );
    expect(result.rows).toEqual([{ id: userId }]);
  });

  it("updates the own full_name", async () => {
    const result = await asUser(db, userId, (tx) =>
      tx.query("update public.profiles set full_name = 'Novo' where id = $1", [
        userId,
      ]),
    );
    expect(result.affectedRows).toBe(1);
    expect((await profileOf(userId)).full_name).toBe("Novo");
  });

  it("cannot update another user's full_name", async () => {
    const result = await asUser(db, userId, (tx) =>
      tx.query("update public.profiles set full_name = 'Hack' where id = $1", [
        otherId,
      ]),
    );
    expect(result.affectedRows).toBe(0);
    expect((await profileOf(otherId)).full_name).toBe("Outra");
  });

  it.each([
    ["own", () => userId],
    ["another", () => otherId],
  ])("cannot update the role of %s profile", async (_, target) => {
    await expect(
      asUser(db, userId, (tx) =>
        tx.query("update public.profiles set role = 'admin' where id = $1", [
          target(),
        ]),
      ),
    ).rejects.toThrow(/permission denied/);
    expect((await profileOf(target())).role).toBe("user");
  });

  it("cannot insert a profile", async () => {
    await expect(
      asUser(db, userId, (tx) =>
        tx.query("insert into public.profiles (id, email) values ($1, $2)", [
          userId,
          "x@example.test",
        ]),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("cannot delete a profile", async () => {
    await expect(
      asUser(db, userId, (tx) =>
        tx.query("delete from public.profiles where id = $1", [userId]),
      ),
    ).rejects.toThrow(/permission denied/);
    expect(await profileOf(userId)).toBeDefined();
  });
});

describe("profile access for admins and anon", () => {
  it("lets an admin read every profile", async () => {
    const adminId = await createAdmin(db);
    const total = await db.query<{ count: number }>(
      "select count(*)::int as count from public.profiles",
    );
    const visible = await asUser(db, adminId, (tx) =>
      tx.query<{ count: number }>(
        "select count(*)::int as count from public.profiles",
      ),
    );
    expect(visible.rows[0].count).toBe(total.rows[0].count);
    expect(visible.rows[0].count).toBeGreaterThan(1);
  });

  it("denies anon any access to profiles", async () => {
    await expect(
      asAnon(db, (tx) => tx.query("select * from public.profiles")),
    ).rejects.toThrow(/permission denied/);
  });
});
