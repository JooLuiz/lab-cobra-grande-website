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
import { insertActivity } from "./helpers/fixtures";

const INSERT_SQL =
  "insert into public.registrations (user_id, activity_id) values ($1, $2) returning id, status";

let db: PGlite;
let adminId: string;
let publishedId: string;
let unpublishedId: string;

beforeAll(async () => {
  db = await createTestDb();
  adminId = await createAdmin(db);
  publishedId = await insertActivity(db);
  unpublishedId = await insertActivity(db, { is_published: false });
});

afterAll(async () => {
  await db.close();
});

// Setup writes run as superuser so each test starts from a known state.
async function registerAsOwner(
  userId: string,
  activityId: string,
): Promise<string> {
  const result = await db.query<{ id: string }>(INSERT_SQL, [
    userId,
    activityId,
  ]);
  return result.rows[0].id;
}

async function statusOf(id: string): Promise<string | undefined> {
  const result = await db.query<{ status: string }>(
    "select status from public.registrations where id = $1",
    [id],
  );
  return result.rows[0]?.status;
}

describe("registration insert", () => {
  it("lets a user register self for a published activity", async () => {
    const userId = await createUser(db);
    const result = await asUser(db, userId, (tx) =>
      tx.query<{ status: string }>(INSERT_SQL, [userId, publishedId]),
    );
    expect(result.rows).toEqual([
      { id: expect.any(String), status: "confirmed" },
    ]);
  });

  it("rejects registering another user", async () => {
    const userId = await createUser(db);
    const otherId = await createUser(db);
    await expect(
      asUser(db, userId, (tx) => tx.query(INSERT_SQL, [otherId, publishedId])),
    ).rejects.toThrow(/row-level security/);
  });

  it.each([
    ["a user", () => createUser(db)],
    ["an admin", () => Promise.resolve(adminId)],
  ])("rejects %s registering for an unpublished activity", async (_, actor) => {
    const userId = await actor();
    await expect(
      asUser(db, userId, (tx) => tx.query(INSERT_SQL, [userId, unpublishedId])),
    ).rejects.toThrow(/row-level security/);
  });

  it("rejects a second registration for the same activity", async () => {
    const userId = await createUser(db);
    await registerAsOwner(userId, publishedId);
    await expect(
      asUser(db, userId, (tx) => tx.query(INSERT_SQL, [userId, publishedId])),
    ).rejects.toThrow(/duplicate key/);
  });

  it("rejects registrations by anon", async () => {
    const userId = await createUser(db);
    await expect(
      asAnon(db, (tx) => tx.query(INSERT_SQL, [userId, publishedId])),
    ).rejects.toThrow(/permission denied|row-level security/);
  });
});

describe("registration update", () => {
  // Either outcome means the update was blocked; the row must be unchanged.
  async function expectUpdateBlocked(actorId: string, registrationId: string) {
    const attempt = asUser(db, actorId, (tx) =>
      tx.query(
        "update public.registrations set status = 'waitlist' where id = $1",
        [registrationId],
      ),
    );
    const outcome = await attempt.then(
      (result) => result.affectedRows,
      (err: Error) => err.message,
    );
    expect(String(outcome)).toMatch(/^0$|permission denied/);
    expect(await statusOf(registrationId)).toBe("confirmed");
  }

  it("is blocked for the owner", async () => {
    const userId = await createUser(db);
    const id = await registerAsOwner(userId, publishedId);
    await expectUpdateBlocked(userId, id);
  });

  it("is blocked for an admin", async () => {
    const userId = await createUser(db);
    const id = await registerAsOwner(userId, publishedId);
    await expectUpdateBlocked(adminId, id);
  });
});

describe("registration select and delete", () => {
  let userId: string;
  let otherId: string;
  let ownRegistration: string;
  let otherRegistration: string;

  const visibleIds = async (tx: Tx) => {
    const result = await tx.query<{ id: string }>(
      "select id from public.registrations",
    );
    return result.rows.map((r) => r.id);
  };

  beforeAll(async () => {
    const activityId = await insertActivity(db);
    userId = await createUser(db);
    otherId = await createUser(db);
    ownRegistration = await registerAsOwner(userId, activityId);
    otherRegistration = await registerAsOwner(otherId, activityId);
  });

  it("shows a user only their own registrations", async () => {
    expect(await asUser(db, userId, visibleIds)).toEqual([ownRegistration]);
  });

  it("shows an admin every registration", async () => {
    const total = await db.query("select id from public.registrations");
    const visible = await asUser(db, adminId, visibleIds);
    expect(visible).toHaveLength(total.rows.length);
    expect(visible).toEqual(
      expect.arrayContaining([ownRegistration, otherRegistration]),
    );
  });

  it("shows anon no registrations", async () => {
    expect(await asAnon(db, visibleIds)).toEqual([]);
  });

  it("does not let a user delete another user's registration", async () => {
    const result = await asUser(db, userId, (tx) =>
      tx.query("delete from public.registrations where id = $1", [
        otherRegistration,
      ]),
    );
    expect(result.affectedRows).toBe(0);
    expect(await statusOf(otherRegistration)).toBe("confirmed");
  });

  it("lets a user delete their own registration", async () => {
    const result = await asUser(db, userId, (tx) =>
      tx.query("delete from public.registrations where id = $1", [
        ownRegistration,
      ]),
    );
    expect(result.affectedRows).toBe(1);
    expect(await statusOf(ownRegistration)).toBeUndefined();
  });
});
