import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '@/integrations/supabase/types';
import { getBetaAccessToken } from './beta-spotify.server';
import { allocateDailyTracksForSources, rotationDay, type DailyPick, type RotationPlaylist, type RotationSource, type RotationTrack } from './spotify-helper-rotation';

type Client = SupabaseClient<Database>;
type Page = { items?: unknown[]; next?: string | null };
const idPattern = /^[A-Za-z0-9]{22}$/;
class SpotifyReadError extends Error {
  retryAt: string | null;
  constructor(status: number, retryAfter: string | null) {
    super(status === 429 ? 'Spotify is busy. Daily artist shuffle progress is saved; load the queue again later.' : `Daily artist shuffle: Spotify returned ${status}. Retry later${status === 401 ? ' or reconnect Spotify on your profile' : ''}.`);
    this.retryAt = status === 429 ? new Date(Date.now() + Math.max(60, Number(retryAfter) || 60) * 1000).toISOString() : null;
  }
}
function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {};
}
async function spotifyPage(url: string, token: string): Promise<Page> {
  if (!url.startsWith('https://api.spotify.com/v1/')) throw new Error('Invalid Spotify page');
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) {
    console.error('Spotify daily shuffle read failed', new URL(url).pathname, res.status, await res.text());
    throw new SpotifyReadError(res.status, res.headers.get('retry-after'));
  }
  return await res.json() as Page;
}
async function pages(url: string, token: string): Promise<unknown[]> {
  let next: string | null = url;
  const out: unknown[] = [];
  for (let i = 0; next && i < 200; i++) {
    const page = await spotifyPage(next, token);
    if (!Array.isArray(page.items)) throw new Error('Daily artist shuffle: Spotify returned an incomplete list; no tracks were selected.');
    out.push(...page.items);
    next = page.next ?? null;
  }
  if (next) throw new Error('Daily artist shuffle: list too large to verify safely.');
  return out;
}
export async function fetchArtistCatalog(artistId: string, token: string): Promise<RotationTrack[]> {
  const albums = await pages(`https://api.spotify.com/v1/artists/${artistId}/albums?include_groups=album,single,appears_on,compilation&limit=10`, token);
  const tracks = new Map<string, RotationTrack>();
  for (const albumId of new Set(albums.map((a) => record(a)['id']).filter((id): id is string => typeof id === 'string' && idPattern.test(id)))) {
    for (const raw of await pages(`https://api.spotify.com/v1/albums/${albumId}/tracks?limit=50`, token)) {
      const t = record(raw), id = t['id'], artists = t['artists'];
      if (typeof id === 'string' && idPattern.test(id) && Array.isArray(artists) && artists.some((a) => record(a)['id'] === artistId)) {
        tracks.set(id, { id, name: typeof t['name'] === 'string' ? t['name'] : id });
      }
    }
  }
  return [...tracks.values()];
}
async function cachedArtistCatalog(db: Client, ownerId: string, artistId: string, token: string, start = Date.now()): Promise<RotationTrack[]> {
  const saved = await db.from('spotify_helper_artist_catalog_cache').select('*').eq('owner_id', ownerId).eq('artist_id', artistId).maybeSingle();
  if (saved.error) throw new Error('Could not read saved artist catalog');
  let cache = saved.data;
  if (cache?.retry_at && Date.parse(cache.retry_at) > Date.now()) throw new Error('Spotify is busy. Your artist scan is saved; load the queue again after ' + new Date(cache.retry_at).toLocaleTimeString('en-GB', { timeZone: 'Asia/Singapore' }) + ' (UTC+8).');
  if (!cache || cache.artist_id !== artistId || (cache.complete && Date.now() - Date.parse(cache.refreshed_at) > 7 * 86_400_000)) {
    const albums = await pages(`https://api.spotify.com/v1/artists/${artistId}/albums?include_groups=album,single,appears_on,compilation&limit=10`, token);
    const albumIds = [...new Set(albums.map((a) => record(a)['id']).filter((id): id is string => typeof id === 'string' && idPattern.test(id)))];
    const result = await db.from('spotify_helper_artist_catalog_cache').upsert({ owner_id: ownerId, artist_id: artistId, album_ids: albumIds, tracks: [], next_album: 0, complete: false, refreshed_at: new Date().toISOString(), retry_at: null }, { onConflict: 'owner_id,artist_id' }).select('*').single();
    if (result.error || !result.data) throw new Error('Could not save artist catalog');
    cache = result.data;
  }
  const albumIds = Array.isArray(cache.album_ids) ? cache.album_ids.filter((id): id is string => typeof id === 'string') : [];
  const tracks = new Map<string, RotationTrack>();
  for (const raw of Array.isArray(cache.tracks) ? cache.tracks : []) {
    const t = record(raw);
    if (typeof t['id'] === 'string' && typeof t['name'] === 'string') tracks.set(t['id'], { id: t['id'], name: t['name'] });
  }
  if (cache.complete) return [...tracks.values()];
  for (let i = cache.next_album; i < albumIds.length; i++) {
    if (Date.now() - start > 12_000) throw new Error(`Artist catalog scan saved (${i}/${albumIds.length} releases). Load the queue again to continue.`);
    const albumId = albumIds[i];
    if (!albumId) continue;
    let albumTracks: unknown[];
    try { albumTracks = await pages(`https://api.spotify.com/v1/albums/${albumId}/tracks?limit=50`, token); }
    catch (error) {
      if (error instanceof SpotifyReadError && error.retryAt) await db.from('spotify_helper_artist_catalog_cache').update({ retry_at: error.retryAt }).eq('owner_id', ownerId).eq('artist_id', artistId);
      throw error;
    }
    for (const raw of albumTracks) {
      const t = record(raw), id = t['id'], artists = t['artists'];
      if (typeof id === 'string' && idPattern.test(id) && Array.isArray(artists) && artists.some((a) => record(a)['id'] === artistId)) tracks.set(id, { id, name: typeof t['name'] === 'string' ? t['name'] : id });
    }
    const update = await db.from('spotify_helper_artist_catalog_cache').update({ tracks: [...tracks.values()].map((t) => ({ id: t.id, name: t.name })), next_album: i + 1, complete: i + 1 === albumIds.length, retry_at: null }).eq('owner_id', ownerId).eq('artist_id', artistId);
    if (update.error) throw new Error('Could not save artist scan progress');
  }
  if (!albumIds.length) {
    const update = await db.from('spotify_helper_artist_catalog_cache').update({ complete: true }).eq('owner_id', ownerId).eq('artist_id', artistId);
    if (update.error) throw new Error('Could not save empty artist catalog');
  }
  return [...tracks.values()];
}
/** Playlist sources read full pages, never one request per album. */
export async function fetchPlaylistCatalog(playlistId: string, token: string): Promise<RotationTrack[]> {
  const items = await pages(`https://api.spotify.com/v1/playlists/${playlistId}/items?limit=50&additional_types=track`, token);
  const tracks = new Map<string, RotationTrack>();
  for (const raw of items) {
    const item = record(raw), t = record(item['item'] ?? item['track']);
    const id = t['id'];
    if (typeof id !== 'string' || !idPattern.test(id) || t['is_local'] === true || (t['type'] && t['type'] !== 'track')) continue;
    const names = Array.isArray(t['artists']) ? t['artists'].map((a) => record(a)['name']).filter((n): n is string => typeof n === 'string').join(', ') : '';
    const name = typeof t['name'] === 'string' ? t['name'] : id;
    tracks.set(id, { id, name: names ? `${name} — ${names}` : name });
  }
  return [...tracks.values()];
}
async function cachedPlaylistCatalog(db: Client, ownerId: string, playlistId: string, token: string): Promise<RotationTrack[]> {
  const saved = await db.from('spotify_helper_artist_catalog_cache').select('*').eq('owner_id', ownerId).eq('artist_id', playlistId).maybeSingle();
  if (saved.error) throw new Error('Could not read saved playlist source');
  const cache = saved.data;
  if (cache?.source_type === 'playlist' && cache.complete && Date.now() - Date.parse(cache.refreshed_at) < 86_400_000) {
    return (Array.isArray(cache.tracks) ? cache.tracks : []).flatMap((raw) => {
      const t = record(raw);
      return typeof t['id'] === 'string' && typeof t['name'] === 'string' ? [{ id: t['id'], name: t['name'] }] : [];
    });
  }
  if (cache?.retry_at && Date.parse(cache.retry_at) > Date.now()) throw new Error('Spotify is busy. Try loading the queue again after the cooldown.');
  let tracks: RotationTrack[];
  try { tracks = await fetchPlaylistCatalog(playlistId, token); }
  catch (error) {
    if (error instanceof SpotifyReadError && error.retryAt) {
      const retry = await db.from('spotify_helper_artist_catalog_cache').upsert({ owner_id: ownerId, artist_id: playlistId, source_type: 'playlist', retry_at: error.retryAt }, { onConflict: 'owner_id,artist_id' });
      if (retry.error) throw new Error('Could not save Spotify cooldown');
    }
    throw error;
  }
  const result = await db.from('spotify_helper_artist_catalog_cache').upsert({ owner_id: ownerId, artist_id: playlistId, source_type: 'playlist', album_ids: [], tracks, next_album: 0, complete: true, refreshed_at: new Date().toISOString(), retry_at: null }, { onConflict: 'owner_id,artist_id' });
  if (result.error) throw new Error('Could not save playlist source songs');
  return tracks;
}
export async function fetchPlaylistIds(playlistId: string, token: string): Promise<Set<string>> {
  const items = await pages(`https://api.spotify.com/v1/playlists/${playlistId}/items?limit=50&additional_types=track`, token);
  const ids = new Set<string>();
  for (const raw of items) {
    const item = record(raw), t = record(item['item'] ?? item['track']);
    const id = t['id'];
    if (typeof id === 'string') ids.add(id);
    const linked = record(t['linked_from'])['id'];
    if (typeof linked === 'string') ids.add(linked);
  }
  return ids;
}
function parsePicks(value: Json): DailyPick[] {
  if (!Array.isArray(value)) throw new Error('Could not read daily artist picks');
  return value.map((raw) => {
    const p = record(raw);
    if (typeof p['id'] !== 'string' || typeof p['playlistId'] !== 'string' || typeof p['playlistSpotifyId'] !== 'string' || typeof p['trackId'] !== 'string' || typeof p['name'] !== 'string' || typeof p['confirmed'] !== 'boolean') throw new Error('Invalid daily artist pick');
    return {
      id: p['id'], playlistId: p['playlistId'], playlistSpotifyId: p['playlistSpotifyId'],
      trackId: p['trackId'], name: p['name'], confirmed: p['confirmed'],
      sourceId: typeof p['sourceId'] === 'string' ? p['sourceId'] : '',
      sourceName: typeof p['sourceName'] === 'string' ? p['sourceName'] : '',
    };
  });
}
async function pastedCatalog(db: Client, ownerId: string, sourceId: string): Promise<RotationTrack[]> {
  const saved = await db.from('spotify_helper_artist_catalog_cache').select('tracks').eq('owner_id', ownerId).eq('artist_id', sourceId).maybeSingle();
  if (saved.error) throw new Error('Could not read pasted song list');
  return (Array.isArray(saved.data?.tracks) ? saved.data.tracks : []).flatMap((raw) => {
    const t = record(raw);
    return typeof t['id'] === 'string' && typeof t['name'] === 'string' ? [{ id: t['id'], name: t['name'] }] : [];
  });
}
/** Songs already on each playlist, from the site's synced room tracks and earlier confirmed daily picks — no Spotify calls. */
export async function savedPlaylistContents(db: Client, ownerId: string, spotifyIds: string[]): Promise<Map<string, Set<string>>> {
  const present = new Map(spotifyIds.map((id) => [id, new Set<string>()]));
  if (!spotifyIds.length) return present;
  const lists = await db.from('beta_room_playlists').select('id, spotify_playlist_id').in('spotify_playlist_id', spotifyIds);
  if (lists.error) throw new Error('Could not read saved playlist songs');
  const byRow = new Map((lists.data ?? []).map((l) => [l.id, l.spotify_playlist_id]));
  if (byRow.size) {
    for (let from = 0; ; from += 1000) {
      const rows = await db.from('beta_room_tracks').select('playlist_id, spotify_track_id').in('playlist_id', [...byRow.keys()]).order('id').range(from, from + 999);
      if (rows.error) throw new Error('Could not read saved playlist songs');
      for (const r of rows.data ?? []) { const sid = r.playlist_id ? byRow.get(r.playlist_id) : undefined; if (sid) present.get(sid)?.add(r.spotify_track_id); }
      if ((rows.data ?? []).length < 1000) break;
    }
  }
  const history = await db.from('spotify_helper_daily_rotations').select('picks').eq('owner_id', ownerId).limit(1000);
  if (history.error) throw new Error('Could not read daily pick history');
  for (const row of history.data ?? []) for (const p of parsePicks(row.picks)) if (p.confirmed) present.get(p.playlistSpotifyId)?.add(p.trackId);
  return present;
}
export async function loadDailyArtistPicks(db: Client, ownerId: string, playlists: RotationPlaylist[], reserved: Map<string, Set<string>>): Promise<DailyPick[]> {
  const artists = await db.from('spotify_helper_rotation_artists').select('artist_id, artist_name, source_type, excluded_playlist_ids').eq('owner_id', ownerId).order('added_at').limit(25);
  if (artists.error) throw new Error('Could not read artists in rotation');
  if (!artists.data?.length || !playlists.length) return [];
  const sources = artists.data.map((a) => ({
    ...a,
    excluded: Array.isArray(a.excluded_playlist_ids)
      ? a.excluded_playlist_ids.filter((id): id is string => typeof id === 'string')
      : [],
  }));
  const sourceIds = new Set(sources.map((a) => a.artist_id));
  const uniquePlaylists = [...new Map(playlists.map((p) => [p.spotify_playlist_id, p])).values()];
  const day = rotationDay();
  const saved = await db.from('spotify_helper_daily_rotations').select('picks').eq('owner_id', ownerId).eq('rotation_day', day).maybeSingle();
  if (saved.error) throw new Error('Could not read daily artist shuffle');
  let picks = saved.data ? parsePicks(saved.data.picks) : [];
  // Upgrade the former combined-pool picks without discarding confirmed additions.
  if (picks.some((p) => !p.confirmed && !p.sourceId)) {
    const reset = await db.rpc('reset_spotify_helper_rotation', { _owner_id: ownerId, _day: day });
    if (reset.error) throw new Error('Could not update old daily artist picks');
    picks = parsePicks(reset.data);
  }
  const enabledPlaylists = (sourceId: string) => {
    const source = sources.find((a) => a.artist_id === sourceId);
    if (!source) return [];
    return uniquePlaylists.filter((p) => !source.excluded.includes(p.spotify_playlist_id));
  };
  const sourcesToLoad = sources.flatMap((source) => {
    const eligible = enabledPlaylists(source.artist_id).filter((p) =>
      !picks.some((pick) => pick.sourceId === source.artist_id && pick.playlistSpotifyId === p.spotify_playlist_id));
    return eligible.length ? [{ source, eligible }] : [];
  });
  const activePicks = picks.filter((p) => sourceIds.has(p.sourceId));
  if (!sourcesToLoad.length && !activePicks.some((p) => !p.confirmed)) return [];

  // Only sources with a missing source/playlist pair need a catalog read.
  const apiNeeded = sourcesToLoad.some(({ source }) => source.source_type !== 'pasted')
    || activePicks.some((pick) => !pick.confirmed && sources.find((source) => source.artist_id === pick.sourceId)?.source_type !== 'pasted');
  const token = apiNeeded ? await getBetaAccessToken(ownerId, db) : null;
  if (apiNeeded && !token) throw new Error('Daily artist shuffle: connect Spotify on your profile first.');
  const start = Date.now();
  const rotationSources: RotationSource[] = [];
  for (const { source, eligible } of sourcesToLoad) {
    const catalog = source.source_type === 'pasted'
      ? await pastedCatalog(db, ownerId, source.artist_id)
      : !token ? []
      : source.source_type === 'playlist'
      ? await cachedPlaylistCatalog(db, ownerId, source.artist_id, token)
      : await cachedArtistCatalog(db, ownerId, source.artist_id, token, start);
    rotationSources.push({
      id: source.artist_id, name: source.artist_name, catalog,
      playlistIds: eligible.map((p) => p.spotify_playlist_id),
    });
  }

  const present = new Map<string, Set<string>>();
  const neededIds = new Set(activePicks.filter((p) => !p.confirmed).map((p) => p.playlistSpotifyId));
  for (const source of rotationSources) for (const id of source.playlistIds ?? []) neededIds.add(id);
  const unique = [...neededIds];
  if (token) {
    for (let i = 0; i < unique.length; i += 4) {
      await Promise.all(unique.slice(i, i + 4).map(async (id) => { present.set(id, await fetchPlaylistIds(id, token)); }));
    }
  } else {
    for (const [id, set] of await savedPlaylistContents(db, ownerId, unique)) present.set(id, set);
  }
  if (sourcesToLoad.length) {
    const allocationReserved = new Map([...reserved].map(([id, ids]) => [id, new Set(ids)]));
    for (const pick of activePicks) {
      const ids = allocationReserved.get(pick.playlistSpotifyId) ?? new Set<string>();
      ids.add(pick.trackId);
      allocationReserved.set(pick.playlistSpotifyId, ids);
    }
    const candidates = allocateDailyTracksForSources(uniquePlaylists, rotationSources, present, allocationReserved);
    const result = await db.rpc('save_spotify_helper_rotation', { _owner_id: ownerId, _day: day, _picks: candidates as unknown as Json });
    if (result.error) throw new Error('Could not save daily artist shuffle; reload and retry');
    picks = parsePicks(result.data);
  }
  return picks.filter((p) =>
    !p.confirmed && sourceIds.has(p.sourceId)
    && enabledPlaylists(p.sourceId).some((list) => list.id === p.playlistId && list.spotify_playlist_id === p.playlistSpotifyId)
    && !present.get(p.playlistSpotifyId)?.has(p.trackId)
    && !reserved.get(p.playlistSpotifyId)?.has(p.trackId));
}

export async function confirmDailyArtistPicks(db: Client, ownerId: string, ids: string[], playlists: RotationPlaylist[]): Promise<number> {
  const rows = await db.from('spotify_helper_daily_rotations').select('picks').eq('owner_id', ownerId).order('rotation_day', { ascending: false }).limit(2);
  if (rows.error) throw new Error('Could not read daily artist confirmations');
  const allowed = (rows.data ?? []).flatMap((r) => parsePicks(r.picks)).filter((p) => !p.confirmed && ids.includes(p.id) && playlists.some((list) => list.id === p.playlistId && list.spotify_playlist_id === p.playlistSpotifyId)).map((p) => p.id);
  if (!allowed.length) return 0;
  const result = await db.rpc('confirm_spotify_helper_rotation', { _owner_id: ownerId, _ids: allowed });
  if (result.error) throw new Error('Could not confirm daily artist tracks; reload and retry');
  return result.data;
}