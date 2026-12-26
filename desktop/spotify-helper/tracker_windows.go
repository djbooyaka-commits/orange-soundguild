package main

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"os/exec"
	"strings"
	"syscall"
	"time"

	. "github.com/lxn/walk/declarative"
)

const notTracking = "(not tracking)"

func (a *App) trackerTab() TabPage {
	return TabPage{Title: "Stream tracker", Layout: VBox{}, Children: []Widget{
		Label{Text: "Counts the songs you play in the Spotify, Tidal, Apple Music and iTunes desktop apps toward your room playlists."},
		Label{Text: "Paste your key at the top, pick your room playlists, then click Start tracking."},
		Composite{Layout: Grid{Columns: 2}, Children: []Widget{
			Label{Text: "Spotify playlist:"}, ComboBox{AssignTo: &a.trackerCombos[0], Model: []string{notTracking}, CurrentIndex: 0, Enabled: false, OnCurrentIndexChanged: a.trackerChoiceChanged},
			Label{Text: "Tidal playlist:"}, ComboBox{AssignTo: &a.trackerCombos[1], Model: []string{notTracking}, CurrentIndex: 0, Enabled: false, OnCurrentIndexChanged: a.trackerChoiceChanged},
			Label{Text: "Apple Music / iTunes playlist:"}, ComboBox{AssignTo: &a.trackerCombos[2], Model: []string{notTracking}, CurrentIndex: 0, Enabled: false, OnCurrentIndexChanged: a.trackerChoiceChanged},
		}},
		Label{Text: "While the playlist rotator is running, tracking starts by itself and Spotify points go to the rotator's current playlist."},
		Label{Text: "A song counts once 100% of it has played, and only if it is on the picked playlist. Web players are not counted here."},
		Composite{Layout: HBox{}, Children: []Widget{
			PushButton{AssignTo: &a.trackerStart, Text: "Start tracking", Enabled: false, OnClicked: a.startTracker},
			PushButton{Text: "Reload playlists", OnClicked: a.loadTrackerPlaylists},
			PushButton{AssignTo: &a.trackerStop, Text: "Stop tracking", Enabled: false, OnClicked: func() {
				a.stopTracker()
				a.trackerInfo.SetText("Stopped. Songs are not being counted.")
			}},
		}},
		Label{AssignTo: &a.trackerStatus[0], Text: "Spotify: stopped."},
		Label{AssignTo: &a.trackerStatus[1], Text: "Tidal: stopped."},
		Label{AssignTo: &a.trackerStatus[2], Text: "Apple Music: stopped."},
		Label{AssignTo: &a.trackerInfo, Text: "Stopped. Copy your key from your room page or Curator page on orangesoundguild.com.", MinSize: Size{Height: 34}},
		VSpacer{},
	}}
}

func (a *App) trackerChoice(i int) string {
	if a.trackerCombos[i] == nil {
		return ""
	}
	at := a.trackerCombos[i].CurrentIndex() - 1
	if at < 0 || at >= len(a.trackerChoices[i]) {
		return ""
	}
	return a.trackerChoices[i][at].ID
}

func (a *App) trackerChoiceChanged() {
	// Filling the lists fires this event too; only the member's own pick is saved.
	if a.trackerFilling {
		return
	}
	path, err := settingsPath()
	if err != nil {
		return
	}
	s := loadSettings(path)
	s.TrackerSpotify, s.TrackerTidal, s.TrackerApple = a.trackerChoice(0), a.trackerChoice(1), a.trackerChoice(2)
	_ = saveSettings(path, s)
}

func (a *App) fillTrackerPlaylists(all []trackerPlaylist) {
	saved := map[string]string{}
	if path, err := settingsPath(); err == nil {
		s := loadSettings(path)
		saved = map[string]string{"spotify": s.TrackerSpotify, "tidal": s.TrackerTidal, "apple_music": s.TrackerApple}
	}
	a.trackerFilling = true
	defer func() { a.trackerFilling = false }()
	for i, platform := range trackerPlatforms {
		a.trackerChoices[i] = playlistsFor(all, platform)
		names, pick := []string{notTracking}, 0
		for n, p := range a.trackerChoices[i] {
			names = append(names, trackerPlaylistLabel(p))
			if p.ID == saved[platform] {
				pick = n + 1
			}
		}
		_ = a.trackerCombos[i].SetModel(names)
		_ = a.trackerCombos[i].SetCurrentIndex(pick)
		a.trackerCombos[i].SetEnabled(true)
	}
}

// Key changes cancel earlier loads and tracking; a response can never fill another account's lists.
func (a *App) trackerKeyChanged() {
	if a.trackerStart == nil {
		return
	}
	if a.trackerLoadCancel != nil {
		a.trackerLoadCancel()
	}
	a.trackerLoadGeneration++
	a.stopTracker()
	a.trackerLoadedKey = ""
	a.fillTrackerPlaylists(nil)
	for _, combo := range a.trackerCombos {
		combo.SetEnabled(false)
	}
	a.trackerStart.SetEnabled(false)
	key := strings.TrimSpace(a.key.Text())
	if key == "" {
		a.trackerInfo.SetText("Paste your Helper key above to load your room playlists.")
		return
	}
	a.trackerInfo.SetText("Loading your room playlists...")
	ctx, cancel := context.WithCancel(context.Background())
	a.trackerLoadCancel = cancel
	go func() {
		timer := time.NewTimer(600 * time.Millisecond)
		defer timer.Stop()
		select {
		case <-ctx.Done():
			return
		case <-timer.C:
		}
		a.window.Synchronize(func() {
			if ctx.Err() == nil {
				a.loadTrackerPlaylists()
			}
		})
	}()
}

func (a *App) loadTrackerPlaylists() {
	if a.trackerLoadCancel != nil {
		a.trackerLoadCancel()
		a.trackerLoadCancel = nil
	}
	a.stopTracker()
	a.trackerLoadGeneration++
	generation := a.trackerLoadGeneration
	key := strings.TrimSpace(a.key.Text())
	a.trackerLoadedKey = ""
	a.trackerStart.SetEnabled(false)
	for _, combo := range a.trackerCombos {
		combo.SetEnabled(false)
	}
	if key == "" {
		a.trackerInfo.SetText("Paste your Helper key above first.")
		return
	}
	a.trackerInfo.SetText("Loading your room playlists...")
	go func() {
		r, err := trackerAPI(map[string]any{"action": "playlists", "key": key})
		a.window.Synchronize(func() {
			if generation != a.trackerLoadGeneration || key != strings.TrimSpace(a.key.Text()) {
				return
			}
			if err != nil {
				a.trackerInfo.SetText("Could not load playlists: " + err.Error() + ". Copy a fresh Helper key or click Reload playlists.")
				return
			}
			a.fillTrackerPlaylists(r.Playlists)
			a.trackerLoadedKey = key
			a.trackerStart.SetEnabled(len(r.Playlists) > 0)
			if len(r.Playlists) == 0 {
				a.trackerInfo.SetText("No supported room playlists. Join a Spotify, Tidal or Apple Music room on OSG, then click Reload playlists.")
			} else {
				a.trackerInfo.SetText("Playlists ready. Pick the playlist you are playing, then click Start tracking.")
			}
		})
	}()
}

func (a *App) startTracker() {
	if a.trackerOn {
		return
	}
	key := strings.TrimSpace(a.key.Text())
	if key == "" || key != a.trackerLoadedKey {
		a.loadTrackerPlaylists()
		return
	}
	// A running rotator supplies the Spotify playlist itself.
	selected := a.rotation.On
	for i := range trackerPlatforms {
		if a.trackerChoice(i) != "" {
			selected = true
		}
	}
	if !selected {
		a.trackerInfo.SetText("Pick at least one room playlist before starting tracking.")
		return
	}
	a.trackerGeneration++
	generation := a.trackerGeneration
	a.trackerStart.SetEnabled(false)
	for i, platform := range trackerPlatforms {
		a.trackerSlots[i] = &trackerSlot{Platform: platform}
	}
	a.trackerOn, a.trackerKey = true, key
	a.trackerStop.SetEnabled(true)
	a.trackerInfo.SetText("Tracking. Keep your desktop player and this Helper open.")
	ctx, cancel := context.WithCancel(context.Background())
	a.trackerCancel = cancel
	a.trackerTick(generation, mediaReading{}, time.Now())
	go a.readMedia(ctx, generation)
}

func (a *App) stopTracker() {
	a.trackerGeneration++
	if a.trackerCancel != nil {
		a.trackerCancel()
		a.trackerCancel = nil
	}
	a.trackerOn = false
	if a.trackerStart != nil {
		a.trackerStart.SetEnabled(a.trackerLoadedKey != "")
		a.trackerStop.SetEnabled(false)
		for i, platform := range trackerPlatforms {
			a.trackerStatus[i].SetText(trackerPlatformNames[platform] + ": stopped.")
		}
	}
}

func (a *App) trackerTick(generation int, r mediaReading, now time.Time) {
	if generation != a.trackerGeneration || !a.trackerOn {
		return
	}
	for i, platform := range trackerPlatforms {
		slot := a.trackerSlots[i]
		playlist := a.trackerChoice(i)
		if platform == "spotify" {
			playlist = spotifyTrackerPlaylist(a.rotation, playlist)
		}
		action := slot.observe(now, playingSession(r.Sessions, platform), playlist)
		for _, p := range a.trackerChoices[i] {
			if p.ID == playlist {
				slot.PlaylistName = p.Name
				if p.Room != "" {
					slot.PlaylistName += " — " + p.Room
				}
				break
			}
		}
		switch action {
		case actionStart:
			a.trackerRequest(generation, slot, startPayload(a.trackerKey, slot), true)
		case actionComplete:
			a.trackerRequest(generation, slot, map[string]any{"action": "complete", "key": a.trackerKey, "ticket": slot.Ticket}, false)
		}
		if r.Error != "" && playingSession(r.Sessions, platform) == nil && playlist != "" {
			a.trackerStatus[i].SetText(trackerPlatformNames[platform] + " [" + slot.PlaylistName + "]: playback reading unavailable; retrying automatically.")
		} else {
			a.trackerStatus[i].SetText(slot.statusText())
		}
	}
}

func (a *App) trackerRequest(generation int, slot *trackerSlot, payload map[string]any, start bool) {
	key := slot.Key
	go func() {
		r, err := trackerAPI(payload)
		a.window.Synchronize(func() {
			if generation != a.trackerGeneration {
				return
			}
			if start {
				slot.started(key, r, err, time.Now())
			} else {
				slot.completed(key, r, err, time.Now())
			}
			total := 0
			for _, s := range a.trackerSlots {
				total += s.Counted
			}
			if err != nil {
				a.trackerInfo.SetText("Tracking, but OSG could not be reached just now (" + err.Error() + "). Trying again shortly.")
			} else {
				a.trackerInfo.SetText(fmt.Sprintf("Tracking. %d song(s) counted since you started. Keep this Helper open.", total))
			}
		})
	}()
}

// Windows itself reports what each desktop player shows; nothing is read from the
// players' windows and no keys are sent. The reader ends when this Helper does.

func runMediaReader(ctx context.Context, each func(mediaReading)) bool {
	cmd := exec.CommandContext(ctx, "powershell.exe", mediaReaderArguments()...)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	out, err := cmd.StdoutPipe()
	if err != nil || cmd.Start() != nil {
		return false
	}
	got := false
	lines := bufio.NewScanner(out)
	lines.Buffer(make([]byte, 0, 64<<10), 1<<20)
	for lines.Scan() {
		var r mediaReading
		if json.Unmarshal(lines.Bytes(), &r) == nil {
			got = true
			each(r)
		}
	}
	_ = cmd.Wait()
	return got
}

func (a *App) readMedia(ctx context.Context, generation int) {
	failures := 0
	for ctx.Err() == nil {
		got := runMediaReader(ctx, func(r mediaReading) {
			now := time.Now()
			a.window.Synchronize(func() { a.trackerTick(generation, r, now) })
		})
		if ctx.Err() != nil {
			return
		}
		if got {
			failures = 0
		} else if failures++; failures >= 3 {
			a.window.Synchronize(func() {
				if generation != a.trackerGeneration {
					return
				}
				a.stopTracker()
				a.trackerInfo.SetText("Stopped. Windows did not report what is playing. This needs Windows 10 (version 1809 or newer) or Windows 11.")
			})
			return
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(5 * time.Second):
		}
	}
}
