import { test } from "node:test";
import assert from "node:assert/strict";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { parseBetaRoomDetails } from "./beta-room-details";
import { updateOwnedBetaRoom } from "./beta-rooms.server";

type Row = { id: string; owner_id: string; name: string; description: string | null };

function fixture(rows: Row[]) {
  const db = {
    from(table: string) {
      assert.equal(table, "beta_rooms");
      const filters: Array<(row: Row) => boolean> = [];
      let values: Partial<Row> | null = null;
      const query = {
        update(next: Partial<Row>) {
          values = next;
          return query;
        },
        eq(key: keyof Row, value: string) {
          filters.push((row) => row[key] === value);
          return query;
        },
        select() {
          return query;
        },
        maybeSingle() {
          const row = rows.find((candidate) => filters.every((filter) => filter(candidate))) ?? null;
          if (row && values) Object.assign(row, values);
          return Promise.resolve({ data: row, error: null });
        },
      };
      return query;
    },
  } as unknown as SupabaseClient<Database>;
  return db;
}

test("room details keep the creation limits and trim whitespace", () => {
  assert.deepEqual(
    parseBetaRoomDetails({ name: "  Radio room  ", description: "  Daily testing  " }),
    { name: "Radio room", description: "Daily testing" },
  );
  assert.throws(() => parseBetaRoomDetails({ name: "A" }), /2–80 characters/);
  assert.throws(() => parseBetaRoomDetails({ name: "A".repeat(81) }), /2–80 characters/);
  assert.equal(parseBetaRoomDetails({ name: "Radio", description: "x".repeat(600) }).description.length, 500);
});

test("only the room owner can update its name and description", async () => {
  const rows: Row[] = [{ id: "room", owner_id: "owner", name: "Old name", description: "Old description" }];
  await assert.rejects(
    () => updateOwnedBetaRoom(fixture(rows), "someone-else", "room", { name: "New name", description: "New description" }),
    /not the owner/,
  );
  assert.equal(rows[0]?.name, "Old name");

  const result = await updateOwnedBetaRoom(fixture(rows), "owner", "room", {
    name: "New name",
    description: "New description",
  });
  assert.deepEqual(result, { ok: true });
  assert.equal(rows[0]?.name, "New name");
  assert.equal(rows[0]?.description, "New description");
});
