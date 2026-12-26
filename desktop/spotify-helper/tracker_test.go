package main

import (
	"strings"
	"testing"
	"time"
)

func song(app, title string, dur float64) *mediaSession {
	return &mediaSession{App: app, Title: title, Artist: "Artist", Status: mediaPlaying, Duration: dur}
}

// Feeds one reading every two seconds, answering start and complete like OSG would.
func play(t *testing.T, s *trackerSlot, now *time.Time, m *mediaSession, playlist string, seconds int, required int64) {
	t.Helper()
	for i := 0; i < seconds; i += 2 {
		*now = now.Add(2 * time.Second)
		switch s.observe(*now, m, playlist) {
		case actionStart:
			s.started(s.Key, trackerResponse{Matched: true, Ticket: "t", RequiredMs: required}, nil, *now)
		case actionComplete:
			s.completed(s.Key, trackerResponse{Credited: 1}, nil, *now)
		}
	}
}

func TestOnlyDesktopPlayersAreTracked(t *testing.T) {
	cases := map[string]string{
		"Spotify.exe": "spotify", "SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify": "spotify",
		"com.squirrel.TIDAL.TIDAL": "tidal", "AppleInc.AppleMusicWin_nzyj5cx40ttqa!App": "apple_music",
		"chrome.exe": "", "MSEdge": "", "Chrome._crx_spotify": "", "vlc.exe": "",
	}
	for app, want := range cases {
		if got := sessionPlatform(app); got != want {
			t.Errorf("%s: got %q, want %q", app, got, want)
		}
	}
	sessions := []mediaSession{{App: "Spotify.exe", Title: "Paused", Status: 5}, {App: "TIDAL.exe", Title: "Song", Status: mediaPlaying}}
	if playingSession(sessions, "spotify") != nil || playingSession(sessions, "tidal") == nil {
		t.Fatal("only a playing song of the right player counts")
	}
	if cleanArtist("apple_music", "Catskey — Moonwalker") != "Catskey" || cleanArtist("spotify", "A — B") != "A — B" {
		t.Fatal("Apple Music album suffix must be removed from the artist only")
	}
}

func TestSongCountsOnlyAfterItsListeningTime(t *testing.T) {
	s := &trackerSlot{Platform: "spotify"}
	now := time.Unix(1000, 0)
	m := song("Spotify.exe", "One", 200000)
	play(t, s, &now, m, "PL", 100, 160000)
	if s.Phase != phaseCounting || s.Counted != 0 {
		t.Fatalf("counted too early: phase %d", s.Phase)
	}
	play(t, s, &now, m, "PL", 80, 160000)
	if s.Phase != phaseCounted || s.Counted != 1 {
		t.Fatalf("a fully played song must count once: phase %d counted %d", s.Phase, s.Counted)
	}
	play(t, s, &now, m, "PL", 20, 160000)
	if s.Counted != 1 {
		t.Fatal("the same play must not count twice")
	}
}

func TestPausesAndGapsAreNotListening(t *testing.T) {
	s := &trackerSlot{Platform: "tidal"}
	now := time.Unix(1000, 0)
	m := song("TIDAL.exe", "One", 100000)
	play(t, s, &now, m, "PL", 20, 80000)
	before := s.listened
	for i := 0; i < 60; i++ { // paused for two minutes
		now = now.Add(2 * time.Second)
		s.observe(now, nil, "PL")
	}
	now = now.Add(10 * time.Minute) // readings stopped
	s.observe(now, m, "PL")
	if s.listened != before {
		t.Fatalf("pause or gap was counted: %v -> %v", before, s.listened)
	}
	now = now.Add(5 * time.Minute)
	s.observe(now, m, "PL")
	if s.listened != before+maxGap {
		t.Fatalf("a long gap must add at most %v", maxGap)
	}
}

func TestNewSongOrPlaylistStartsOver(t *testing.T) {
	s := &trackerSlot{Platform: "spotify"}
	now := time.Unix(1000, 0)
	play(t, s, &now, song("Spotify.exe", "One", 100000), "PL", 60, 80000)
	old := s.Key
	play(t, s, &now, song("Spotify.exe", "Two", 100000), "PL", 2, 80000)
	if s.Title != "Two" || s.listened != 0 || s.Phase != phaseIdle {
		t.Fatal("a new song must start from zero")
	}
	s.started(old, trackerResponse{Matched: true, Ticket: "old", RequiredMs: 1}, nil, now)
	if s.Ticket != "" {
		t.Fatal("an answer for the previous song must be ignored")
	}
	play(t, s, &now, song("Spotify.exe", "Two", 100000), "OTHER", 2, 80000)
	if s.Playlist != "OTHER" || s.listened != 0 {
		t.Fatal("a different playlist must start from zero")
	}
	s.observe(now, song("Spotify.exe", "Two", 100000), "")
	if s.Key != "" {
		t.Fatal("no playlist means no tracking")
	}
}

func TestRejectedAndFailedAnswers(t *testing.T) {
	s := &trackerSlot{Platform: "apple_music"}
	now := time.Unix(1000, 0)
	m := song("AppleInc.AppleMusicWin!App", "One", 100000)
	for s.observe(now, m, "PL") != actionStart {
		now = now.Add(2 * time.Second)
	}
	s.started(s.Key, trackerResponse{Reason: "not_on_playlist"}, nil, now)
	if s.Phase != phaseSkipped {
		t.Fatal("a song not on the playlist is skipped")
	}
	for i := 0; i < 100; i++ {
		now = now.Add(2 * time.Second)
		if s.observe(now, m, "PL") != actionNone {
			t.Fatal("a skipped song must not be asked again")
		}
	}
	s = &trackerSlot{Platform: "spotify"}
	play(t, s, &now, song("Spotify.exe", "One", 100000), "PL", 20, 10000)
	s.Phase, s.listened = phaseFinishing, s.Required
	s.completed(s.Key, trackerResponse{Reason: "too_early", WaitMs: 5000}, nil, now)
	if s.observe(now.Add(2*time.Second), song("Spotify.exe", "One", 100000), "PL") != actionNone {
		t.Fatal("must wait before retrying")
	}
	if s.observe(now.Add(8*time.Second), song("Spotify.exe", "One", 100000), "PL") != actionComplete {
		t.Fatal("must retry after the wait")
	}
}

func TestRotatorPlaylistWinsWhileRotating(t *testing.T) {
	if spotifyTrackerPlaylist(rotationState{}, "CHOSEN") != "CHOSEN" {
		t.Fatal("picked playlist applies while the rotator is off")
	}
	r := rotationState{On: true, Items: []RotationPlaylist{{ID: "A"}, {ID: "B"}}, Index: 1}
	if spotifyTrackerPlaylist(r, "CHOSEN") != "" {
		t.Fatal("nothing counts until the rotator's playlist is playing")
	}
	// Points rotation has no timer, yet its playlist must still earn points.
	r.Mode = rotationModePoints
	r.started(time.Now())
	if !r.Deadline.IsZero() || spotifyTrackerPlaylist(r, "CHOSEN") != "B" {
		t.Fatal("the rotator's current playlist must be used, with or without a timer")
	}
	r.Target, r.Points = 50, map[string]int{}
	if !r.advance() || spotifyTrackerPlaylist(r, "CHOSEN") != "" {
		t.Fatal("nothing counts while the next playlist is still opening")
	}
}

func TestITunesCountsAsAppleMusic(t *testing.T) {
	if sessionPlatform("iTunes") != "apple_music" {
		t.Fatal("classic iTunes fills the Apple Music slot")
	}
	script := mediaReaderScript()
	if !strings.Contains(script, "Get-Process -Name iTunes") || !strings.Contains(script, "ReleaseComObject($itunes)") {
		t.Fatal("iTunes is read only while it is open, and released after every reading")
	}
}

func TestOSGPlaylistsFillTheRotator(t *testing.T) {
	a, b := "AAAAAAAAAAAAAAAAAAAAAA", "BBBBBBBBBBBBBBBBBBBBBB"
	all := []trackerPlaylist{
		{ID: a, Name: "Already here", Platform: "spotify"},
		{ID: b, Name: "Room | Mix", Platform: "spotify"},
		{ID: "tidal-1", Name: "Tidal", Platform: "tidal"},
	}
	text, added := mergeRotationText("https://open.spotify.com/playlist/"+a+"\n", all)
	if added != 1 {
		t.Fatalf("only the missing Spotify playlist is added, got %d", added)
	}
	items, err := parseRotation(text, false)
	if err != nil || len(items) != 2 || items[1].ID != b || items[1].Name != "Room - Mix" {
		t.Fatalf("merged text must parse into both playlists: %v %v", items, err)
	}
	if again, n := mergeRotationText(text, all); n != 0 || again != text {
		t.Fatal("loading twice must not duplicate playlists")
	}
}

func TestPausedSessionThenFreshTrackResumes(t *testing.T) {
	s := &trackerSlot{Platform: "spotify"}
	now := time.Unix(1000, 0)
	play(t, s, &now, song("Spotify.exe", "Zero Gee", 100000), "PL", 20, 80000)
	before := s.listened
	now = now.Add(2 * time.Second)
	sessions := []mediaSession{{App: "Spotify.exe", Title: "Zero Gee", Status: 5}}
	s.observe(now, playingSession(sessions, "spotify"), "PL")
	if s.listened != before || s.Playing {
		t.Fatal("paused session must not earn listening time")
	}
	sessions = append(sessions, *song("Spotify.exe", "Shadow in the Dark", 100000))
	now = now.Add(2 * time.Second)
	s.observe(now, playingSession(sessions, "spotify"), "PL")
	if s.Title != "Shadow in the Dark" || !s.Playing || s.listened != 0 {
		t.Fatal("fresh playing session must replace the old paused song")
	}
	play(t, s, &now, song("Spotify.exe", "Shadow in the Dark", 100000), "PL", 90, 80000)
	if s.Counted != 1 {
		t.Fatal("tracking must continue and credit the next song")
	}
}

func TestSelectedPlaylistWaitsForPlayback(t *testing.T) {
	s := &trackerSlot{Platform: "spotify"}
	s.observe(time.Unix(1000, 0), nil, "PICKED")
	if s.Playlist != "PICKED" || !strings.Contains(s.statusText(), "waiting for a song") {
		t.Fatalf("selected playlist must not ask for another selection: %s", s.statusText())
	}
	s.observe(time.Unix(1002, 0), nil, "OTHER")
	if s.Playlist != "OTHER" {
		t.Fatal("waiting status must follow a new selection")
	}
	s.observe(time.Unix(1004, 0), nil, "")
	if !strings.Contains(s.statusText(), "pick a room playlist") {
		t.Fatal("empty selection should request a playlist")
	}
}

func TestConsecutiveSongsCountForEveryDesktopPlatform(t *testing.T) {
	for _, platform := range trackerPlatforms {
		t.Run(platform, func(t *testing.T) {
			s := &trackerSlot{Platform: platform}
			now := time.Unix(1000, 0)
			for _, title := range []string{"First", "Second", "Third"} {
				play(t, s, &now, song(platform, title, 100000), "PL", 90, 80000)
			}
			if s.Counted != 3 {
				t.Fatalf("three consecutive songs must count, got %d", s.Counted)
			}
		})
	}
}

func TestSpotifyPointsComeFromRoomPlaylists(t *testing.T) {
	all := []trackerPlaylist{
		{ID: "a", Platform: "spotify", Points: 50},
		{ID: "b", Platform: "spotify", Points: 0},
		{ID: "c", Platform: "tidal", Points: 12},
	}
	got := spotifyPoints(all)
	if len(got) != 2 || got["a"] != 50 || got["b"] != 0 {
		t.Fatalf("spotify balances wrong: %+v", got)
	}
	if _, ok := got["c"]; ok {
		t.Fatal("other services must not enter the Spotify rotator")
	}
}

func TestTrackerStatusNamesCreditedRoomAcrossSongs(t *testing.T) {
	s := &trackerSlot{Platform: "spotify"}
	now := time.Unix(1000, 0)
	s.observe(now, song("Spotify.exe", "First", 100000), "ROTATED")
	s.PlaylistName = "Next playlist — Next room"
	s.Phase = phaseAsking
	s.started(s.Key, trackerResponse{Matched: true, Ticket: "ticket", RequiredMs: 80000, PlaylistName: "Next playlist"}, nil, now)
	if !strings.Contains(s.statusText(), "Next playlist — Next room") {
		t.Fatal(s.statusText())
	}
	s.observe(now.Add(time.Second), song("Spotify.exe", "Second", 100000), "NEXT")
	if s.PlaylistName != "" {
		t.Fatal("old room survived a playlist change")
	}
}
