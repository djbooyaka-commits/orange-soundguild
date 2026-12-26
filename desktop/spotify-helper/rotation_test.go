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

func TestRotationPointsTargetMovesOnAtTheBalance(t *testing.T) {
	if rotationTargetReached(rotationModeTime, 50, 999) {
		t.Fatal("time mode must not switch on points")
	}
	if rotationTargetReached(rotationModePoints, 50, 49) || !rotationTargetReached(rotationModePoints, 50, 50) {
		t.Fatal("points mode must move on exactly at the target")
	}
	if rotationTargetReached(rotationModeZero, 50, 0) || !rotationTargetReached(rotationModeZero, 50, 1) {
		t.Fatal("0-pt mode must move on as soon as a playlist earns a point")
	}
}

func TestRotationPointsModesSkipPlaylistsAlreadyEarned(t *testing.T) {
	items := []RotationPlaylist{{Name: "A", ID: "a"}, {Name: "B", ID: "b"}, {Name: "C", ID: "c"}}
	points := map[string]int{"a": 50, "b": 0, "c": 12}
	if got := rotationEligible(items, rotationModePoints, 50, points); len(got) != 2 || got[0].ID != "b" || got[1].ID != "c" {
		t.Fatalf("points mode kept a playlist already at the target: %+v", got)
	}
	if got := rotationEligible(items, rotationModeZero, 0, points); len(got) != 1 || got[0].ID != "b" {
		t.Fatalf("0-pt mode must play only playlists with no points: %+v", got)
	}
	if got := rotationEligible(items, rotationModeTime, 50, points); len(got) != 3 {
		t.Fatal("time mode plays every selected playlist")
	}
	if got := rotationUnknownPlaylists(items, points); len(got) != 0 {
		t.Fatalf("known playlists reported unknown: %v", got)
	}
	if got := rotationUnknownPlaylists([]RotationPlaylist{{Name: "Missing", ID: "z"}}, points); len(got) != 1 || got[0] != "Missing" {
		t.Fatalf("a playlist without a balance must be reported: %v", got)
	}
}

func TestRotationAdvanceStopsWhenEveryPlaylistIsDone(t *testing.T) {
	items := []RotationPlaylist{{Name: "A", ID: "a"}, {Name: "B", ID: "b"}}
	r := rotationState{On: true, Items: items, Mode: rotationModePoints, Target: 50, Points: map[string]int{"a": 50, "b": 0}}
	if !r.targetReached() {
		t.Fatal("the playlist at its target must be reported")
	}
	if !r.advance() || r.Index != 1 {
		t.Fatalf("must move to the playlist still below the target: index %d", r.Index)
	}
	if r.targetReached() {
		t.Fatal("the next playlist is below the target")
	}
	r.Points["b"] = 50
	if !r.targetReached() || r.advance() {
		t.Fatal("rotation must stop once every playlist reaches the target")
	}
}

func TestRotationPointsModeHasNoTimer(t *testing.T) {
	items := []RotationPlaylist{{Name: "A", ID: "a"}}
	r := rotationState{On: true, Items: items, Mode: rotationModeZero, Points: map[string]int{"a": 0}, Interval: time.Hour}
	r.started(time.Unix(0, 0))
	if !r.Deadline.IsZero() || r.due(time.Unix(0, 0).Add(10*time.Hour)) {
		t.Fatal("points mode must not switch on a timer")
	}
	if !r.pointsMode() {
		t.Fatal("0-pt mode is a points mode")
	}
	timer := rotationState{On: true, Items: items, Interval: time.Hour}
	timer.started(time.Unix(0, 0))
	if timer.pointsMode() || timer.Deadline.IsZero() {
		t.Fatal("time mode keeps its timer")
	}
}

func TestRotationTargetValueFallsBack(t *testing.T) {
	for _, points := range []int{0, -1, 100001, 2147483647} {
		if got := rotationTargetValue(points); got != 50.0 {
			t.Fatalf("invalid saved target %d produced %v, want 50", points, got)
		}
	}
	for _, points := range []int{1, 50, 100000} {
		if got := rotationTargetValue(points); got != float64(points) {
			t.Fatalf("valid saved target %d produced %v", points, got)
		}
	}
}

func TestRotationSettingsPreserveModeAndTarget(t *testing.T) {
	path := filepath.Join(t.TempDir(), "config.json")
	s := Settings{HoldingPlaylist: "spotify:playlist:1234567890123456789012", RotationText: "Jam | spotify:playlist:1234567890123456789012", RotationMinutes: 180, RotationMode: rotationModeZero, RotationTarget: 150}
	if err := saveSettings(path, s); err != nil {
		t.Fatal(err)
	}
	if got := loadSettings(path); got != s {
		t.Fatalf("settings lost: %+v", got)
	}
	if err := saveSettings(path, Settings{RotationMode: 99, RotationTarget: -5}); err != nil {
		t.Fatal(err)
	}
	if got := loadSettings(path); got.RotationMode != rotationModeTime || got.RotationTarget != 0 {
		t.Fatalf("invalid saved mode/target not reset: %+v", got)
	}
}

func TestWaitingForPlayDoesNotShowRunning(t *testing.T) {
	for _, mode := range []int{rotationModeTime, rotationModePoints, rotationModeZero} {
		r := rotationState{On: true, Mode: mode, Interval: time.Hour}
		if r.showRunning() {
			t.Fatal("opening playlist must not overwrite its status")
		}
		r.failed(time.Now())
		if r.showRunning() {
			t.Fatal("failed Play must retain the error during retry")
		}
		r.started(time.Now())
		if !r.showRunning() {
			t.Fatal("confirmed playback must show running")
		}
		r.stop()
		if r.showRunning() {
			t.Fatal("stopped rotation must not show running")
		}
	}
}
