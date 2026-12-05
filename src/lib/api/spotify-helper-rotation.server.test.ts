import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchArtistCatalog, fetchPlaylistCatalog, fetchPlaylistIds, loadDailyArtistPicks, confirmDailyArtistPicks } from './spotify-helper-rotation.server';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { rotationDay } from './spotify-helper-rotation';
const artist = '1234567890123456789012';
const track = 'abcdefghijklmnopqrstuv';
test('catalog fetch follows all pages, includes only the chosen artist and deduplicates tracks', async () => {
  const original = globalThis.fetch;
  const urls: string[] = [];
  globalThis.fetch = async (input) => {
    const url = String(input); urls.push(url);
    if (url.includes('/artists/')) return Response.json({ items: [{ id: artist }], next: null });
    if (url.includes('offset=50')) return Response.json({ items: [{ id: track, name: 'My song', artists: [{ id: artist }] }, { id: 'zyxwvutsrqponmlkjihgfe', artists: [{ id: 'other' }] }], next: null });
    return Response.json({ items: [{ id: track, name: 'My song', artists: [{ id: artist }] }], next: `https://api.spotify.com/v1/albums/${artist}/tracks?offset=50` });
  };
  try {
    assert.deepEqual(await fetchArtistCatalog(artist, 'test-token'), [{ id: track, name: 'My song' }]);
    assert.equal(urls.length, 3);
  } finally { globalThis.fetch = original; }
});
test('playlist verification reads every page and includes relinked IDs', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (input) => Response.json(String(input).includes('offset=100')
    ? { items: [{ track: { id: 'second' } }], next: null }
    : { items: [{ item: { id: 'first', linked_from: { id: 'original' } } }], next: `https://api.spotify.com/v1/playlists/${artist}/items?offset=100` });
  try { assert.deepEqual([...await fetchPlaylistIds(artist, 'test-token')], ['first', 'original', 'second']); }
  finally { globalThis.fetch = original; }
});
test('failed or incomplete Spotify reads never become an empty playlist', async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response('', { status: 403 });
    await assert.rejects(fetchPlaylistIds(artist, 'test-token'), /Spotify returned 403/);
    globalThis.fetch = async () => Response.json({});
    await assert.rejects(fetchPlaylistIds(artist, 'test-token'), /incomplete list/);
  } finally { globalThis.fetch = original; }
});

function rotationFixture() {
  type Row = Record<string, unknown>;
  const tables: Record<string, Row[]> = {
    spotify_helper_rotation_artists: [{ owner_id: 'owner', artist_id: artist, artist_name: '' }],
    spotify_connections: [{ user_id: 'owner', access_token: 'test-token', expires_at: new Date(Date.now() + 3_600_000).toISOString() }],
    spotify_helper_artist_catalog_cache: [{ owner_id: 'owner', artist_id: artist, complete: true, refreshed_at: new Date().toISOString(), tracks: [{ id: track, name: 'My song' }], album_ids: [], next_album: 0 }],
    spotify_helper_daily_rotations: [],
  };
  const db = {
    from(table: string) {
      const filters: Array<(r: Row) => boolean> = [];
      let single = false;
      const q = {
        select() { return q; }, order() { return q; }, limit() { return q; },
        eq(key: string, value: unknown) { filters.push((r) => r[key] === value); return q; },
        maybeSingle() { single = true; return q; },
        then(resolve: (v: unknown) => unknown) {
          const rows = (tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
          return Promise.resolve(resolve({ data: single ? rows[0] ?? null : rows, error: null }));
        },
      }; return q;
    },
    async rpc(name: string, args: Row) {
      const rows = tables['spotify_helper_daily_rotations'] ?? [];
      if (name === 'save_spotify_helper_rotation') {
        let row = rows.find((r) => r['owner_id'] === args['_owner_id'] && r['rotation_day'] === args['_day']);
        if (!row) { row = { owner_id: args['_owner_id'], rotation_day: args['_day'], picks: args['_picks'] }; rows.push(row); }
        return { data: row['picks'], error: null };
      }
      let count = 0;
      for (const r of rows.filter((r) => r['owner_id'] === args['_owner_id'])) {
        for (const p of r['picks'] as Array<Row>) {
          if ((args['_ids'] as string[]).includes(String(p['id'])) && !p['confirmed']) { p['confirmed'] = true; count++; }
        }
      }
      return { data: count, error: null };
    },
  } as unknown as SupabaseClient<Database>;
  return { db, tables };
}
test('queue reloads reuse daily UUID picks; explicit confirmation removes them without selecting another', async () => {
  const { db } = rotationFixture();
  const original = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ items: [], next: null });
  const lists = [{ id: 'curator', name: 'My playlist', spotify_playlist_id: artist }];
  try {
    const first = await loadDailyArtistPicks(db, 'owner', lists, new Map());
    assert.equal(first.length, 1);
    const repeated = await loadDailyArtistPicks(db, 'owner', lists, new Map());
    assert.deepEqual(repeated, first);
    const pick = first[0]; if (!pick) throw new Error('Missing pick');
    assert.equal(await confirmDailyArtistPicks(db, 'owner', [pick.id], lists), 1);
    assert.deepEqual(await loadDailyArtistPicks(db, 'owner', lists, new Map()), []);
    assert.equal(await confirmDailyArtistPicks(db, 'owner', [pick.id], lists), 0);
  } finally { globalThis.fetch = original; }
});
test('foreign owners and playlists cannot read or confirm the daily artist picks', async () => {
  const { db, tables } = rotationFixture();
  tables['spotify_helper_daily_rotations']?.push({ owner_id: 'owner', rotation_day: rotationDay(), picks: [{ id: 'pick', playlistId: 'curator', playlistSpotifyId: artist, trackId: track, name: 'Daily', confirmed: false }] });
  const lists = [{ id: 'curator', name: 'Playlist', spotify_playlist_id: artist }];
  assert.deepEqual(await loadDailyArtistPicks(db, 'stranger', lists, new Map()), []);
  assert.equal(await confirmDailyArtistPicks(db, 'stranger', ['pick'], lists), 0);
  assert.equal(await confirmDailyArtistPicks(db, 'owner', ['pick'], []), 0);
});
test('playlist source reads all pages, deduplicates songs and excludes local files and episodes', async () => {
  const original = globalThis.fetch;
  const urls: string[] = [];
  globalThis.fetch = async (input) => {
    const url = String(input); urls.push(url);
    return Response.json(url.includes('offset=50')
      ? { items: [{ track: { id: track, name: 'First', artists: [{ name: 'Singer' }] } }, { item: { id: artist, name: 'Second' } }], next: null }
      : { items: [{ item: { id: track, name: 'First', artists: [{ name: 'Singer' }] } }, { item: null }, { item: { id: artist, is_local: true } }, { item: { id: artist, type: 'episode' } }], next: `https://api.spotify.com/v1/playlists/${artist}/items?offset=50` });
  };
  try {
    assert.deepEqual(await fetchPlaylistCatalog(artist, 'test-token'), [{ id: track, name: 'First — Singer' }, { id: artist, name: 'Second' }]);
    assert.equal(urls.length, 2);
    assert.ok(urls.every((url) => url.includes('/playlists/')));
  } finally { globalThis.fetch = original; }
});
test('failed playlist source pages do not return a partial catalog', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (input) => String(input).includes('offset=50')
    ? new Response('', { status: 429, headers: { 'retry-after': '60' } })
    : Response.json({ items: [{ item: { id: track, name: 'First' } }], next: `https://api.spotify.com/v1/playlists/${artist}/items?offset=50` });
  try { await assert.rejects(fetchPlaylistCatalog(artist, 'test-token'), /Spotify is busy/); }
  finally { globalThis.fetch = original; }
});
test('cached playlist songs feed daily picks without scanning artist releases', async () => {
  const { db, tables } = rotationFixture();
  const source = tables['spotify_helper_rotation_artists']?.[0];
  const cache = tables['spotify_helper_artist_catalog_cache']?.[0];
  if (!source || !cache) throw new Error('Missing fixture');
  source['source_type'] = 'playlist'; cache['source_type'] = 'playlist';
  const urls: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (input) => { urls.push(String(input)); return Response.json({ items: [], next: null }); };
  try {
    const picks = await loadDailyArtistPicks(db, 'owner', [{ id: 'target', name: 'Target', spotify_playlist_id: artist }], new Map());
    assert.equal(picks.length, 1);
    assert.equal(picks[0]?.trackId, track);
    assert.equal(urls.length, 1);
    assert.ok(urls.every((url) => url.includes('/playlists/')));
  } finally { globalThis.fetch = original; }
});