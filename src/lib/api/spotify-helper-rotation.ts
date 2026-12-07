export type RotationTrack = { id: string; name: string };
export type RotationPlaylist = { id: string; spotify_playlist_id: string; name: string };
export type DailyPick = {
  id: string; playlistId: string; playlistSpotifyId: string;
  trackId: string; name: string; confirmed: boolean;
  sourceId: string; sourceName: string;
};
export type RotationSource = {
  id: string; name: string; catalog: RotationTrack[];
  /** Spotify playlist IDs enabled for this source; omitted means every managed playlist. */
  playlistIds?: string[];
};

/** Randomized maximum matching: scarce choices must not waste a usable track. */
export function allocateDailyTracks(
  playlists: RotationPlaylist[], catalog: RotationTrack[],
  present: Map<string, Set<string>>, reserved = new Map<string, Set<string>>(),
  random: () => number = Math.random,
): DailyPick[] {
  const uniquePlaylists = [...new Map(playlists.map((p) => [p.spotify_playlist_id, p])).values()];
  const shuffled = [...new Map(catalog.map((t) => [t.id, t])).values()];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const a = shuffled[i], b = shuffled[j];
    if (a && b) { shuffled[i] = b; shuffled[j] = a; }
  }
  const choices = new Map(uniquePlaylists.map((p) => [p.id, shuffled.filter((t) =>
    !present.get(p.spotify_playlist_id)?.has(t.id) && !reserved.get(p.spotify_playlist_id)?.has(t.id))]));
  const assigned = new Map<string, RotationPlaylist>();
  function match(p: RotationPlaylist, visited: Set<string>): boolean {
    for (const t of choices.get(p.id) ?? []) {
      if (visited.has(t.id)) continue;
      visited.add(t.id);
      const previous = assigned.get(t.id);
      if (!previous || match(previous, visited)) { assigned.set(t.id, p); return true; }
    }
    return false;
  }
  for (const p of uniquePlaylists) match(p, new Set());
  return [...assigned].map(([trackId, p]) => ({
    id: crypto.randomUUID(), playlistId: p.id, playlistSpotifyId: p.spotify_playlist_id,
    trackId, name: `Daily artist track: ${shuffled.find((t) => t.id === trackId)?.name ?? trackId}`,
    confirmed: false, sourceId: "", sourceName: "",
  }));
}

/** Gives every source its own allocation pass: four sources means four tracks per enabled playlist. */
export function allocateDailyTracksForSources(
  playlists: RotationPlaylist[], sources: RotationSource[],
  present: Map<string, Set<string>>, reserved = new Map<string, Set<string>>(),
  random: () => number = Math.random,
): DailyPick[] {
  const uniquePlaylists = [...new Map(playlists.map((p) => [p.spotify_playlist_id, p])).values()];
  const occupied = new Map([...reserved].map(([id, ids]) => [id, new Set(ids)]));
  const picks: DailyPick[] = [];
  for (const source of sources) {
    const enabled = source.playlistIds
      ? uniquePlaylists.filter((p) => source.playlistIds?.includes(p.spotify_playlist_id))
      : uniquePlaylists;
    const allocated = allocateDailyTracks(enabled, source.catalog, present, occupied, random);
    for (const pick of allocated) {
      picks.push({
        ...pick, sourceId: source.id, sourceName: source.name,
        name: `${pick.name}${source.name ? ` — ${source.name}` : ""}`,
      });
      const ids = occupied.get(pick.playlistSpotifyId) ?? new Set<string>();
      ids.add(pick.trackId);
      occupied.set(pick.playlistSpotifyId, ids);
    }
  }
  return picks;
}

/** Daily reset follows the owner's UTC+8 calendar, not the server's timezone. */
export function rotationDay(now = new Date()): string {
  return new Date(now.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
/** Accepts open.spotify.com/artist/<id> links, spotify:artist:<id> URIs or a bare 22-char ID. */
export function parseSpotifyArtistId(input: string): string | null {
  const source = parseSpotifyRotationSource(input);
  return source?.type === 'artist' ? source.id : null;
}

export function parseSpotifyRotationSource(input: string): { type: 'artist' | 'playlist'; id: string } | null {
  const s = input.trim();
  if (/^[A-Za-z0-9]{22}$/.test(s)) return { type: 'artist', id: s };
  const uri = s.match(/^spotify:(artist|playlist):([A-Za-z0-9]{22})$/);
  if (uri?.[2]) return { type: uri[1] === 'playlist' ? 'playlist' : 'artist', id: uri[2] };
  try {
    const url = new URL(s);
    if (url.protocol !== 'https:' || url.hostname !== 'open.spotify.com') return null;
    const match = url.pathname.match(/^\/(?:intl-[a-z]{2}\/)?(artist|playlist)\/([A-Za-z0-9]{22})\/?$/);
    return match?.[2] ? { type: match[1] === 'playlist' ? 'playlist' : 'artist', id: match[2] } : null;
  } catch { return null; }
}

/** Pulls every Spotify track ID out of text copied from the Spotify app (Ctrl+A, Ctrl+C), deduped in order. */
export function parseSpotifyTrackIds(text: string): string[] {
  const ids = new Set<string>();
  for (const m of text.matchAll(/(?:open\.spotify\.com\/(?:intl-[a-z]{2}\/)?track\/|spotify:track:)([A-Za-z0-9]{22})/g)) {
    if (m[1]) ids.add(m[1]);
  }
  return [...ids];
}
