import { test } from "node:test";
import assert from "node:assert/strict";
import {
  requiredListenMs,
  signPlayTicket,
  signTrackerKey,
  ticketState,
  verifyPlayTicket,
  verifyTrackerKey,
} from "./web-tracker.server";

const uid = "11111111-2222-3333-4444-555555555555";
const track = "1234567890123456789012";
process.env["SUPABASE_SERVICE_ROLE_KEY"] = "test-secret";

test("a song counts after half its length, at least 30 seconds, at most 4 minutes", () => {
  assert.equal(requiredListenMs(200_000), 100_000);
  assert.equal(requiredListenMs(40_000), 30_000);
  assert.equal(requiredListenMs(20 * 60_000), 240_000);
  assert.equal(requiredListenMs(null), 120_000);
  assert.equal(requiredListenMs(0), 120_000);
});

test("a tracker key works only for its own member and until it expires", () => {
  assert.equal(verifyTrackerKey(signTrackerKey(uid).key), uid);
  assert.equal(verifyTrackerKey(signTrackerKey(uid, Date.now() - 366 * 86_400_000).key), null);
  const raw = Buffer.from(signTrackerKey(uid).key, "base64url").toString();
  const forged = Buffer.from(raw.replace(uid, "99999999-2222-3333-4444-555555555555")).toString("base64url");
  assert.equal(verifyTrackerKey(forged), null);
});

test("a play ticket cannot be redeemed before the listening time has passed", () => {
  const ticket = verifyPlayTicket(signPlayTicket({ userId: uid, trackId: track, startMs: 1_000_000, requiredMs: 100_000 }));
  assert.ok(ticket);
  assert.deepEqual(ticketState(ticket, 1_000_000 + 99_000), { ok: false, waitMs: 1_000 });
  assert.deepEqual(ticketState(ticket, 1_000_000 + 100_000), { ok: true });
  assert.deepEqual(ticketState(ticket, 1_000_000 + 4 * 3_600_000), { ok: false, expired: true });
});

test("a ticket edited to start earlier or to another song is rejected", () => {
  const good = signPlayTicket({ userId: uid, trackId: track, startMs: 1_000_000, requiredMs: 100_000 });
  const raw = Buffer.from(good, "base64url").toString();
  assert.equal(verifyPlayTicket(Buffer.from(raw.replace("1000000", "900000")).toString("base64url")), null);
  assert.equal(verifyPlayTicket(Buffer.from(raw.replace(track, "abcdefghijklmnopqrstuv")).toString("base64url")), null);
});
