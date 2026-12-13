package main

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"reflect"
	"testing"
)

func TestManualLinks(t *testing.T) {
	id := "1234567890123456789012"
	want := []string{"spotify:track:" + id}
	got := manualTracks("https://open.spotify.com/track/" + id + "?si=example\nspotify:track:" + id)
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %v, want %v", got, want)
	}
	if len(manualTracks("https://open.spotify.com/track/"+id+"3")) != 0 {
		t.Fatal("accepted overlong track ID")
	}
}

func TestHoldingPlaylistPasteCanBeConfirmed(t *testing.T) {
	p := Playlist{SpotifyID: "1111111111111111111111", Tracks: []Track{
		{ID: "submission-1", URI: "spotify:track:3333333333333333333333"},
		{ID: "submission-2", URI: "spotify:track:4444444444444444444444"},
	}}
	for _, link := range []string{"https://open.spotify.com/playlist/2222222222222222222222?si=test", "spotify:playlist:2222222222222222222222"} {
		pid, uris, ids, err := queuePaste(p, link)
		if err != nil || pid != "2222222222222222222222" || !reflect.DeepEqual(uris, []string{p.Tracks[0].URI, p.Tracks[1].URI}) || !reflect.DeepEqual(ids, []string{"submission-1", "submission-2"}) {
			t.Fatalf("holding paste lost its confirmation IDs or used wrong tracks: %s %v %v %v", pid, uris, ids, err)
		}
	}
	pid, _, ids, err := queuePaste(p, "")
	if err != nil || pid != p.SpotifyID || !reflect.DeepEqual(ids, []string{"submission-1", "submission-2"}) {
		t.Fatal("normal destination lost confirmation IDs")
	}
	for _, link := range []string{"not a playlist", "https://open.spotify.com/track/2222222222222222222222", "spotify:playlist:22222222222222222222223"} {
		if _, _, _, err := queuePaste(p, link); err == nil {
			t.Fatalf("accepted invalid holding link %q", link)
		}
	}
	if _, _, _, err := queuePaste(Playlist{}, "spotify:playlist:2222222222222222222222"); err == nil {
		t.Fatal("accepted empty queue")
	}
}

func TestWaitingPlaylistsComeFirst(t *testing.T) {
	playlists := []Playlist{
		{ID: "empty-curator"},
		{ID: "waiting-lastfm", Tracks: []Track{{ID: "song1"}}},
		{ID: "empty-lastfm"},
		{ID: "waiting-curator", Tracks: []Track{{ID: "song2"}, {ID: "song3"}}},
	}
	prioritizeWaitingPlaylists(playlists)
	var ids []string
	for _, playlist := range playlists {
		ids = append(ids, playlist.ID)
	}
	want := []string{"waiting-lastfm", "waiting-curator", "empty-curator", "empty-lastfm"}
	if !reflect.DeepEqual(ids, want) {
		t.Fatalf("queue order = %v, want %v", ids, want)
	}
	playlists[0].Tracks = nil
	prioritizeWaitingPlaylists(playlists)
	if playlists[0].ID != "waiting-curator" {
		t.Fatal("completed playlist remained above a waiting playlist after reload")
	}
	prioritizeWaitingPlaylists(nil)
}

func TestQueueAndConfirmedMarkAdded(t *testing.T) {
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Key    string   `json:"key"`
			Action string   `json:"action"`
			IDs    []string `json:"ids"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			t.Error(err)
			w.WriteHeader(400)
			return
		}
		if body.Key != "test-key" {
			t.Errorf("wrong key: %q", body.Key)
		}
		w.Header().Set("Content-Type", "application/json")
		switch body.Action {
		case "queue":
			ioResponse := `{"playlists":[{"id":"p1","name":"Playlist","spotify_playlist_id":"1234567890123456789012","tracks":[{"id":"s1","name":"Song","uri":"spotify:track:1234567890123456789012"}]}]}`
			w.Write([]byte(ioResponse))
		case "mark_added":
			if !reflect.DeepEqual(body.IDs, []string{"s1"}) {
				t.Errorf("wrong submissions %v", body.IDs)
			}
			w.Write([]byte(`{"updated":1}`))
		default:
			t.Errorf("unknown action %q", body.Action)
		}
	}))
	defer s.Close()
	r, err := callAPI(s.Client(), s.URL, " test-key ", "queue", nil)
	if err != nil || len(r.Playlists) != 1 || len(r.Playlists[0].Tracks) != 1 || r.Playlists[0].Tracks[0].ID != "s1" {
		t.Fatalf("unexpected queue: %+v %v", r, err)
	}
	r, err = callAPI(s.Client(), s.URL, "test-key", "mark_added", []string{"s1"})
	if err != nil || r.Updated != 1 {
		t.Fatalf("unexpected mark result %+v %v", r, err)
	}
}

func TestRejectedKeyDoesNotReturnQueue(t *testing.T) {
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(401)
		w.Write([]byte(`{"error":"Invalid key"}`))
	}))
	defer s.Close()
	r, err := callAPI(s.Client(), s.URL, "invalid", "queue", nil)
	if err == nil || len(r.Playlists) != 0 {
		t.Fatal("invalid key returned a usable queue")
	}
}

func TestPasteRequiresSpotifyFocus(t *testing.T) {
	called := false
	send := func() error {
		called = true
		return nil
	}
	if err := pasteWhenSpotifyActive(func() bool { return false }, send); err == nil || called {
		t.Fatal("sent paste keys while another application was active")
	}
	if err := pasteWhenSpotifyActive(func() bool { return true }, send); err != nil || !called {
		t.Fatalf("did not paste into active Spotify: %v", err)
	}
	blocked := errors.New("blocked")
	if err := pasteWhenSpotifyActive(func() bool { return true }, func() error { return blocked }); !errors.Is(err, blocked) {
		t.Fatalf("hid Windows paste failure: %v", err)
	}
}

func TestHoldingLinkIsRememberedAndHelperOnlyIsMarked(t *testing.T) {
	path := filepath.Join(t.TempDir(), "OSG-Spotify-Helper", "config.json")
	if got := loadSettings(path); got.HoldingPlaylist != "" {
		t.Fatalf("missing settings = %q, want empty", got.HoldingPlaylist)
	}
	link := "https://open.spotify.com/playlist/1234567890123456789012"
	if err := saveSettings(path, Settings{HoldingPlaylist: link}); err != nil {
		t.Fatal(err)
	}
	if got := loadSettings(path); got.HoldingPlaylist != link {
		t.Fatalf("remembered link = %q, want %q", got.HoldingPlaylist, link)
	}
	if err := saveSettings(path, Settings{HoldingPlaylist: "not a playlist"}); err != nil {
		t.Fatal(err)
	}
	if got := loadSettings(path); got.HoldingPlaylist != "" {
		t.Fatalf("invalid saved link was restored: %q", got.HoldingPlaylist)
	}
	p := Playlist{Name: "SCROBBLES MY 5", HelperOnly: true, Tracks: []Track{{ID: "a"}}}
	if got := playlistLabel(p); got != "SCROBBLES MY 5 [Helper only] — 1 to add" {
		t.Fatalf("label = %q", got)
	}
	if got := playlistLabel(Playlist{Name: "GroundShakers"}); got != "GroundShakers — 0 to add" {
		t.Fatalf("label = %q", got)
	}
	if !directPasteBlocked(p, false) || directPasteBlocked(p, true) || directPasteBlocked(Playlist{}, false) {
		t.Fatal("only a direct paste into a Helper only playlist may be blocked")
	}
}

func TestInlinePasteConfirmation(t *testing.T) {
	p := pasteConfirmation{Key: "original-key", IDs: []string{"submission-1", "submission-2"}}
	if got := p.answer(false); len(got) != 0 || len(p.IDs) != 0 || p.Key != "" {
		t.Fatal("No must clear the prompt without marking any tracks added")
	}
	p = pasteConfirmation{Key: "original-key", IDs: []string{"submission-1", "submission-2"}}
	if got := p.answer(true); !reflect.DeepEqual(got, []string{"submission-1", "submission-2"}) || len(p.IDs) != 0 || p.Key != "" {
		t.Fatal("saved Yes must clear the prompt and confirm only the pasted tracks")
	}
	if got := p.answer(true); len(got) != 0 {
		t.Fatal("a repeated answer must not confirm tracks twice")
	}
}
