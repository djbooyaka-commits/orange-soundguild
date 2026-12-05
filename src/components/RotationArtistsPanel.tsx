import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Music, Plus, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import {
  addRotationArtist, getTodayRotationPicks, listRotationArtists, removeRotationArtist,
} from "@/lib/api/spotify-helper-artists.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function RotationArtistsPanel() {
  const qc = useQueryClient();
  const list = useServerFn(listRotationArtists);
  const add = useServerFn(addRotationArtist);
  const remove = useServerFn(removeRotationArtist);
  const today = useServerFn(getTodayRotationPicks);
  const [link, setLink] = useState("");
  const [showPicks, setShowPicks] = useState(false);

  const artists = useQuery({ queryKey: ["rotation-artists"], queryFn: () => list() });
  const picks = useQuery({ queryKey: ["rotation-picks"], queryFn: () => today(), enabled: showPicks, staleTime: 60_000 });
  const refresh = () => { void qc.invalidateQueries({ queryKey: ["rotation-artists"] }); void qc.invalidateQueries({ queryKey: ["rotation-picks"] }); };

  const addM = useMutation({
    mutationFn: (l: string) => add({ data: { link: l } }),
    onSuccess: (a) => { setLink(""); toast.success(`Added ${a.artist_name || "artist"}`); refresh(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not add artist"),
  });
  const removeM = useMutation({
    mutationFn: (artistId: string) => remove({ data: { artistId } }),
    onSuccess: refresh,
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not remove artist"),
  });

  return (
    <div className="mt-4 border-t border-border pt-4">
      <h3 className="font-semibold">Artists in rotation</h3>
      <p className="text-sm text-muted-foreground">
        Every day each of your Spotify playlists gets 1 random song from these artists that it doesn't have yet — a different song for each playlist. It shows up in the Helper when you press Load queue.
      </p>
      <form
        className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-2"
        onSubmit={(e) => { e.preventDefault(); if (link.trim()) addM.mutate(link); }}
      >
        <Input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Spotify artist link, e.g. open.spotify.com/artist/…" />
        <Button type="submit" size="sm" disabled={addM.isPending || !link.trim()} className="shrink-0"><Plus /> Add</Button>
      </form>
      <ul className="mt-3 space-y-1">
        {artists.isLoading && <li className="text-sm text-muted-foreground">Loading…</li>}
        {artists.data?.length === 0 && <li className="text-sm text-muted-foreground">No artists yet.</li>}
        {artists.data?.map((a) => (
          <li key={a.artist_id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-md border border-border bg-background px-3 py-1.5">
            <a href={`https://open.spotify.com/artist/${a.artist_id}`} target="_blank" rel="noreferrer" className="truncate text-sm hover:underline">
              {a.artist_name || a.artist_id}
            </a>
            <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0" aria-label="Remove artist"
              disabled={removeM.isPending} onClick={() => removeM.mutate(a.artist_id)}>
              <X className="h-4 w-4" />
            </Button>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => (showPicks ? void picks.refetch() : setShowPicks(true))} disabled={picks.isFetching}>
          {showPicks ? <RefreshCw className={picks.isFetching ? "animate-spin" : ""} /> : <Music />} {showPicks ? "Refresh" : "Show today's songs"}
        </Button>
      </div>
      {showPicks && (
        <div className="mt-3">
          {picks.isFetching && !picks.data && <p className="text-sm text-muted-foreground">Checking your playlists… this can take a little while the first time.</p>}
          {picks.data?.error && <p className="text-sm text-destructive">{picks.data.error}</p>}
          {picks.data && !picks.data.error && (
            <>
              <p className="text-sm text-muted-foreground">
                {picks.data.picks.length} song(s) waiting today across {picks.data.playlistCount} playlist(s). Songs already added today disappear from this list.
              </p>
              <ul className="mt-2 max-h-80 space-y-1 overflow-y-auto">
                {picks.data.picks.map((p) => (
                  <li key={p.id} className="rounded-md border border-border bg-background px-3 py-1.5 text-sm">
                    <div className="truncate font-medium">{p.track}</div>
                    <div className="truncate text-xs text-muted-foreground">→ {p.playlist}</div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}
