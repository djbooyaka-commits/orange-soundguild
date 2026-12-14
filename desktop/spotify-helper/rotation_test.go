package main

import (
	"path/filepath"
	"testing"
	"time"
)

func TestRotationThreeHoursAndOff(t *testing.T) {
	items, err := parseRotation("Jam | https://open.spotify.com/playlist/1234567890123456789012\nNext | spotify:playlist:abcdefghijklmnopqrstuv", false)
	if err != nil {
		t.Fatal(err)
	}
	r := rotationState{On: true, Items: items, Interval: 3 * time.Hour}
	now := time.Unix(0, 0)
	r.started(now)
	if r.due(now.Add(3*time.Hour-time.Second)) || !r.due(now.Add(3*time.Hour)) {
		t.Fatal("three hour boundary incorrect")
	}
	r.next()
	if r.Index != 1 || r.due(now.Add(10*time.Hour)) {
		t.Fatal("must wait for playback confirmation")
	}
	r.started(now)
	r.stop()
	if r.due(now.Add(10 * time.Hour)) {
		t.Fatal("OFF did not stop switching")
	}
	r.next()
	if r.Index != 0 {
		t.Fatal("playlist order did not loop")
	}
}
func TestRotationRuntimeIsExplicit(t *testing.T) {
	items, err := parseRotation("Jam | spotify:playlist:1234567890123456789012 | 90", true)
	if err != nil {
		t.Fatal(err)
	}
	r := rotationState{On: true, Items: items, Interval: 3 * time.Hour, RuntimeMode: true}
	now := time.Unix(0, 0)
	r.started(now)
	if r.due(now.Add(89*time.Minute)) || !r.due(now.Add(90*time.Minute)) {
		t.Fatal("entered runtime not used")
	}
	for _, text := range []string{"Jam | invalid", "Jam | spotify:playlist:1234567890123456789012", "Jam | spotify:playlist:1234567890123456789012 | 90oops"} {
		if _, err := parseRotation(text, true); err == nil {
			t.Fatal("accepted invalid runtime", text)
		}
	}
}
func TestRotationSettingsPreserveHoldingLink(t *testing.T) {
	path := filepath.Join(t.TempDir(), "config.json")
	s := Settings{HoldingPlaylist: "spotify:playlist:1234567890123456789012", RotationText: "Jam | spotify:playlist:1234567890123456789012", RotationMinutes: 180}
	if err := saveSettings(path, s); err != nil {
		t.Fatal(err)
	}
	got := loadSettings(path)
	if got != s {
		t.Fatalf("settings lost: %+v", got)
	}
}

func TestRotationStartupMinutes(t *testing.T) {
	for _, minutes := range []int{0, -1, 10081, 2147483647} {
		if got := rotationMinutesValue(minutes); got != 180.0 {
			t.Fatalf("invalid saved minutes %d produced %v, want 180", minutes, got)
		}
	}
	for _, minutes := range []int{1, 180, 10080} {
		if got := rotationMinutesValue(minutes); got != float64(minutes) {
			t.Fatalf("valid saved minutes %d produced %v", minutes, got)
		}
	}
}

func TestRotationSimplePlaylistEntry(t *testing.T) {
	const id = "1234567890123456789012"
	for _, text := range []string{"https://open.spotify.com/playlist/" + id + "?si=test", "spotify:playlist:" + id} {
		items, err := parseRotation(text, false)
		if err != nil || len(items) != 1 {
			t.Fatalf("plain link rejected: %q, %v", text, err)
		}
		if items[0].ID != id || items[0].Name != "" || rotationPlaylistLabel(items[0], 0) != "Playlist 1" {
			t.Fatalf("plain link must not guess a Spotify Play name: %+v", items[0])
		}
	}
	for _, text := range []string{"The Mary Go-Round https://open.spotify.com/playlist/" + id, "The Mary Go-Round | spotify:playlist:" + id} {
		items, err := parseRotation(text, false)
		if err != nil || items[0].Name != "The Mary Go-Round" || items[0].ID != id {
			t.Fatalf("optional name rejected: %q, %v", text, err)
		}
	}
	items, err := parseRotation("\nhttps://open.spotify.com/playlist/"+id+"\r\nspotify:playlist:abcdefghijklmnopqrstuv\n", false)
	if err != nil || len(items) != 2 || rotationPlaylistLabel(items[1], 1) != "Playlist 2" {
		t.Fatalf("multiple plain links rejected: %+v, %v", items, err)
	}
	if _, err := parseRotation("https://open.spotify.com/track/"+id, false); err == nil {
		t.Fatal("track link accepted as playlist")
	}
}

func TestRotationRetriesPlayWithoutAClick(t *testing.T) {
	items, err := parseRotation("spotify:playlist:1234567890123456789012\nspotify:playlist:abcdefghijklmnopqrstuv", false)
	if err != nil {
		t.Fatal(err)
	}
	r := rotationState{On: true, Items: items, Interval: 3 * time.Hour}
	now := time.Unix(0, 0)
	if r.retryDue(now.Add(time.Hour)) {
		t.Fatal("retry scheduled before any failure")
	}
	r.failed(now)
	if r.retryDue(now.Add(59*time.Second)) || !r.retryDue(now.Add(time.Minute)) {
		t.Fatal("first retry must come after one minute")
	}
	for i := 0; i < 5; i++ {
		r.failed(now)
	}
	if r.retryDue(now.Add(9*time.Minute)) || !r.retryDue(now.Add(10*time.Minute)) {
		t.Fatal("later retries must slow to ten minutes")
	}
	r.started(now)
	if r.retryDue(now.Add(time.Hour)) || r.Attempts != 0 {
		t.Fatal("playing playlist must not be reopened")
	}
	r.failed(now)
	r.stop()
	if r.retryDue(now.Add(time.Hour)) {
		t.Fatal("Stop must cancel retries")
	}
}

func TestPlaylistNameFromEmbed(t *testing.T) {
	if got := playlistNameFromEmbed([]byte(`{"title":" That's My Jam ","html":"x"}`)); got != "That's My Jam" {
		t.Fatalf("name = %q", got)
	}
	for _, body := range []string{"", "not json", `{"title":""}`, `{"title":"a\nb"}`} {
		if got := playlistNameFromEmbed([]byte(body)); got != "" {
			t.Fatalf("accepted %q as %q", body, got)
		}
	}
}
