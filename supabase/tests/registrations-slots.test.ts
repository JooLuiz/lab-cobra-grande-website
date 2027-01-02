import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, createTestDb, createUser } from "./helpers/db";
import { insertActivity } from "./helpers/fixtures";

type Registration = { id: string; status: string };

let db: PGlite;

beforeAll(async () => {
  db = await createTestDb();
});

afterAll(async () => {
  await db.close();
});

/** Registers a new user through the client role, optionally sending a status. */
async function register(
  activityId: string,
  clientStatus?: string,
): Promise<Registration & { userId: string }> {
  const userId = await createUser(db);
  const result = await asUser(db, userId, (tx) =>
    clientStatus === undefined
      ? tx.query<Registration>(
          "insert into public.registrations (user_id, activity_id) values ($1, $2) returning id, status",
          [userId, activityId],
        )
      : tx.query<Registration>(
          "insert into public.registrations (user_id, activity_id, status) values ($1, $2, $3) returning id, status",
          [userId, activityId, clientStatus],
        ),
  );
  return { ...result.rows[0], userId };
}

async function cancel(reg: { id: string; userId: string }): Promise<void> {
  const result = await asUser(db, reg.userId, (tx) =>
    tx.query("delete from public.registrations where id = $1", [reg.id]),
  );
  expect(result.affectedRows).toBe(1);
}

async function statusOf(id: string): Promise<string | undefined> {
  const result = await db.query<{ status: string }>(
    "select status from public.registrations where id = $1",
    [id],
  );
  return result.rows[0]?.status;
}

async function setCreatedAt(id: string, createdAt: string): Promise<void> {
  await db.query(
    "update public.registrations set created_at = $2 where id = $1",
    [id, createdAt],
  );
}

describe("status assignment", () => {
  it("confirms up to max_slots and waitlists the rest, ignoring client status", async () => {
    const activityId = await insertActivity(db, { max_slots: 2 });
    const first = await register(activityId);
    const second = await register(activityId);
    const third = await register(activityId, "confirmed");

    expect([first.status, second.status, third.status]).toEqual([
      "confirmed",
      "confirmed",
      "waitlist",
    ]);
  });

  it("confirms a client-sent waitlist status when a slot is free", async () => {
    const activityId = await insertActivity(db, { max_slots: 2 });
    const reg = await register(activityId, "waitlist");
    expect(reg.status).toBe("confirmed");
  });

  it("confirms everyone when max_slots is null", async () => {
    const activityId = await insertActivity(db, { max_slots: null });
    const statuses: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      statuses.push((await register(activityId)).status);
    }
    expect(statuses).toEqual(Array(5).fill("confirmed"));
  });

  it("ignores a client-sent created_at so the waitlist order cannot be forged", async () => {
    const activityId = await insertActivity(db, { max_slots: 1 });
    const confirmed = await register(activityId);
    const earlier = await register(activityId);
    // Fixed past value keeps the order deterministic; the forged date is older still.
    await setCreatedAt(earlier.id, "2020-06-01T00:00:00Z");
    const forgerId = await createUser(db);
    const forged = await asUser(db, forgerId, (tx) =>
      tx.query<{ id: string; created_at: Date }>(
        "insert into public.registrations (user_id, activity_id, created_at) values ($1, $2, $3) returning id, created_at",
        [forgerId, activityId, "2000-01-01T00:00:00Z"],
      ),
    );
    const row = forged.rows[0];
    expect(row.created_at.getTime()).toBeGreaterThan(
      Date.parse("2020-01-01T00:00:00Z"),
    );

    await cancel(confirmed);

    expect(await statusOf(earlier.id)).toBe("confirmed");
    expect(await statusOf(row.id)).toBe("waitlist");
  });
});

describe("waitlist promotion", () => {
  it("promotes the oldest waitlist row when a confirmed row is deleted", async () => {
    const activityId = await insertActivity(db, { max_slots: 1 });
    const confirmed = await register(activityId);
    const newer = await register(activityId);
    const older = await register(activityId);
    await setCreatedAt(newer.id, "2027-01-01T12:00:00Z");
    await setCreatedAt(older.id, "2027-01-01T11:00:00Z");

    await cancel(confirmed);

    expect(await statusOf(older.id)).toBe("confirmed");
    expect(await statusOf(newer.id)).toBe("waitlist");
  });

  it("breaks created_at ties by id", async () => {
    const activityId = await insertActivity(db, { max_slots: 1 });
    const confirmed = await register(activityId);
    const a = await register(activityId);
    const b = await register(activityId);
    await setCreatedAt(a.id, "2027-01-01T11:00:00Z");
    await setCreatedAt(b.id, "2027-01-01T11:00:00Z");
    const [lower, higher] = [a.id, b.id].sort();

    await cancel(confirmed);

    expect(await statusOf(lower)).toBe("confirmed");
    expect(await statusOf(higher)).toBe("waitlist");
  });

  it("promotes nobody when a waitlist row is deleted", async () => {
    const activityId = await insertActivity(db, { max_slots: 1 });
    const confirmed = await register(activityId);
    const leaving = await register(activityId);
    const staying = await register(activityId);

    await cancel(leaving);

    expect(await statusOf(confirmed.id)).toBe("confirmed");
    expect(await statusOf(staying.id)).toBe("waitlist");
  });
});

describe("max_slots changes", () => {
  it("does not rebalance existing registrations when max_slots is lowered", async () => {
    const activityId = await insertActivity(db, { max_slots: 3 });
    const regs = [
      await register(activityId),
      await register(activityId),
      await register(activityId),
    ];
    await db.query("update public.activities set max_slots = 1 where id = $1", [
      activityId,
    ]);

    for (const reg of regs) {
      expect(await statusOf(reg.id)).toBe("confirmed");
    }

    const waiting = await register(activityId);
    expect(waiting.status).toBe("waitlist");

    await cancel(regs[0]);
    expect(await statusOf(waiting.id)).toBe("waitlist");
  });

  it("deletes an activity with registrations (cascade skips promotion)", async () => {
    const activityId = await insertActivity(db, { max_slots: 1 });
    const confirmed = await register(activityId);
    const waiting = await register(activityId);

    await db.query("delete from public.activities where id = $1", [activityId]);

    expect(await statusOf(confirmed.id)).toBeUndefined();
    expect(await statusOf(waiting.id)).toBeUndefined();
  });
});
