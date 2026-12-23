package main

import (
	"bufio"
	"context"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"strconv"
	"strings"
	"syscall"
	"time"
	"unicode/utf16"

	. "github.com/lxn/walk/declarative"
)

const notTracking = "(not tracking)"

func (a *App) trackerTab() TabPage {
	return TabPage{Title: "Stream tracker", Layout: VBox{}, Children: []Widget{
		Label{Text: "Counts the songs you play in the Spotify, Tidal and Apple Music desktop apps toward your room playlists."},
		Label{Text: "Paste your key at the top, click Start tracking, then pick the room playlist you are playing in each app."},
		Composite{Layout: Grid{Columns: 2}, Children: []Widget{
			Label{Text: "Spotify playlist:"}, ComboBox{AssignTo: &a.trackerCombos[0], Model: []string{notTracking}, CurrentIndex: 0, Enabled: false, OnCurrentIndexChanged: a.trackerChoiceChanged},
			Label{Text: "Tidal playlist:"}, ComboBox{AssignTo: &a.trackerCombos[1], Model: []string{notTracking}, CurrentIndex: 0, Enabled: false, OnCurrentIndexChanged: a.trackerChoiceChanged},
			Label{Text: "Apple Music playlist:"}, ComboBox{AssignTo: &a.trackerCombos[2], Model: []string{notTracking}, CurrentIndex: 0, Enabled: false, OnCurrentIndexChanged: a.trackerChoiceChanged},
		}},
		Label{Text: "While the playlist rotator is running, Spotify points go to the rotator's current playlist instead of the one picked here."},
		Label{Text: "A song counts once 100% of it has played, and only if it is on the picked playlist. Web players are not counted here."},
		Composite{Layout: HBox{}, Children: []Widget{
			PushButton{AssignTo: &a.trackerStart, Text: "Start tracking", OnClicked: a.startTracker},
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
	if a.trackerFilling || !a.trackerOn {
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

func (a *App) startTracker() {
	if a.trackerOn {
		return
	}
	key := strings.TrimSpace(a.key.Text())
	if key == "" {
		a.trackerInfo.SetText("Paste your key in the box at the top first. Copy it from your room page or Curator page.")
		return
	}
	a.trackerGeneration++
	generation := a.trackerGeneration
	a.trackerStart.SetEnabled(false)
	a.trackerInfo.SetText("Loading your room playlists...")
	go func() {
		r, err := trackerAPI(map[string]any{"action": "playlists", "key": key})
		a.window.Synchronize(func() {
			if generation != a.trackerGeneration {
				return
			}
			if err != nil {
				a.trackerStart.SetEnabled(true)
				if strings.Contains(err.Error(), "not connected") {
					a.trackerInfo.SetText("That key was not accepted. Copy a new key from your room page or Curator page.")
				} else {
					a.trackerInfo.SetText(err.Error())
				}
				return
			}
			a.fillTrackerPlaylists(r.Playlists)
			for i, platform := range trackerPlatforms {
				a.trackerSlots[i] = &trackerSlot{Platform: platform}
			}
			a.trackerOn, a.trackerKey = true, key
			a.trackerStop.SetEnabled(true)
			a.trackerInfo.SetText("Tracking. Pick the room playlist you are playing in each app. Keep this Helper open.")
			ctx, cancel := context.WithCancel(context.Background())
			a.trackerCancel = cancel
			go a.readMedia(ctx, generation)
		})
	}()
}

func (a *App) stopTracker() {
	a.trackerGeneration++
	if a.trackerCancel != nil {
		a.trackerCancel()
		a.trackerCancel = nil
	}
	a.trackerOn = false
	if a.trackerStart != nil {
		a.trackerStart.SetEnabled(true)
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
		switch slot.observe(now, playingSession(r.Sessions, platform), playlist) {
		case actionStart:
			a.trackerRequest(generation, slot, startPayload(a.trackerKey, slot), true)
		case actionComplete:
			a.trackerRequest(generation, slot, map[string]any{"action": "complete", "key": a.trackerKey, "ticket": slot.Ticket}, false)
		}
		a.trackerStatus[i].SetText(slot.statusText())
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
func mediaReaderScript() string {
	return `
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask=([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation` + "`" + `1' })[0]
function Await($op,$type) {
 $t=$asTask.MakeGenericMethod($type).Invoke($null,@($op))
 [void]$t.Wait(1500)
 if (-not $t.IsCompleted) { throw 'timeout' }
 $t.Result
}
$M=[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime]
$P=[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties,Windows.Media.Control,ContentType=WindowsRuntime]
$owner=` + strconv.Itoa(os.Getpid()) + `
while ($true) {
 if (-not (Get-Process -Id $owner -ErrorAction SilentlyContinue)) { exit 0 }
 $rows=@()
 try {
  $mgr=Await ($M::RequestAsync()) $M
  foreach ($s in $mgr.GetSessions()) {
   $app=[string]$s.SourceAppUserModelId
   if ($app -notmatch '(?i)spotify|tidal|wimpmusic|applemusic|apple music' -or $app -match '(?i)chrome|msedge|firefox|brave|opera|vivaldi') { continue }
  try {
   $p=Await ($s.TryGetMediaPropertiesAsync()) $P
   $i=$s.GetPlaybackInfo()
   $t=$s.GetTimelineProperties()
   $rows+=@{app=[string]$s.SourceAppUserModelId;title=[string]$p.Title;artist=[string]$p.Artist;status=[int]$i.PlaybackStatus;position=[double]$t.Position.TotalMilliseconds;duration=[double]($t.EndTime-$t.StartTime).TotalMilliseconds}
  } catch {}
  }
 } catch {}
 $json=ConvertTo-Json -Compress -Depth 4 -InputObject @{sessions=@($rows)}
 [Console]::Out.WriteLine([regex]::Replace($json,'[^\x20-\x7e]',{param($m) '\u{0:x4}' -f [int][char]$m.Value}))
 Start-Sleep -Seconds 2
}
`
}

func runMediaReader(ctx context.Context, each func(mediaReading)) bool {
	units := utf16.Encode([]rune(mediaReaderScript()))
	raw := make([]byte, 2*len(units))
	for i, u := range units {
		binary.LittleEndian.PutUint16(raw[2*i:], u)
	}
	cmd := exec.CommandContext(ctx, "powershell.exe", "-NoProfile", "-NonInteractive", "-EncodedCommand", base64.StdEncoding.EncodeToString(raw))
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
