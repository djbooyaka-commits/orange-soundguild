import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allocateDailyTracks, parseSpotifyArtistId, parseSpotifyRotationSource, parseSpotifyTrackIds, rotationDay } from './spotify-helper-rotation';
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
