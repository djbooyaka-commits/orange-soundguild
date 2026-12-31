import { test } from "node:test";
import assert from "node:assert/strict";
import { dailyTarget, fromSlot, hasPass, missedDaysCount, nextCheckAt, noPassStars, paceStatus, teamMemberHasPass, toSlot } from "./pass-schedule.ts";
import { removalDecision } from "./api/beta-auto-remove.server.ts";

const SLOT = toSlot(0, 6, 8); // Monday 6:00 AM UTC+8
const at = (s: string) => new Date(s).getTime();
const MON = at("2027-01-04T06:00:00+08:00");

test("Monday 6 AM UTC+8 is the shared check time", () => {
  assert.equal(SLOT, 9960);
  assert.deepEqual(fromSlot(SLOT, 8), { day: 0, hour: 6 });
  assert.equal(nextCheckAt(SLOT, 7, at("2026-12-29T09:00:00+08:00")), MON);
});

test("everyone's pass ends at the same scheduled time and is never cut short", () => {
  const nextMon = MON + 7 * 86400000;
  for (const last of ["2027-01-04T06:00:09+08:00", "2027-01-03T20:00:00+08:00"]) {
    assert.equal(hasPass(last, 7, SLOT, nextMon - 1), true);
    assert.equal(hasPass(last, 7, SLOT, nextMon), false);
  }
  // A manual pass on Thursday keeps its full 7 days, then runs on to the Monday check.
  assert.equal(hasPass("2026-12-31T12:00:00+08:00", 7, SLOT, MON + 1), true);
});

test("red stars count days without a pass from the shared time", () => {
  assert.equal(noPassStars("2026-12-28T06:00:05+08:00", null, 7, SLOT, MON + 1.5 * 86400000), 2);
});

test("daily target is the weekly minimum divided by 6", () => {
  assert.equal(dailyTarget(540, 7), 90);
});

const pace = (points: number, days: [number, number][], hours: number, joinedAt: string | null = null) =>
  paceStatus({ points, min: 540, periodDays: 7, start: MON, joinedAt, streamsByDay: new Map(days), now: MON + hours * 3600000 });
const decide = (p: { ahead: boolean; daysUnder: number }, extra = {}) =>
  removalDecision({ isRemoved: false, passed: true, stars: 1, threshold: 3, pace: p, ...extra });

test("2 days under the daily minimum removes tracks, 1 day does not", () => {
  assert.equal(decide(pace(100, [[0, 90], [1, 10]], 50)), "keep");
  assert.equal(decide(pace(100, [[0, 50], [1, 50]], 50)), "remove");
});

test("a member ahead in points is safe on missed days and past the star limit", () => {
  const p = pace(180, [[2, 180]], 50);
  assert.equal(p.daysUnder, 2);
  assert.equal(decide(p, { passed: false, stars: 7 }), "keep");
});

test("tracks return once the member catches up, not before", () => {
  assert.equal(decide(pace(179, [], 50), { isRemoved: true }), "keep");
  assert.equal(decide(pace(180, [[2, 180]], 50), { isRemoved: true }), "restore");
});

test("days before a member joined never count against them", () => {
  assert.equal(pace(0, [], 50, "2027-01-05T12:00:00+08:00").daysUnder, 0);
});

test("auto-remove off never removes tracks", () => {
  assert.equal(decide(pace(0, [], 80), { threshold: null, passed: false, stars: 7 }), "keep");
});

test("missed days start counting only after a week opens with a points check", () => {
  const start = Date.UTC(2026, 11, 27, 22);
  const at = (h: number) => new Date(start + h * 3600000).toISOString();
  assert.equal(missedDaysCount(start, 7, at(0.1)), true);
  assert.equal(missedDaysCount(start, 7, at(27)), false); // schedule set mid-week
  assert.equal(missedDaysCount(start, 7, at(-100)), false);
});


test("stale balances cannot protect overdue members in any team room", () => {
  const p = pace(256, [], 50);
  assert.equal(p.ahead, false);
  assert.equal(decide(p, { passed: false, stars: 7 }), "remove");
  assert.equal(decide(p, { isRemoved: true, passed: false, stars: 7 }), "keep");
});

test("a new member receives no missed-day penalty but old balance is not fresh listening", () => {
  const p = pace(256, [], 50, "2027-01-05T12:00:00+08:00");
  assert.equal(p.daysUnder, 0);
  assert.equal(p.ahead, false);
});

test("fresh listening with no available balance does not restore tracks", () => {
  assert.equal(decide(pace(0, [[2, 180]], 50), { isRemoved: true, passed: false, stars: 7 }), "keep");
});


for (const kind of ["room", "team", "osg"] as const) {
  test(`${kind}: an expired pass and old points do not become a new pass`, () => {
    assert.equal(teamMemberHasPass({ kind, lastPassAt: "2026-11-11T01:38:53Z", periodDays: 7, slot: SLOT,
      points: 600, min: 540, recentStreams: 0, now: MON }), false);
  });
  test(`${kind}: a valid paid pass remains valid`, () => {
    assert.equal(teamMemberHasPass({ kind, lastPassAt: "2027-01-04T06:00:09+08:00", periodDays: 7, slot: SLOT,
      points: 0, min: 540, recentStreams: 0, now: MON + 3600000 }), true);
  });
}
test("OSG's earned minimum shortcut still accepts current-week qualifying streams", () => {
  assert.equal(teamMemberHasPass({ kind: "osg", lastPassAt: null, periodDays: 7, slot: SLOT,
    points: 540, min: 540, recentStreams: 540, now: MON + 3600000 }), true);
});
