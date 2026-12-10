import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ListChecks, Music, Pencil, Plus, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import {
  addPastedSongList, addRotationArtist, getPastedSongList, getTodayRotationPicks, listRotationArtists,
  listRotationPlaylists, removeRotationArtist, updateRotationArtistExclusions,
} from "@/lib/api/spotify-helper-artists.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

export function RotationArtistsPanel() {
  const qc = useQueryClient();
  const list = useServerFn(listRotationArtists);
  const playlistList = useServerFn(listRotationPlaylists);
  const add = useServerFn(addRotationArtist);
  const remove = useServerFn(removeRotationArtist);
  const updateExclusions = useServerFn(updateRotationArtistExclusions);
  const today = useServerFn(getTodayRotationPicks);
  const [link, setLink] = useState("");
  const [showPicks, setShowPicks] = useState(false);
  const [openSource, setOpenSource] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string[]>>({});
  const paste = useServerFn(addPastedSongList);
  const [listName, setListName] = useState("");
  const [pasted, setPasted] = useState("");
  const loadPasted = useServerFn(getPastedSongList);
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);

  const artists = useQuery({ queryKey: ["rotation-artists"], queryFn: () => list() });
  const playlists = useQuery({ queryKey: ["rotation-playlists"], queryFn: () => playlistList() });
  const picks = useQuery({ queryKey: ["rotation-picks"], queryFn: () => today(), enabled: showPicks, staleTime: 60_000 });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["rotation-artists"] });
    void qc.invalidateQueries({ queryKey: ["rotation-picks"] });
  };
  const pasteM = useMutation({
    mutationFn: () => paste({ data: { name: listName, text: pasted, ...(editing ? { sourceId: editing.id } : {}) } }),
    onSuccess: (r) => { setPasted(""); setListName(""); setEditing(null); toast.success(`${r.replaced ? "Updated" : "Saved"} "${r.name}" with ${r.count} songs`); refresh(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save list"),
  });
  const editM = useMutation({
    mutationFn: (artistId: string) => loadPasted({ data: { artistId } }),
    onSuccess: (r) => {
      setEditing({ id: r.artistId, name: r.name }); setListName(r.name); setPasted(r.text);
      document.getElementById("pasted-song-list-form")?.scrollIntoView({ behavior: "smooth", block: "center" });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not load that list"),
  });
  const addM = useMutation({
    mutationFn: (l: string) => add({ data: { link: l } }),
    onSuccess: (a) => { setLink(""); toast.success(`Added ${a.artist_name || "source"}`); refresh(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not add source"),
  });
  const removeM = useMutation({
    mutationFn: (artistId: string) => remove({ data: { artistId } }),
    onSuccess: () => { setOpenSource(null); refresh(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not remove source"),
  });
  const exclusionsM = useMutation({
    mutationFn: (input: { artistId: string; excludedPlaylistIds: string[] }) => updateExclusions({ data: input }),
    onSuccess: (result) => {
      setDrafts((current) => ({ ...current, [result.artistId]: result.excludedPlaylistIds }));
      toast.success("Playlist choices saved; today's unconfirmed picks for this source were refreshed");
      refresh();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save playlist choices"),
  });

  const toggleSource = (artistId: string, excluded: string[]) => {
    setOpenSource((current) => current === artistId ? null : artistId);
    setDrafts((current) => ({ ...current, [artistId]: current[artistId] ?? excluded }));
  };

  return (
    <div className="mt-4 border-t border-border pt-4">
      <h3 className="font-semibold">Song sources in rotation</h3>
      <p className="mt-1 text-xs text-muted-foreground">Each source adds one different song per day to each enabled playlist. Four sources means four songs per playlist.</p>
      <form
        className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-2"
        onSubmit={(e) => { e.preventDefault(); if (link.trim()) addM.mutate(link); }}
      >
        <Input value={link} onChange={(e) => setLink(e.target.value)} aria-label="Spotify song source" placeholder="Spotify artist or playlist link" />
        <Button type="submit" size="sm" disabled={addM.isPending || !link.trim()} className="shrink-0"><Plus /> Add</Button>
      </form>
      <form id="pasted-song-list-form" className="mt-3 space-y-2 rounded-md border border-border bg-muted/30 p-3"
        onSubmit={(e) => { e.preventDefault(); if (listName.trim() && pasted.trim()) pasteM.mutate(); }}>
        <p className="text-sm font-medium">{editing ? `Editing "${editing.name}"` : "Paste songs (fastest, no Spotify busy errors)"}</p>
        {editing && <p className="text-xs text-muted-foreground">Add, delete or change the song links below, or rename the list, then save.</p>}
        <p className="text-xs text-muted-foreground">In the Spotify app open an artist's playlist, click a song, press Ctrl+A then Ctrl+C, and paste here. Use the same name again to replace a list.</p>
        <Input value={listName} onChange={(e) => setListName(e.target.value)} aria-label="List name" placeholder="List name, e.g. OM BooyakaMix" maxLength={80} />
        <Textarea value={pasted} onChange={(e) => setPasted(e.target.value)} aria-label="Pasted Spotify songs" placeholder="https://open.spotify.com/track/…" rows={4} />
        <Button type="submit" size="sm" disabled={pasteM.isPending || !listName.trim() || !pasted.trim()}><Plus /> {editing ? "Save changes" : "Save pasted songs"}</Button>
        {editing && <Button type="button" size="sm" variant="ghost" className="ml-2" onClick={() => { setEditing(null); setListName(""); setPasted(""); }}>Cancel</Button>}
      </form>
      <ul className="mt-3 space-y-2">
        {artists.isLoading && <li className="text-sm text-muted-foreground">Loading…</li>}
        {artists.data?.length === 0 && <li className="text-sm text-muted-foreground">No song sources yet.</li>}
        {artists.data?.map((a) => {
          const excluded = drafts[a.artist_id] ?? a.excluded_playlist_ids;
          const enabledCount = playlists.data?.filter((p) => !excluded.includes(p.id)).length;
          const open = openSource === a.artist_id;
          return (
            <li key={a.artist_id} className="rounded-md border border-border bg-background px-3 py-2">
              <div className="flex flex-wrap items-center gap-2">
                {a.source_type === "pasted" ? (
                  <span className="min-w-0 flex-1 truncate text-sm">{a.artist_name}<span className="ml-2 text-xs text-muted-foreground">Pasted songs</span></span>
                ) : (
                  <a href={`https://open.spotify.com/${a.source_type}/${a.artist_id}`} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-sm hover:underline">
                    {a.artist_name || a.artist_id}
                    <span className="ml-2 text-xs text-muted-foreground">{a.source_type === "playlist" ? "Playlist" : "Artist"}</span>
                  </a>
                )}
                <Button size="sm" variant="outline" className="h-7 px-2 text-xs" aria-expanded={open}
                  onClick={() => toggleSource(a.artist_id, a.excluded_playlist_ids)}>
                  <ListChecks /> Playlists{enabledCount === undefined || !playlists.data ? "" : ` (${enabledCount}/${playlists.data.length})`}
                </Button>
                {a.source_type === "pasted" && (
                  <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={editM.isPending}
                    aria-label={`Edit ${a.artist_name || "list"}`} onClick={() => editM.mutate(a.artist_id)}>
                    <Pencil /> Edit
                  </Button>
                )}
                <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0" aria-label={`Remove ${a.artist_name || a.artist_id}`}
                  disabled={removeM.isPending} onClick={() => removeM.mutate(a.artist_id)}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
              {open && (
                <div className="mt-3 border-t border-border pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-muted-foreground">Checked playlists receive one daily song from {a.artist_name || "this source"}.</p>
                    <div className="flex gap-1">
                      <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs"
                        onClick={() => setDrafts((current) => ({ ...current, [a.artist_id]: [] }))}>All</Button>
                      <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs"
                        onClick={() => setDrafts((current) => ({ ...current, [a.artist_id]: playlists.data?.map((p) => p.id) ?? [] }))}>None</Button>
                    </div>
                  </div>
                  {playlists.isLoading && <p className="mt-2 text-sm text-muted-foreground">Loading playlists…</p>}
                  {playlists.error && <p className="mt-2 text-sm text-destructive">Could not load your playlists.</p>}
                  <div className="mt-2 grid max-h-64 gap-1 overflow-y-auto pr-1 sm:grid-cols-2">
                    {playlists.data?.map((playlist) => {
                      const checked = !excluded.includes(playlist.id);
                      return (
                        <label key={playlist.id} className="flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-muted/60">
                          <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-primary" checked={checked}
                            onChange={() => setDrafts((current) => {
                              const currentExcluded = current[a.artist_id] ?? a.excluded_playlist_ids;
                              const next = checked ? [...currentExcluded, playlist.id] : currentExcluded.filter((id) => id !== playlist.id);
                              return { ...current, [a.artist_id]: next };
                            })} />
                          <span className="min-w-0 break-words">{playlist.name}</span>
                        </label>
                      );
                    })}
                  </div>
                  <Button type="button" size="sm" className="mt-3" disabled={exclusionsM.isPending || !playlists.data}
                    onClick={() => exclusionsM.mutate({ artistId: a.artist_id, excludedPlaylistIds: excluded })}>
                    {exclusionsM.isPending ? "Saving…" : "Save playlist choices"}
                  </Button>
                </div>
              )}
            </li>
          );
        })}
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
