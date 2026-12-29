import { useCallback, useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertTriangle,
  ExternalLink,
  Loader2,
  Minus,
  Music,
  Plus,
  Settings,
  Star,
  TrendingUp,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { NoPassStars } from "@/components/NoPassStars";
import { PassScheduleBar } from "@/components/PassScheduleBar";
import { hasPass, type PassSchedule } from "@/lib/pass-schedule";
import { PointTimelineButton } from "@/components/PointTimelineButton";
import { CuratorRoomNotice } from "@/components/CuratorRoomNotice";
import {
  curatorTeamAddMember,
  curatorTeamSetPeriod,
  curatorTeamAdjustPoints,
  curatorTeamPointHistory,
  curatorTeamRemoveMember,
  curatorTeamRoster,
  curatorTeamSetLinks,
  curatorTeamSetFacebook,
  curatorTeamSetWeeklyMin,
  curatorTeamDailyStreams,
  curatorTeamSetAutoRemoveStars,
  curatorTeamSyncAutoRemovals,
  curatorTeamRemoveAllPoints,
  curatorTeamUndoRemoveAll,
  curatorTeamLastRemoveAll,
  type CuratorTeamDailyStreams,
  type CuratorTeamMember,
  type CuratorTeamPointEvent,
  type CuratorTeamRoom as TeamRoom,
} from "@/lib/api/curator-team.functions";
import { Button } from "@/components/ui/button";
import { signMany } from "@/lib/signMedia";
import defaultAvatar from "@/assets/avatar.jpg";

const emptyTracks = () => ["", "", "", "", ""];

export function CuratorTeamRoom({ room }: { room: TeamRoom }) {
  const rosterFn = useServerFn(curatorTeamRoster);
  const addFn = useServerFn(curatorTeamAddMember);
  const removeFn = useServerFn(curatorTeamRemoveMember);
  const linksFn = useServerFn(curatorTeamSetLinks);
  const fbFn = useServerFn(curatorTeamSetFacebook);
  const adjustFn = useServerFn(curatorTeamAdjustPoints);
  const minFn = useServerFn(curatorTeamSetWeeklyMin);
  const historyFn = useServerFn(curatorTeamPointHistory);
  const dailyFn = useServerFn(curatorTeamDailyStreams);

  const [tab, setTab] = useState<"members" | "7day">("members");
  const [daily, setDaily] = useState<CuratorTeamDailyStreams[]>([]);
  const [history, setHistory] = useState<CuratorTeamPointEvent[]>([]);
  const [members, setMembers] = useState<CuratorTeamMember[]>([]);
  const [avatars, setAvatars] = useState<(string | null)[]>([]);
  const [loading, setLoading] = useState(true);
  const [username, setUsername] = useState("");
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [minInput, setMinInput] = useState<string>(String(room.team_weekly_min));
  const [savingMin, setSavingMin] = useState(false);
  const [artistInputs, setArtistInputs] = useState<Record<string, string>>({});
  const [trackInputs, setTrackInputs] = useState<Record<string, string[]>>({});
  const [savingLinksId, setSavingLinksId] = useState<string | null>(null);
  const [pointInputs, setPointInputs] = useState<Record<string, string>>({});
  const [fbUrlInputs, setFbUrlInputs] = useState<Record<string, string>>({});
  const [fbNameInputs, setFbNameInputs] = useState<Record<string, string>>({});
  const [savingFbId, setSavingFbId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const rows = (await rosterFn({ data: { playlistId: room.playlist_id } })) as CuratorTeamMember[];
    setMembers(rows);
    setArtistInputs(() => {
      const next: Record<string, string> = {};
      rows.forEach((r) => {
        next[r.user_id] = r.spotify_artist_url ?? "";
      });
      return next;
    });
    setFbUrlInputs(() => {
      const next: Record<string, string> = {};
      rows.forEach((r) => {
        next[r.user_id] = r.facebook_url ?? "";
      });
      return next;
    });
    setFbNameInputs(() => {
      const next: Record<string, string> = {};
      rows.forEach((r) => {
        next[r.user_id] = r.facebook_name ?? "";
      });
      return next;
    });
    setTrackInputs(() => {
      const next: Record<string, string[]> = {};
      rows.forEach((r) => {
        const arr = emptyTracks();
        (r.track_urls ?? []).slice(0, 5).forEach((u, i) => {
          arr[i] = u;
        });
        next[r.user_id] = arr;
      });
      return next;
    });
    setAvatars(await signMany(rows.map((r) => ({ bucket: "avatars" as const, path: r.avatar_url }))));
    try {
      setDaily((await dailyFn({ data: { playlistId: room.playlist_id } })) as CuratorTeamDailyStreams[]);
    } catch {
      setDaily([]);
    }
    if (room.is_owner) {
      try {
        setHistory((await historyFn({ data: { playlistId: room.playlist_id } })) as CuratorTeamPointEvent[]);
      } catch {
        setHistory([]);
      }
    }
  }, [rosterFn, historyFn, dailyFn, room.playlist_id, room.is_owner]);

  useEffect(() => {
    setLoading(true);
    refresh()
      .catch((e: any) => toast.error(e?.message ?? "Could not load this room"))
      .finally(() => setLoading(false));
  }, [refresh]);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = username.trim().replace(/^@/, "");
    if (!name) return;
    setAdding(true);
    try {
      await addFn({ data: { playlistId: room.playlist_id, username: name } });
      setUsername("");
      await refresh();
      toast.success(`Added @${name}`);
    } catch (err: any) {
      toast.error(err?.message ?? "Could not add member");
    } finally {
      setAdding(false);
    }
  };

  const [removed, setRemoved] = useState<string[]>([]);
  const autoSetFn = useServerFn(curatorTeamSetAutoRemoveStars);
  const autoSyncFn = useServerFn(curatorTeamSyncAutoRemovals);
  const removeAllFn = useServerFn(curatorTeamRemoveAllPoints);
  const undoAllFn = useServerFn(curatorTeamUndoRemoveAll);
  const lastAllFn = useServerFn(curatorTeamLastRemoveAll);
  const [autoStars, setAutoStars] = useState<number | null>(null);
  const [schedule, setSchedule] = useState<PassSchedule | null>(null);
  const [autoRemovedIds, setAutoRemovedIds] = useState<string[]>([]);
  const [pendingRestoreIds, setPendingRestoreIds] = useState<string[]>([]);
  const [undoBatch, setUndoBatch] = useState<string | null>(null);
  const [allBusy, setAllBusy] = useState(false);

  const loadAuto = useCallback(async () => {
    try {
      const r = await autoSyncFn({ data: { playlistId: room.playlist_id } });
      setAutoStars(r.autoRemoveStars);
      setSchedule(r.schedule);
      setAutoRemovedIds(r.removedUserIds);
      setPendingRestoreIds(r.pendingRestoreUserIds ?? []);
    } catch {}
  }, [autoSyncFn, room.playlist_id]);

  useEffect(() => {
    loadAuto();
    if (room.is_owner)
      lastAllFn({ data: { playlistId: room.playlist_id } })
        .then((r) => setUndoBatch(r?.batchId ?? null))
        .catch(() => {});
  }, [loadAuto, lastAllFn, room.playlist_id, room.is_owner]);

  const changeAutoRemove = async (stars: number | null) => {
    try {
      await autoSetFn({ data: { playlistId: room.playlist_id, stars } });
      setAutoStars(stars);
      await loadAuto();
      toast.success(stars ? `Tracks auto-remove at ${stars} star${stars === 1 ? "" : "s"}` : "Auto-remove turned off");
    } catch (err: any) {
      toast.error(err?.message ?? "Could not save auto-remove");
    }
  };

  const removeAllPoints = async () => {
    if (!window.confirm("Remove ALL points from every member in this room? You can undo this.")) return;
    setAllBusy(true);
    try {
      const r = await removeAllFn({ data: { playlistId: room.playlist_id } });
      setUndoBatch(r.batchId);
      await refresh();
      toast.success(`Removed ${r.points} pts from ${r.members} member(s)`);
    } catch (err: any) {
      toast.error(err?.message ?? "Could not remove points");
    } finally {
      setAllBusy(false);
    }
  };

  const undoRemoveAll = async () => {
    if (!undoBatch) return;
    setAllBusy(true);
    try {
      await undoAllFn({ data: { playlistId: room.playlist_id, batchId: undoBatch } });
      setUndoBatch(null);
      await refresh();
      await loadAuto();
      toast.success("Points put back");
    } catch (err: any) {
      toast.error(err?.message ?? "Could not undo");
    } finally {
      setAllBusy(false);
    }
  };
  const periodFn = useServerFn(curatorTeamSetPeriod);
  const periodDays = members[0]?.period_days ?? 7;

  const changePeriod = async (days: number) => {
    try {
      await periodFn({ data: { playlistId: room.playlist_id, days } });
      await refresh();
      toast.success(`Minimum now counts over ${days} day${days === 1 ? "" : "s"}`);
    } catch (err: any) {
      toast.error(err?.message ?? "Could not change period");
    }
  };

  const readd = async (name: string) => {
    setBusyId(name);
    try {
      await addFn({ data: { playlistId: room.playlist_id, username: name } });
      setRemoved((r) => r.filter((x) => x !== name));
      await refresh();
      toast.success(`Added @${name} back`);
    } catch (err: any) {
      toast.error(err?.message ?? "Could not add member back");
    } finally {
      setBusyId(null);
    }
  };

  const [bulkBusy, setBulkBusy] = useState(false);
  const bulkPass = async (list: CuratorTeamMember[]) => {
    if (!list.length) return;
    if (!window.confirm(`Remove the minimum pts and give a pass to ${list.length} member(s)?`)) return;
    setBulkBusy(true);
    let ok = 0;
    for (const m of list) {
      try {
        await adjustFn({
          data: { playlistId: room.playlist_id, userId: m.user_id, delta: -(m.weekly_min || 0), reason: "Pass — minimum points removed" },
        });
        ok++;
      } catch {}
    }
    await refresh();
    setBulkBusy(false);
    toast.success(`Pass given to ${ok} member(s)`);
  };

  const removeAll = async (userId: string, name: string | null, pts: number) => {
    if (!window.confirm(`Remove ${pts} pts (the minimum) from @${name ?? "this user"} and give them a pass?`)) return;
    setBusyId(userId);
    try {
      await adjustFn({
        data: { playlistId: room.playlist_id, userId, delta: -pts, reason: "Pass — minimum points removed" },
      });
      await refresh();
      toast.success(`Pass given — removed ${pts} pts`);
    } catch (err: any) {
      toast.error(err?.message ?? "Could not remove points");
    } finally {
      setBusyId(null);
    }
  };

  const removeMember = async (memberId: string, name?: string | null) => {
    setBusyId(memberId);
    try {
      await removeFn({ data: { memberId } });
      if (name) setRemoved((r) => (r.includes(name) ? r : [...r, name]));
      await refresh();
    } catch (err: any) {
      toast.error(err?.message ?? "Could not remove member");
    } finally {
      setBusyId(null);
    }
  };

  const saveLinks = async (userId: string) => {
    setSavingLinksId(userId);
    try {
      await linksFn({
        data: {
          playlistId: room.playlist_id,
          userId,
          artistUrl: (artistInputs[userId] ?? "").trim(),
          urls: (trackInputs[userId] ?? emptyTracks()).map((u) => u.trim()).filter(Boolean),
        },
      });
      await refresh();
      toast.success("Links saved");
    } catch (err: any) {
      toast.error(err?.message ?? "Could not save links");
    } finally {
      setSavingLinksId(null);
    }
  };

  const saveFacebook = async (userId: string) => {
    setSavingFbId(userId);
    try {
      await fbFn({
        data: {
          playlistId: room.playlist_id,
          userId,
          url: (fbUrlInputs[userId] ?? "").trim(),
          name: (fbNameInputs[userId] ?? "").trim(),
        },
      });
      await refresh();
      toast.success("Facebook link saved");
    } catch (err: any) {
      toast.error(err?.message ?? "Could not save Facebook link");
    } finally {
      setSavingFbId(null);
    }
  };



  const adjust = async (userId: string, sign: 1 | -1) => {
    const raw = (pointInputs[userId] ?? "").trim();
    const n = raw ? Math.abs(parseInt(raw, 10)) : NaN;
    if (!n || !isFinite(n)) {
      toast.error("Enter a positive number of points");
      return;
    }
    setBusyId(userId);
    try {
      await adjustFn({
        data: {
          playlistId: room.playlist_id,
          userId,
          delta: sign * n,
          reason: sign > 0 ? "Manual check" : "Curator deduction",
        },
      });
      setPointInputs((s) => ({ ...s, [userId]: "" }));
      await refresh();
      toast.success(`${sign > 0 ? "Added" : "Removed"} ${n} pts`);
    } catch (err: any) {
      toast.error(err?.message ?? "Could not adjust points");
    } finally {
      setBusyId(null);
    }
  };

  const saveMin = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = parseInt(minInput, 10);
    if (!isFinite(n) || n < 0) {
      toast.error("Enter a valid minimum");
      return;
    }
    setSavingMin(true);
    try {
      await minFn({ data: { playlistId: room.playlist_id, min: n } });
      await refresh();
      toast.success(`Minimum set to ${n}`);
    } catch (err: any) {
      toast.error(err?.message ?? "Could not save minimum");
    } finally {
      setSavingMin(false);
    }
  };

  const isRecentlyDeducted = (m: CuratorTeamMember) =>
    hasPass(m.last_deduction_at, periodDays, schedule?.slot ?? null);
  const passRank = (m: CuratorTeamMember) =>
    isRecentlyDeducted(m) ? 0 : 1;
  const eligibleForPass = members.filter(
    (m) => !isRecentlyDeducted(m) && m.points >= (m.weekly_min || 0) && m.points > 0,
  );
  const meRank = (m: CuratorTeamMember) => (m.is_me ? 0 : 1);
  const sorted = [...members].sort(
    (a, b) => meRank(a) - meRank(b) || passRank(a) - passRank(b) || b.points - a.points,
  );
  const avatarByUser = new Map<string, string | null>();
  members.forEach((m, i) => avatarByUser.set(m.user_id, avatars[i] ?? null));

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-center gap-3">
          {room.image_url ? (
            <img src={room.image_url} alt="" className="h-12 w-12 rounded object-cover" loading="lazy" />
          ) : (
            <div className="h-12 w-12 rounded bg-muted" />
          )}
          <div className="min-w-0 flex-1">
            <h2 className="flex items-center gap-2 font-semibold">
              {room.name}
              <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-semibold text-primary">
                <Star className="h-3 w-3" /> Team
              </span>
            </h2>
            <a
              href={`https://open.spotify.com/playlist/${room.spotify_playlist_id}`}
              target="_blank"
              rel="noreferrer"
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              Open in Spotify ↗
            </a>
          </div>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          Everyone in this room needs at least {room.team_weekly_min} points per {periodDays === 30 ? "30 days" : periodDays === 1 ? "day" : "week"} from this
          playlist for their tracks to stay on it.
        </p>

        {schedule && (
          <PassScheduleBar
            kind="team"
            id={room.playlist_id}
            schedule={schedule}
            periodDays={periodDays}
            min={room.team_weekly_min}
            canEdit={room.is_owner}
            autoRemoveOn={!!autoStars}
            onSaved={loadAuto}
          />
        )}

        <CuratorRoomNotice scope="team" roomKey={room.playlist_id} />

        {room.is_owner && (
          <select
            value={periodDays}
            onChange={(e) => changePeriod(Number(e.target.value))}
            className="mt-3 rounded-md border border-border bg-background px-2 py-1 text-xs"
            aria-label="Minimum period"
          >
            <option value={1}>Minimum per 1 day</option>
            <option value={7}>Minimum per 7 days</option>
            <option value={30}>Minimum per 30 days</option>
          </select>
        )}
        {room.is_owner && (
          <select
            value={autoStars ?? 0}
            onChange={(e) => changeAutoRemove(Number(e.target.value) || null)}
            className="ml-2 mt-3 rounded-md border border-border bg-background px-2 py-1 text-xs"
            aria-label="Auto-remove tracks at stars"
            title="Remove a member's tracks from the Spotify playlist when they reach this many red stars. They come back automatically after a pass."
          >
            <option value={0}>Auto-remove: Off</option>
            {[1, 2, 3, 4, 5, 6, 7].map((n) => (
              <option key={n} value={n}>
                Auto-remove at {n} star{n === 1 ? "" : "s"}
              </option>
            ))}
          </select>
        )}
        {room.is_owner && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={removeAllPoints}
              disabled={allBusy}
              className="rounded-md border border-destructive/50 px-2 py-1 text-xs font-semibold text-destructive hover:bg-destructive/10 disabled:opacity-50"
            >
              Remove all points
            </button>
            {undoBatch && (
              <button
                type="button"
                onClick={undoRemoveAll}
                disabled={allBusy}
                className="rounded-md border border-border px-2 py-1 text-xs font-semibold text-primary hover:bg-primary/10 disabled:opacity-50"
              >
                Undo remove all
              </button>
            )}
          </div>
        )}
        {room.is_owner && removed.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-muted-foreground">Removed:</span>
            {removed.map((n) => (
              <span key={n} className="inline-flex items-center gap-2 rounded-md border border-border px-2 py-1">
                @{n}
                <button type="button" onClick={() => readd(n)} disabled={busyId === n} className="font-semibold text-primary hover:underline">
                  Add back
                </button>
              </span>
            ))}
          </div>
        )}
        {room.is_owner && (
          <form onSubmit={saveMin} className="mt-3 flex flex-wrap items-center gap-2">
            <Settings className="h-4 w-4 text-muted-foreground" />
            <label className="text-xs text-muted-foreground">Weekly minimum</label>
            <input
              type="number"
              min={0}
              value={minInput}
              onChange={(e) => setMinInput(e.target.value)}
              className="w-24 rounded-md border border-border bg-background px-2 py-1 text-xs"
            />
            <button
              type="submit"
              disabled={savingMin}
              className="rounded-md border border-border px-2 py-1 text-xs font-medium hover:bg-muted disabled:opacity-50"
            >
              {savingMin ? <Loader2 className="h-3 w-3 animate-spin" /> : "Save"}
            </button>
            <button
              type="button"
              onClick={() => bulkPass(eligibleForPass)}
              disabled={bulkBusy || eligibleForPass.length === 0}
              className="rounded-md bg-destructive px-2 py-1 text-xs font-semibold text-destructive-foreground hover:bg-destructive/90 disabled:opacity-50"
              title="Remove all points from every member who reached the minimum and give them a pass"
            >
              {bulkBusy ? "Working…" : `REMOVE MIN PTS (${eligibleForPass.length})`}
            </button>
          </form>
        )}
      </section>

      <div className="flex gap-2 border-b border-border">
        {(["members", "7day"] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`px-3 py-2 text-sm font-medium ${
              tab === t
                ? "border-b-2 border-primary text-primary"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {t === "members" ? "Members" : "7-day streams"}
          </button>
        ))}
      </div>

      {tab === "7day" && (
        <div className="space-y-3">
          {daily.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-muted/30 p-6 text-center text-sm text-muted-foreground">
              No streams counted in the last 7 days yet.
            </div>
          ) : (
            daily.map((d) => (
              <div key={d.user_id} className="rounded-lg border border-border p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-sm font-medium">@{d.username ?? "user"}</p>
                  <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                    {d.total} pts this week
                  </span>
                </div>
                <ul className="mt-2 space-y-1">
                  {d.days.map((day) => (
                    <li
                      key={day.date}
                      className="flex items-center justify-between text-xs text-muted-foreground"
                    >
                      <span>
                        {new Date(`${day.date}T00:00:00`).toLocaleDateString("en-US", {
                          weekday: "long",
                          month: "short",
                          day: "numeric",
                        })}
                      </span>
                      <span className="font-semibold text-foreground">{day.count} pts</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </div>
      )}

      {tab === "members" && room.is_owner && (
        <form onSubmit={add} className="flex flex-col gap-2 sm:flex-row">
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="@username to add to this Team room"
            className="flex-1 rounded-md border border-border bg-background px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={adding || !username.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            {adding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            Add member
          </button>
        </form>
      )}

      {tab === "members" && (loading ? (
        <p className="text-sm text-muted-foreground">Loading room…</p>
      ) : sorted.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-muted/30 p-6 text-center text-sm text-muted-foreground">
          No members in this Team room yet.
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {sorted.map((m) => {
            const min = m.weekly_min || 0;
            const recentlyDeducted = isRecentlyDeducted(m);
            const below = !recentlyDeducted && m.points < min;
            const tracks = (m.track_urls ?? []).filter(Boolean).slice(0, 5);
            const inputs = trackInputs[m.user_id] ?? emptyTracks();
            return (
              <div
                key={m.member_id}
                className={`relative flex flex-col gap-2 rounded-lg border p-3 ${
                  m.is_me ? "border-primary/60 bg-primary/5" : "border-border"
                }`}
              >
                {room.is_owner && m.facebook_url && (
                  <a
                    href={m.facebook_url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-2 rounded-md border border-border px-2 py-1 text-xs font-medium text-[#1877F2] hover:underline"
                  >
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                    <span className="min-w-0 flex-1 truncate">
                      {m.facebook_name ?? m.facebook_url}
                    </span>
                  </a>
                )}

                {room.is_owner && (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      placeholder="Facebook name"
                      value={fbNameInputs[m.user_id] ?? ""}
                      onChange={(e) =>
                        setFbNameInputs((s) => ({ ...s, [m.user_id]: e.target.value }))
                      }
                      className="w-32 rounded-md border border-border bg-background px-2 py-1 text-xs"
                    />
                    <input
                      type="url"
                      placeholder="https://www.facebook.com/..."
                      value={fbUrlInputs[m.user_id] ?? ""}
                      onChange={(e) =>
                        setFbUrlInputs((s) => ({ ...s, [m.user_id]: e.target.value }))
                      }
                      className="min-w-0 flex-1 rounded-md border border-border bg-background px-2 py-1 text-xs"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      disabled={savingFbId === m.user_id}
                      onClick={() => saveFacebook(m.user_id)}
                    >
                      {savingFbId === m.user_id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        "Save FB"
                      )}
                    </Button>
                  </div>
                )}

                <div className="flex items-center gap-3">
                  <Link
                    to="/u/$handle"
                    params={{ handle: m.username ?? m.user_id }}
                    className="flex min-w-0 flex-1 items-center gap-3"
                  >
                    <img
                      src={avatarByUser.get(m.user_id) ?? defaultAvatar}
                      alt=""
                      className="h-12 w-12 shrink-0 rounded-full object-cover"
                      onError={(e) => {
                        e.currentTarget.src = defaultAvatar;
                      }}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">
                        @{m.username ?? "user"}
                        {recentlyDeducted && (
                          <Star className="ml-1 inline h-3 w-3 text-emerald-500" />
                        )}
                        {m.is_me && <span className="ml-2 text-xs text-primary">(you)</span>}
                      </p>
                      <span className="text-xs capitalize text-muted-foreground">
                        {m.account_type}
                      </span>
                    </div>
                  </Link>
                  {room.is_owner && (
                    <button
                      type="button"
                      onClick={() => removeMember(m.member_id, m.username)}
                      disabled={busyId === m.member_id}
                      className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-destructive disabled:opacity-50"
                      aria-label="Remove member"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <div
                  className={`flex items-center justify-between rounded-md px-2 py-1.5 text-xs ${
                    below ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary"
                  }`}
                >
                  <span className="inline-flex items-center gap-1">
                    {below ? (
                      <AlertTriangle className="h-3.5 w-3.5" />
                    ) : (
                      <TrendingUp className="h-3.5 w-3.5" />
                    )}
                    {m.points} pts
                  </span>
                  {(room.is_owner || m.is_me) && (
                    <PointTimelineButton playlistId={room.playlist_id} userId={m.user_id} username={m.username ?? "user"} currentPoints={m.points} spotify={{ mode: "team" }} />
                  )}
                  <span className="inline-flex items-center gap-1">
                    {below ? (
                      <>
                        Below {min}
                        <NoPassStars
                          lastDeductionAt={m.last_deduction_at}
                          joinedAt={(m as any).created_at ?? null}
                          periodDays={periodDays}
                          slot={schedule?.slot ?? null}
                        />
                        {autoRemovedIds.includes(m.user_id) && !pendingRestoreIds.includes(m.user_id) && (
                          <span
                            className="ml-1 rounded-full bg-destructive/15 px-1.5 py-0.5 text-[10px] font-medium text-destructive"
                            title="Tracks were taken off the Spotify playlist. They return automatically after a pass."
                          >
                            Tracks removed
                          </span>
                        )}
                        {pendingRestoreIds.includes(m.user_id) && (
                          <span
                            className="ml-1 rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-medium text-primary"
                            title="This member has a pass. Their tracks are not back on the Spotify playlist yet — they are added on the next room sync. If you already added them yourself, they won't be added twice."
                          >
                            Re-add pending
                          </span>
                        )}
                      </>
                    ) : (
                      <>
                        Pass
                        {(pendingRestoreIds.includes(m.user_id) || autoRemovedIds.includes(m.user_id)) && (
                          <span
                            className="ml-1 rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-medium text-primary"
                            title="This member has a pass. Their tracks are not back on the Spotify playlist yet — they are added on the next room sync. If you already added them yourself, they won't be added twice."
                          >
                            Re-add pending
                          </span>
                        )}
                      </>
                    )}
                  </span>
                </div>

                {room.is_owner && (
                  <div className="rounded-md border border-primary/40 bg-primary/5 p-2">
                    <label
                      htmlFor={`give-points-${m.user_id}`}
                      className="mb-1.5 block text-xs font-semibold text-foreground"
                    >
                      Give points to @{m.username ?? "user"}
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        id={`give-points-${m.user_id}`}
                        type="number"
                        min={1}
                        inputMode="numeric"
                        placeholder="Points"
                        value={pointInputs[m.user_id] ?? ""}
                        onChange={(e) =>
                          setPointInputs((s) => ({ ...s, [m.user_id]: e.target.value }))
                        }
                        className="min-w-0 flex-1 rounded-md border border-border bg-background px-2 py-2 text-sm"
                      />
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => adjust(m.user_id, 1)}
                        disabled={busyId === m.user_id}
                      >
                        {busyId === m.user_id ? (
                          <Loader2 className="animate-spin" />
                        ) : (
                          <Plus />
                        )}
                        Give points
                      </Button>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => adjust(m.user_id, -1)}
                      disabled={busyId === m.user_id}
                      className="mt-1 h-7 px-1.5 text-destructive hover:text-destructive"
                    >
                      <Minus /> Remove points
                    </Button>
                    {!recentlyDeducted && m.points >= min && m.points > 0 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        onClick={() => removeAll(m.user_id, m.username, m.weekly_min || 0)}
                        disabled={busyId === m.user_id}
                        className="mt-1 ml-2 h-7"
                      >
                        REMOVE MIN PTS
                      </Button>
                    )}
                  </div>
                )}

                {m.spotify_artist_url ? (
                  <a
                    href={m.spotify_artist_url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-2 rounded-md border border-border px-2 py-1.5 text-xs hover:border-primary/50"
                  >
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1 truncate">
                      Follow artist: {m.spotify_artist_name ?? m.spotify_artist_url}
                    </span>
                  </a>
                ) : (
                  <div className="rounded-md border border-dashed border-border px-2 py-1.5 text-xs text-muted-foreground">
                    No Spotify artist link yet
                  </div>
                )}

                {tracks.map((u, i) => (
                  <a
                    key={`${m.user_id}-t-${i}`}
                    href={u}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-2 rounded-md border border-border px-2 py-1.5 text-xs hover:border-primary/50"
                  >
                    <Music className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1 truncate text-primary underline-offset-2 hover:underline">
                      Track {i + 1}
                    </span>
                  </a>
                ))}

                {room.is_owner && (
                  <div className="space-y-1 border-t border-border pt-2">
                    <input
                      type="url"
                      placeholder="https://open.spotify.com/artist/..."
                      value={artistInputs[m.user_id] ?? ""}
                      onChange={(e) =>
                        setArtistInputs((s) => ({ ...s, [m.user_id]: e.target.value }))
                      }
                      className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs"
                    />
                    {inputs.map((val, i) => (
                      <input
                        key={`${m.user_id}-in-${i}`}
                        type="url"
                        placeholder={`Track link ${i + 1}`}
                        value={val}
                        onChange={(e) =>
                          setTrackInputs((s) => {
                            const next = [...(s[m.user_id] ?? emptyTracks())];
                            next[i] = e.target.value;
                            return { ...s, [m.user_id]: next };
                          })
                        }
                        className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs"
                      />
                    ))}
                    <button
                      type="button"
                      onClick={() => saveLinks(m.user_id)}
                      disabled={savingLinksId === m.user_id}
                      className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs font-medium hover:border-primary hover:text-primary disabled:opacity-50"
                    >
                      {savingLinksId === m.user_id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Plus className="h-3.5 w-3.5" />
                      )}
                      Save links
                    </button>

                  </div>
                )}
              </div>
            );
          })}
        </div>
      ))}

      {room.is_owner && history.length > 0 && (
        <div className="mt-6 rounded-lg border border-border p-4">
          <h3 className="text-sm font-semibold">Points you&apos;ve given</h3>
          <ul className="mt-2 space-y-1.5">
            {history.map((h) => (
              <li
                key={h.id}
                className="flex items-center justify-between gap-2 text-xs text-muted-foreground"
              >
                <span className="min-w-0 truncate">
                  <span className={h.delta > 0 ? "font-semibold text-primary" : "font-semibold text-destructive"}>
                    {h.delta > 0 ? `+${h.delta}` : h.delta} pts
                  </span>{" "}
                  to @{h.username ?? "unknown"}
                  {h.reason ? ` — ${h.reason}` : ""}
                </span>
                <span className="shrink-0">
                  {new Date(h.created_at).toLocaleDateString("en-US", {
                    day: "numeric",
                    month: "short",
                  })}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
