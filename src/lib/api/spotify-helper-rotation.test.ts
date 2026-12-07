import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allocateDailyTracks, allocateDailyTracksForSources, parseSpotifyArtistId, parseSpotifyRotationSource, parseSpotifyTrackIds, rotationDay } from './spotify-helper-rotation';
const lists = ['curator', 'beta:room'].map((id) => ({ id, name: id, spotify_playlist_id: id }));
const songs = ['a', 'b', 'c'].map((id) => ({ id, name: id }));
test('one different missing artist track per managed playlist', () => {
  const picks = allocateDailyTracks(lists, songs, new Map([['curator', new Set(['a'])], ['beta:room', new Set(['b'])]]));
  assert.equal(picks.length, 2);
  assert.equal(new Set(picks.map((p) => p.playlistId)).size, 2);
  assert.equal(new Set(picks.map((p) => p.trackId)).size, 2);
  assert.notEqual(picks.find((p) => p.playlistId === 'curator')?.trackId, 'a');
  assert.notEqual(picks.find((p) => p.playlistId === 'beta:room')?.trackId, 'b');
});
test('shuffle changes the chosen track with different random draws', () => {
  const first = allocateDailyTracks(lists.slice(0, 1), songs, new Map(), new Map(), () => 0);
  const second = allocateDailyTracks(lists.slice(0, 1), songs, new Map(), new Map(), () => 0.99);
  assert.notEqual(first[0]?.trackId, second[0]?.trackId);
});
test('scarce choices are reassigned so each playlist gets a distinct track when possible', () => {
  const picks = allocateDailyTracks(lists, songs.slice(0, 2), new Map([['beta:room', new Set(['b'])]]), new Map(), () => 0.99);
  assert.equal(picks.length, 2);
  assert.equal(picks.find((p) => p.playlistId === 'curator')?.trackId, 'b');
  assert.equal(picks.find((p) => p.playlistId === 'beta:room')?.trackId, 'a');
});
test('exhausted playlists get no duplicate or replacement for existing queued submissions', () => {
  assert.equal(allocateDailyTracks(lists, songs.slice(0, 1), new Map()).length, 1);
  assert.equal(allocateDailyTracks(lists, songs, new Map(lists.map((p) => [p.spotify_playlist_id, new Set(['a', 'b', 'c'])]))).length, 0);
  const picks = allocateDailyTracks(lists.slice(0, 1), songs, new Map(), new Map([['curator', new Set(['a', 'b', 'c'])]]));
  assert.equal(picks.length, 0);
});
test('same Spotify playlist registered in two places gets only one daily track', () => {
  assert.equal(allocateDailyTracks(lists.map((p) => ({ ...p, spotify_playlist_id: 'shared' })), songs, new Map()).length, 1);
});
test('four sources each add one track to every enabled playlist', () => {
  const sources = ['Artist A', 'Artist B', 'Artist C', 'Artist D'].map((name, index) => ({
    id: `source-${index}`, name,
    catalog: [0, 1, 2].map((n) => ({ id: `${index}-${n}`, name: `${name} song ${n}` })),
  }));
  const picks = allocateDailyTracksForSources(lists, sources, new Map(), new Map(), () => 0.5);
  assert.equal(picks.length, 8);
  for (const list of lists) {
    const forPlaylist = picks.filter((p) => p.playlistId === list.id);
    assert.equal(forPlaylist.length, 4);
    assert.equal(new Set(forPlaylist.map((p) => p.sourceId)).size, 4);
    assert.equal(new Set(forPlaylist.map((p) => p.trackId)).size, 4);
  }
});
test('a source exclusion skips only that source and playlist pair', () => {
  const sources = ['Artist A', 'Artist B'].map((name, index) => ({
    id: `source-${index}`, name,
    catalog: [0, 1].map((n) => ({ id: `track-${index}-${n}`, name: `${name} ${n}` })),
    playlistIds: index === 0 ? ['curator'] : ['curator', 'beta:room'],
  }));
  const picks = allocateDailyTracksForSources(lists, sources, new Map(), new Map(), () => 0);
  assert.equal(picks.length, 3);
  assert.equal(picks.filter((p) => p.sourceId === 'source-0').length, 1);
  assert.equal(picks.find((p) => p.sourceId === 'source-0')?.playlistSpotifyId, 'curator');
  assert.equal(picks.filter((p) => p.sourceId === 'source-1').length, 2);
});
test('one source cannot repeat a track already queued from another source on that playlist', () => {
  const sources = ['Artist A', 'Artist B'].map((name, index) => ({
    id: `source-${index}`, name, catalog: [{ id: 'shared-track', name: 'Shared song' }],
  }));
  const picks = allocateDailyTracksForSources(lists.slice(0, 1), sources, new Map(), new Map(), () => 0);
  assert.equal(picks.length, 1);
  assert.equal(picks[0]?.sourceId, 'source-0');
});
test('daily picks reset at midnight UTC+8', () => {
  assert.equal(rotationDay(new Date('2026-12-05T15:59:59Z')), '2026-12-05');
  assert.equal(rotationDay(new Date('2026-12-05T16:00:00Z')), '2026-12-06');
});
test('artist links, URIs and IDs parse; other links do not', () => {
  assert.equal(parseSpotifyArtistId('https://open.spotify.com/artist/1UajYLxDGr4g3N9EIJJtvJ?si=x'), '1UajYLxDGr4g3N9EIJJtvJ');
  assert.equal(parseSpotifyArtistId('spotify:artist:1UajYLxDGr4g3N9EIJJtvJ'), '1UajYLxDGr4g3N9EIJJtvJ');
  assert.equal(parseSpotifyArtistId('https://open.spotify.com/track/1UajYLxDGr4g3N9EIJJtvJ'), null);
});
test('rotation sources accept playlist links and URIs, preserving artist input', () => {
  const id = '1UajYLxDGr4g3N9EIJJtvJ';
  assert.deepEqual(parseSpotifyRotationSource(`https://open.spotify.com/playlist/${id}?si=x`), { type: 'playlist', id });
  assert.deepEqual(parseSpotifyRotationSource(`spotify:playlist:${id}`), { type: 'playlist', id });
  assert.deepEqual(parseSpotifyRotationSource(`https://open.spotify.com/intl-en/artist/${id}`), { type: 'artist', id });
  assert.deepEqual(parseSpotifyRotationSource(id), { type: 'artist', id });
  assert.equal(parseSpotifyRotationSource(`https://example.com/playlist/${id}`), null);
  assert.equal(parseSpotifyRotationSource(`https://open.spotify.com/track/${id}`), null);
});

test('parseSpotifyTrackIds reads links copied from the Spotify app and drops duplicates', () => {
  const text = 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC?si=abc\nhttps://open.spotify.com/track/7ouMYWpwJ422jRcDASZB7P\nspotify:track:4uLU6hMCjMI75M1A2tKUQC\nhttps://open.spotify.com/artist/1UajYLxDGr4g3N9EIJJtvJ';
  assert.deepEqual(parseSpotifyTrackIds(text), ['4uLU6hMCjMI75M1A2tKUQC', '7ouMYWpwJ422jRcDASZB7P']);
});
