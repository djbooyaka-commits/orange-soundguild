import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Inbox, Check, X, Loader2, AlertTriangle } from "lucide-react";
import {
  addCuratorSubmissionToSpotify,
  listCuratorSubmissionsForMe,
  markCuratorSubmissionAdded,
  reviewCuratorSubmission,
} from "@/lib/api/curator-submissions.functions";
import { toast } from "sonner";

type Row = {
  id: string;
  playlist_name: string;
  submitter_username: string;
  spotify_track_url: string;
  spotify_track_name: string | null;
  cost_points: number;
  followed_all_artists: boolean;
  status: "pending" | "approved" | "rejected";
  curator_note: string | null;
  created_at: string;
  reviewed_at?: string | null;
  added_to_spotify?: boolean;
  spotify_error?: string | null;
};

function describeError(err?: string | null): string {
  if (err === "helper_only") return "Helper-only playlist: this track is waiting in your Spotify Helper.";
  if (!err) return "Spotify did not add this track. Add it again or add it by hand.";
  if (err.includes("not_connected") || err.includes("reconnect") || err.includes("unauthorized"))
    return "Your Spotify link expired or is missing. Reconnect Spotify, then press Add to Spotify.";
  if (err.includes("rate_limited")) return "Spotify was busy. Press Add to Spotify again in a minute.";
  if (err.includes("owned_by") || err.includes("forbidden") || err.includes("not_accessible"))
    return "Spotify refused: the connected account cannot edit this playlist.";
  if (err.includes("not_found")) return "Spotify could not find that playlist or track.";
  return `Spotify rejected the add (${err}). Add the track by hand.`;
}

export function CuratorSubmissionsQueue() {
  const listFn = useServerFn(listCuratorSubmissionsForMe);
  const reviewFn = useServerFn(reviewCuratorSubmission);
  const addToSpotifyFn = useServerFn(addCuratorSubmissionToSpotify);
  const markAddedFn = useServerFn(markCuratorSubmissionAdded);
  const [rows, setRows] = useState<Row[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const refresh = async () => {
    const data = await listFn();
    setRows((data ?? []) as Row[]);
  };

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const showAutoAddToast = (autoAdd: any) => {
    if (autoAdd?.added) {
      toast.success("Track added to your Spotify playlist");
    } else if (autoAdd?.alreadyOnPlaylist) {
      toast.success("Track was already on your Spotify playlist");
    } else if (autoAdd?.error === "spotify_not_connected") {
      toast.error("Reconnect Spotify to add tracks to your playlist.");
    } else if (autoAdd?.error === "spotify_missing_playlist_scope") {
      toast.error("Reconnect Spotify to allow playlist adding.");
    } else if (autoAdd?.error === "spotify_refresh_failed_reconnect") {
      toast.error("Spotify session expired. Disconnect and reconnect Spotify.");
    } else if (autoAdd?.error === "spotify_playlist_owned_by_another_account") {
      toast.error("That playlist is owned by another Spotify account. Add a playlist from the Spotify account you connected.");
    } else if (autoAdd?.error === "spotify_playlist_not_accessible") {
      toast.error("Spotify blocked access to that playlist. Make sure it belongs to your connected Spotify account.");
    } else if (autoAdd?.error === "spotify_playlist_not_found") {
      toast.error("Spotify could not find that playlist. Remove it and add the correct playlist link again.");
    } else if (autoAdd?.error === "spotify_forbidden_not_owner_or_collaborator") {
      toast.error("Spotify rejected the add: the connected Spotify account does not have edit access to this playlist.");
    } else if (autoAdd?.error === "spotify_collaborative_write_forbidden") {
      toast.error("Spotify says this playlist is collaborative, but this connected account still cannot edit it through the Spotify API. Open Spotify and make sure this exact account can add tracks to the playlist.");
    } else if (autoAdd?.error === "spotify_owner_write_forbidden_reconnect") {
      toast.error("Spotify rejected editing this playlist even for the connected owner account. Disconnect and reconnect Spotify, then try again.");
    } else if (typeof autoAdd?.error === "string" && autoAdd.error.startsWith("spotify_playlist_owned_by:")) {
      const ownerId = autoAdd.error.split(":")[1];
      toast.error(`This playlist is owned by Spotify user "${ownerId}", not your connected account. Remove it here and re-add from that Spotify account, or make yourself a collaborator on it.`);
    } else if (autoAdd?.error === "spotify_forbidden_check_ownership_or_scope") {
      toast.error("Couldn't add to Spotify: reconnect Spotify or make sure you can edit this playlist.");
    } else if (autoAdd?.error) {
      toast.error(`Couldn't auto-add to Spotify (${autoAdd.error}).`);
    } else {
      toast.success("Approved");
    }
  };

  const act = async (id: string, approve: boolean) => {
    setBusyId(id);
    try {
      const res: any = await reviewFn({ data: { id, approve, note: notes[id] } });
      if (approve) {
        toast.success("Approved");
        showAutoAddToast(res?.autoAdd);
      } else {
        toast.success("Rejected");
      }
      await refresh();
    } catch (e: any) {
      toast.error(e?.message ?? "Failed");
    } finally {
      setBusyId(null);
    }
  };

  const addApprovedToSpotify = async (id: string) => {
    setBusyId(id);
    try {
      const res: any = await addToSpotifyFn({ data: { id } });
      showAutoAddToast(res?.autoAdd);
      await refresh();
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to add to Spotify");
    } finally {
      setBusyId(null);
    }
  };

  const markAdded = async (id: string) => {
    setBusyId(id);
    try {
      await markAddedFn({ data: { id } });
      toast.success("Marked as added");
      await refresh();
    } catch (e: any) {
      toast.error(e?.message ?? "Failed");
    } finally {
      setBusyId(null);
    }
  };

  const cutoff = Date.now() - 15 * 24 * 60 * 60 * 1000;
  const recent = rows.filter((r) => new Date(r.created_at).getTime() >= cutoff);
  const pending = recent.filter((r) => r.status === "pending");
  const notAdded = rows
    .filter((r) => r.status === "approved" && !r.added_to_spotify)
    .sort(
      (a, b) =>
        new Date(b.reviewed_at ?? b.created_at).getTime() -
        new Date(a.reviewed_at ?? a.created_at).getTime(),
    );
  const past = recent.filter(
    (r) => r.status === "rejected" || (r.status === "approved" && r.added_to_spotify),
  );

  return (
    <div className="rounded-xl border border-border bg-card p-5">
      <div className="flex items-center gap-3">
        <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Inbox className="h-5 w-5" />
        </span>
        <div>
          <h2 className="font-semibold">Track submissions</h2>
          <p className="text-sm text-muted-foreground">
            Fans spent points earned on your playlists to submit these tracks. New submissions are
            approved and added to your Spotify playlist automatically. If Spotify can&apos;t take one,
            it shows under &quot;Needs adding&quot;.
          </p>
        </div>
      </div>

      {pending.length === 0 ? (
        <div className="mt-4 rounded-md border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
          No pending submissions.
        </div>
      ) : (
        <ul className="mt-4 space-y-3">
          {pending.map((s) => (
            <li key={s.id} className="rounded-md border border-border p-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <a
                    href={s.spotify_track_url}
                    target="_blank"
                    rel="noreferrer"
                    className="truncate text-sm font-medium hover:underline"
                  >
                    {s.spotify_track_name ?? s.spotify_track_url}
                  </a>
                  <p className="text-xs text-muted-foreground">
                    From @{s.submitter_username} → {s.playlist_name} · spent {s.cost_points} pts
                    {s.followed_all_artists ? " (follow bonus)" : ""}
                  </p>
                </div>
              </div>
              <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  placeholder="Optional note to the submitter"
                  value={notes[s.id] ?? ""}
                  onChange={(e) => setNotes((n) => ({ ...n, [s.id]: e.target.value }))}
                  className="flex-1 rounded-md border border-border bg-background px-2 py-1 text-xs"
                />
                <div className="flex gap-2">
                  <button
                    onClick={() => act(s.id, true)}
                    disabled={busyId === s.id}
                    className="inline-flex items-center gap-1 rounded-md bg-emerald-500/90 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                  >
                    {busyId === s.id ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Check className="h-3 w-3" />
                    )}
                    Approve
                  </button>
                  <button
                    onClick={() => act(s.id, false)}
                    disabled={busyId === s.id}
                    className="inline-flex items-center gap-1 rounded-md bg-destructive px-3 py-1 text-xs font-semibold text-destructive-foreground hover:bg-destructive/90 disabled:opacity-50"
                  >
                    <X className="h-3 w-3" />
                    Reject
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {notAdded.length > 0 && (
        <div className="mt-4 rounded-md border border-amber-500/40 bg-amber-500/5 p-3">
          <p className="flex items-center gap-2 text-sm font-semibold text-amber-600 dark:text-amber-400">
            <AlertTriangle className="h-4 w-4" />
            Needs adding to your playlist ({notAdded.length})
          </p>
          <ul className="mt-2 space-y-2">
            {notAdded.map((s) => (
              <li key={s.id} className="rounded-md border border-border bg-card p-2 text-xs">
                <a
                  href={s.spotify_track_url}
                  target="_blank"
                  rel="noreferrer"
                  className="block truncate text-sm font-medium hover:underline"
                >
                  {s.spotify_track_name ?? s.spotify_track_url}
                </a>
                <p className="truncate text-muted-foreground">
                  From @{s.submitter_username} → {s.playlist_name}
                  {s.reviewed_at ? ` · approved ${new Date(s.reviewed_at).toLocaleString()}` : ""}
                </p>
                <p className="mt-1 text-amber-600 dark:text-amber-400">{describeError(s.spotify_error)}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    onClick={() => addApprovedToSpotify(s.id)}
                    disabled={busyId === s.id}
                    className="inline-flex items-center gap-1 rounded-md bg-emerald-500/90 px-2 py-1 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                  >
                    {busyId === s.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                    Add to Spotify
                  </button>
                  <button
                    onClick={() => markAdded(s.id)}
                    disabled={busyId === s.id}
                    className="rounded-md border border-border px-2 py-1 font-semibold hover:bg-muted disabled:opacity-50"
                  >
                    Added it myself
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {past.length > 0 && (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer text-muted-foreground">
            History ({past.length})
          </summary>
          <ul className="mt-2 space-y-2">
            {past.slice(0, 20).map((s) => (
              <li
                key={s.id}
                className="flex items-center justify-between gap-3 rounded-md border border-border p-2 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <a
                    href={s.spotify_track_url}
                    target="_blank"
                    rel="noreferrer"
                    className="truncate hover:underline"
                  >
                    {s.spotify_track_name ?? s.spotify_track_url}
                  </a>
                  <p className="truncate text-muted-foreground">
                    From @{s.submitter_username} → {s.playlist_name}
                    {s.reviewed_at
                      ? `${s.status === "approved" ? " · added " : " · reviewed "}${new Date(s.reviewed_at).toLocaleDateString()}`
                      : ""}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span
                    className={`rounded-full px-2 py-0.5 font-medium ${
                      s.status === "approved"
                        ? "bg-emerald-500/15 text-emerald-500"
                        : "bg-destructive/15 text-destructive"
                    }`}
                  >
                    {s.status}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
