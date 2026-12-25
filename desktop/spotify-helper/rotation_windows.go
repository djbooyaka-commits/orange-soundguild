package main

import (
	"context"
	"encoding/base64"
	"encoding/binary"
	"fmt"
	"math/rand"
	"os/exec"
	"strconv"
	"strings"
	"syscall"
	"time"
	"unicode/utf16"

	"github.com/lxn/walk"
	. "github.com/lxn/walk/declarative"
	"github.com/lxn/win"
)

func (a *App) rotationTab() TabPage {
	return TabPage{Title: "Playlist rotator", Layout: VBox{}, Children: []Widget{
		Label{Text: "Click Load my OSG playlists (or paste playlist links, one per line), tick the playlists to play, then Start rotation."},
		TextEdit{AssignTo: &a.rotationText, VScroll: true, MinSize: Size{Height: 55}, MaxSize: Size{Height: 80}},
		Composite{Layout: HBox{}, Children: []Widget{
			PushButton{AssignTo: &a.rotationLoad, Text: "Load my OSG playlists", OnClicked: a.loadRotationPlaylists},
			PushButton{AssignTo: &a.rotationRefresh, Text: "Update checklist", OnClicked: a.refreshRotationChecklist},
			PushButton{AssignTo: &a.rotationSelectAll, Text: "Select All", OnClicked: func() { a.setAllRotation(true) }},
			PushButton{AssignTo: &a.rotationClearAll, Text: "Clear All", OnClicked: func() { a.setAllRotation(false) }},
		}},
		TableView{AssignTo: &a.rotationList, CheckBoxes: true, MinSize: Size{Height: 100}, Columns: []TableViewColumn{
			{Title: "Playlist", Width: 220}, {Title: "Spotify link", Width: 390},
		}},
		CheckBox{AssignTo: &a.rotationShuffle, Text: "Shuffle playlist play order", OnCheckedChanged: func() { a.saveRotationPreferences() }},
		Composite{Layout: HBox{}, Children: []Widget{
			Label{Text: "Switch playlist by:"},
			ComboBox{AssignTo: &a.rotationMode, Model: rotationModeNames, CurrentIndex: 0, OnCurrentIndexChanged: a.rotationModeChanged},
			Label{Text: "Every (minutes):"},
			NumberEdit{AssignTo: &a.rotationMinutes, Value: rotationMinutesValue(180), MinValue: 1, MaxValue: 10080, Decimals: 0},
			Label{Text: "Target points:"},
			NumberEdit{AssignTo: &a.rotationTarget, Value: rotationTargetValue(50), MinValue: 1, MaxValue: 100000, Decimals: 0, Enabled: false, OnValueChanged: func() { a.saveRotationPreferences() }},
		}},
		Label{AssignTo: &a.rotationModeHelp, Text: "Timer mode does not detect playlist completion. Keep Spotify repeat and autoplay off. Pauses do not pause this timer."},
		Composite{Layout: HBox{}, Children: []Widget{
			PushButton{AssignTo: &a.rotationToggle, Text: "Start rotation", OnClicked: a.startRotation},
			PushButton{AssignTo: &a.rotationStop, Text: "Stop rotation", Enabled: false, OnClicked: func() {
				a.stopRotation()
				a.rotationStatus.SetText("Stopped. No more playlist switches. Spotify keeps playing.")
			}},
		}},
		PushButton{AssignTo: &a.rotationConfirm, Text: "Music is playing — start countdown", Visible: false, Enabled: false, OnClicked: a.confirmRotation},
		Label{AssignTo: &a.rotationStatus, Text: "Stopped. Tick playlists, then Start rotation. 180 minutes = 3 hours. Keep this Helper and Spotify open."},
	}}
}
func (a *App) stopRotation() {
	a.rotationGeneration++
	a.rotationPointsGeneration++
	if a.rotationCancel != nil {
		a.rotationCancel()
		a.rotationCancel = nil
	}
	a.rotation.stop()
	if a.rotationToggle != nil {
		a.rotationToggle.SetEnabled(true)
		a.rotationStop.SetEnabled(false)
		a.rotationConfirm.SetEnabled(false)
		a.rotationConfirm.SetVisible(false)
		a.rotationText.SetEnabled(true)
		a.rotationMinutes.SetEnabled(true)
		a.rotationMode.SetEnabled(true)
		a.rotationTarget.SetEnabled(a.rotationModeIndex() == rotationModePoints)
		a.enableRotationChecklist(true)
	}
}
func (a *App) startRotation() {
	if a.rotation.On {
		return
	}
	if a.busy {
		a.rotationStatus.SetText("Finish the current paste before starting rotation.")
		return
	}
	if a.rotationChecklist == nil || a.rotationLoadedText != a.rotationText.Text() {
		a.refreshRotationChecklist()
	}
	if a.rotationChecklist == nil || a.rotationLoadedText != a.rotationText.Text() {
		return
	}
	items, err := selectedRotation(a.rotationChecklist.rows, a.rotationShuffle.Checked(), rand.New(rand.NewSource(time.Now().UnixNano())))
	if err != nil {
		a.rotationStatus.SetText(err.Error())
		return
	}
	if mode := a.rotationModeIndex(); mode != rotationModeTime {
		a.startPointsRotation(items, mode, int(a.rotationTarget.Value()))
		return
	}
	if err := a.saveRotationSettings(); err != nil {
		a.rotationStatus.SetText("Could not save rotator settings: " + err.Error())
		return
	}
	a.rotation = rotationState{On: true, Items: items, Interval: time.Duration(a.rotationMinutes.Value()) * time.Minute}
	a.rotationToggle.SetEnabled(false)
	a.rotationStop.SetEnabled(true)
	a.rotationText.SetEnabled(false)
	a.rotationMinutes.SetEnabled(false)
	a.enableRotationChecklist(false)
	a.trackWithRotation()
	a.openRotationPlaylist()
}

// The rotator's own preferences, written the same way from every start path.
func (a *App) saveRotationSettings() error {
	path, err := settingsPath()
	if err != nil {
		return err
	}
	s := loadSettings(path)
	s.HoldingPlaylist = a.holdingPlaylist.Text()
	s.RotationText = a.rotationText.Text()
	s.RotationMinutes = int(a.rotationMinutes.Value())
	s.RotationExcluded = excludedRotationIDs(a.rotationChecklist.rows)
	s.RotationShuffle = a.rotationShuffle.Checked()
	s.RotationMode = a.rotationModeIndex()
	s.RotationTarget = int(a.rotationTarget.Value())
	return saveSettings(path, s)
}

func (a *App) rotationModeIndex() int {
	if a.rotationMode == nil {
		return rotationModeTime
	}
	at := a.rotationMode.CurrentIndex()
	if at < 0 || at >= len(rotationModeNames) {
		return rotationModeTime
	}
	return at
}

// Points modes read OSG's own balance, so the target box only matters in Points mode.
func (a *App) rotationModeChanged() {
	if a.rotationTarget == nil || a.rotationModeHelp == nil {
		return
	}
	mode := a.rotationModeIndex()
	a.rotationTarget.SetEnabled(mode == rotationModePoints)
	switch mode {
	case rotationModePoints:
		a.rotationModeHelp.SetText("Points mode: OSG reads each playlist's points balance and moves to the next one when it reaches your target. Playlists already at or above the target are skipped.")
	case rotationModeZero:
		a.rotationModeHelp.SetText("0-pt mode: only playlists with no points are played, and the rotator moves on as soon as the current one earns a point. It stops when every playlist has points.")
	default:
		a.rotationModeHelp.SetText("Timer mode does not detect playlist completion. Keep Spotify repeat and autoplay off. Pauses do not pause this timer.")
	}
	a.saveRotationPreferences()
}

// Points rotation starts only after OSG confirms it can report every playlist's balance.
func (a *App) startPointsRotation(items []RotationPlaylist, mode, target int) {
	key := strings.TrimSpace(a.key.Text())
	if key == "" {
		a.rotationStatus.SetText("Paste your OSG key above first - points rotation reads your playlist points from OSG.")
		return
	}
	a.rotationStatus.SetText("Checking your playlist points on OSG...")
	a.rotationToggle.SetEnabled(false)
	generation := a.rotationGeneration
	go func() {
		r, err := trackerAPI(map[string]any{"action": "playlists", "key": key})
		a.window.Synchronize(func() {
			if generation != a.rotationGeneration {
				return
			}
			a.rotationToggle.SetEnabled(true)
			if err != nil {
				a.rotationStatus.SetText("Could not check playlist points: " + err.Error())
				return
			}
			a.adoptTrackerPlaylists(key, r.Playlists)
			a.beginPointsRotation(items, mode, target, spotifyPoints(r.Playlists))
		})
	}()
}

func (a *App) beginPointsRotation(items []RotationPlaylist, mode, target int, points map[string]int) {
	if unknown := rotationUnknownPlaylists(items, points); len(unknown) > 0 {
		a.rotationStatus.SetText("OSG cannot count points for: " + strings.Join(unknown, ", ") + ". Pick playlists that are in your rooms, or use Time mode.")
		return
	}
	eligible := rotationEligible(items, mode, target, points)
	if len(eligible) == 0 {
		if mode == rotationModeZero {
			a.rotationStatus.SetText("Every selected playlist already has points. Pick playlists at 0 pts, or switch to Points mode.")
		} else {
			a.rotationStatus.SetText(fmt.Sprintf("Every selected playlist already has %d or more points.", target))
		}
		return
	}
	if err := a.saveRotationSettings(); err != nil {
		a.rotationStatus.SetText("Could not save rotator settings: " + err.Error())
		return
	}
	a.rotation = rotationState{On: true, Items: eligible, Mode: mode, Target: target, Points: points}
	a.rotationPointsGeneration++
	a.rotationToggle.SetEnabled(false)
	a.rotationStop.SetEnabled(true)
	a.rotationText.SetEnabled(false)
	a.rotationMinutes.SetEnabled(false)
	a.rotationMode.SetEnabled(false)
	a.rotationTarget.SetEnabled(false)
	a.enableRotationChecklist(false)
	a.trackWithRotation()
	a.openRotationPlaylist()
}
func (a *App) confirmRotation() {
	if !a.rotation.On || !a.rotation.Deadline.IsZero() {
		return
	}
	a.rotationGeneration++
	if a.rotationCancel != nil {
		a.rotationCancel()
		a.rotationCancel = nil
	}
	a.rotation.started(time.Now())
	a.rotationConfirm.SetEnabled(false)
	a.rotationConfirm.SetVisible(false)
	a.showRotationCountdown()
}
func (a *App) showRotationCountdown() {
	if !a.rotation.On {
		return
	}
	if a.rotation.pointsMode() {
		a.showRotationPoints()
		return
	}
	if a.rotation.Deadline.IsZero() {
		return
	}
	left := time.Until(a.rotation.Deadline).Round(time.Second)
	if left < 0 {
		left = 0
	}
	a.rotationStatus.SetText(fmt.Sprintf("Running — %s (%d of %d). Next switch in %s.", rotationPlaylistLabel(a.rotation.Items[a.rotation.Index], a.rotation.Index), a.rotation.Index+1, len(a.rotation.Items), left))
}
func (a *App) openRotationPlaylist() {
	if !a.rotation.On {
		return
	}
	p := a.rotation.Items[a.rotation.Index]
	label := rotationPlaylistLabel(p, a.rotation.Index)
	a.rotationConfirm.SetEnabled(false)
	a.rotationConfirm.SetVisible(false)
	a.rotationStatus.SetText("Opening " + label + " in Spotify...")
	if !win.ShellExecute(a.window.Handle(), syscall.StringToUTF16Ptr("open"), syscall.StringToUTF16Ptr("spotify:playlist:"+p.ID), nil, nil, win.SW_SHOWNORMAL) {
		a.stopRotation()
		a.rotationStatus.SetText("OFF — install and open Spotify desktop first.")
		return
	}
	a.rotationGeneration++
	generation := a.rotationGeneration
	index := a.rotation.Index
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	a.rotationCancel = cancel
	go func() {
		defer cancel()
		name := p.Name
		if name == "" {
			// A pasted link has no name; Spotify's public playlist description supplies it.
			name = lookupPlaylistName(ctx, p.ID)
		}
		err := fmt.Errorf("playlist name unavailable")
		if name != "" {
			focusSpotifyWindow()
			err = playSpotifyPlaylist(ctx, name)
		}
		a.window.Synchronize(func() {
			if generation != a.rotationGeneration || !a.rotation.On {
				return
			}
			a.rotationCancel = nil
			if name != "" && index < len(a.rotation.Items) {
				a.rotation.Items[index].Name = name
			}
			if err != nil {
				a.rotation.failed(time.Now())
				a.rotationConfirm.SetVisible(true)
				a.rotationConfirm.SetEnabled(true)
				a.rotationStatus.SetText("Could not press Play on " + rotationPlaylistLabel(a.rotation.Items[index], index) + " automatically. Trying again by itself shortly — or press Play in Spotify and click the button below.")
				return
			}
			a.rotation.started(time.Now())
			a.showRotationCountdown()
		})
	}()
}
func (a *App) runRotationTicker() {
	ctx, cancel := context.WithCancel(context.Background())
	a.window.Closing().Attach(func(canceled *bool, reason walk.CloseReason) {
		if !*canceled {
			cancel()
			a.stopRotation()
		}
	})
	go func() {
		ticker := time.NewTicker(time.Second)
		defer ticker.Stop()
		points := time.NewTicker(30 * time.Second)
		defer points.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case now := <-ticker.C:
				a.window.Synchronize(func() {
					if a.rotation.due(now) {
						a.rotation.next()
						a.openRotationPlaylist()
					} else if a.rotation.retryDue(now) {
						a.rotation.RetryAt = time.Time{}
						a.openRotationPlaylist()
					} else {
						a.showRotationCountdown()
					}
				})
			case <-points.C:
				a.refreshRotationPoints()
			}
		}
	}()
}

// Press only the Play control of the named playlist, inside a verified Spotify process.
// Never send Space/MediaPlayPause: those can resume the old playlist or pause music.
// Every accepted control starts the named playlist, so several matches are equally right.
func playSpotifyPlaylist(ctx context.Context, name string) error {
	hwnd := findSpotifyWindow()
	if hwnd == 0 {
		return fmt.Errorf("Spotify window unavailable")
	}
	var pid uint32
	win.GetWindowThreadProcessId(hwnd, &pid)
	script := `
$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$p=Get-Process -Id ` + strconv.FormatUint(uint64(pid), 10) + `
if ([IO.Path]::GetFileName($p.Path) -ine 'Spotify.exe') { exit 2 }
$hwnd=[IntPtr]` + strconv.FormatUint(uint64(hwnd), 10) + `
$root=[System.Windows.Automation.AutomationElement]::FromHandle($hwnd)
$name='` + strings.ReplaceAll(name, "'", "''") + `'
$A=[System.Windows.Automation.AutomationElement]
$scope=[System.Windows.Automation.TreeScope]::Descendants
$ic=[System.Windows.Automation.PropertyConditionFlags]::IgnoreCase
$isButton=[System.Windows.Automation.PropertyCondition]::new($A::ControlTypeProperty,[System.Windows.Automation.ControlType]::Button)
function Named($text) { [System.Windows.Automation.AndCondition]::new($isButton,[System.Windows.Automation.PropertyCondition]::new($A::NameProperty,$text,$ic)) }
function Usable($list,$minWidth,$aboveBar) {
 $bottom=$root.Current.BoundingRectangle.Bottom-110
 $best=$null
 foreach ($b in $list) {
  $r=$b.Current.BoundingRectangle
  if (-not $b.Current.IsEnabled -or $b.Current.IsOffscreen -or $r.Width -lt $minWidth) { continue }
  if ($aboveBar -and ($r.Top+$r.Height/2) -gt $bottom) { continue }
  if ($best -eq $null -or $r.Width -gt $best.Current.BoundingRectangle.Width) { $best=$b }
 }
 $best
}
$until=[DateTime]::UtcNow.AddSeconds(25)
do {
 $onPage=$root.FindAll($scope,[System.Windows.Automation.PropertyCondition]::new($A::NameProperty,$name,$ic)).Count -gt 0
 if ($onPage) {
  # Already playing this playlist: its own control reads Pause.
  if ((Usable ($root.FindAll($scope,(Named ('Pause '+$name)))) 1 $false) -ne $null) { exit 0 }
  $target=Usable ($root.FindAll($scope,(Named ('Play '+$name)))) 1 $false
  # Older Spotify labels the playlist's large button just Play; skip the player bar at the bottom.
  if ($target -eq $null) { $target=Usable ($root.FindAll($scope,(Named 'Play'))) 40 $true }
  if ($target -ne $null) {
   try {
    $target.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    exit 0
   } catch {
    Add-Type -Namespace Osg -Name Native -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y); [DllImport("user32.dll")] public static extern void mouse_event(uint f,uint x,uint y,uint d,UIntPtr e);'
    if ([Osg.Native]::GetForegroundWindow() -ne $hwnd) { exit 4 }
    $r=$target.Current.BoundingRectangle
    [void][Osg.Native]::SetCursorPos([int]($r.Left+$r.Width/2),[int]($r.Top+$r.Height/2))
    [Osg.Native]::mouse_event(2,0,0,0,[UIntPtr]::Zero)
    [Osg.Native]::mouse_event(4,0,0,0,[UIntPtr]::Zero)
    exit 0
   }
  }
 }
 Start-Sleep -Milliseconds 400
} while ([DateTime]::UtcNow -lt $until)
exit 3
`
	// Encoded so quotes inside the script survive the Windows command line.
	units := utf16.Encode([]rune(script))
	raw := make([]byte, 2*len(units))
	for i, u := range units {
		binary.LittleEndian.PutUint16(raw[2*i:], u)
	}
	cmd := exec.CommandContext(ctx, "powershell.exe", "-NoProfile", "-NonInteractive", "-EncodedCommand", base64.StdEncoding.EncodeToString(raw))
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	return cmd.Run()
}

// Points rotation reports OSG's balance for the playlist now playing.
func (a *App) showRotationPoints() {
	if !a.rotation.On || !a.rotation.pointsMode() || a.rotation.Index >= len(a.rotation.Items) {
		return
	}
	p := a.rotation.Items[a.rotation.Index]
	points := a.rotation.Points[p.ID]
	left := len(rotationEligible(a.rotation.Items, a.rotation.Mode, a.rotation.Target, a.rotation.Points))
	if a.rotation.Mode == rotationModeZero {
		a.rotationStatus.SetText(fmt.Sprintf("Running - %s (%d pts). Moves on as soon as it earns a point. %d of %d playlists still at 0 pts.", rotationPlaylistLabel(p, a.rotation.Index), points, left, len(a.rotation.Items)))
		return
	}
	a.rotationStatus.SetText(fmt.Sprintf("Running - %s (%d of %d pts). Next playlist at %d pts. %d of %d playlists still to go.", rotationPlaylistLabel(p, a.rotation.Index), points, a.rotation.Target, a.rotation.Target, left, len(a.rotation.Items)))
}

// OSG's own balance decides when the rotator moves on; a failed read never stops playback.
func (a *App) refreshRotationPoints() {
	if !a.rotation.On || !a.rotation.pointsMode() || a.rotationPointsBusy {
		return
	}
	key := strings.TrimSpace(a.key.Text())
	if key == "" {
		return
	}
	generation := a.rotationPointsGeneration
	a.rotationPointsBusy = true
	go func() {
		r, err := trackerAPI(map[string]any{"action": "playlists", "key": key})
		a.window.Synchronize(func() {
			a.rotationPointsBusy = false
			if generation != a.rotationPointsGeneration || !a.rotation.On {
				return
			}
			if err != nil {
				a.rotationStatus.SetText("Rotation continues, but OSG could not check points just now: " + err.Error())
				return
			}
			a.rotation.Points = spotifyPoints(r.Playlists)
			if !a.rotation.targetReached() {
				a.showRotationPoints()
				return
			}
			if !a.rotation.advance() {
				a.stopRotation()
				if a.rotation.Mode == rotationModeZero {
					a.rotationStatus.SetText("Done - every selected playlist has points now. Rotation stopped.")
				} else {
					a.rotationStatus.SetText("Done - every selected playlist reached its points target. Rotation stopped.")
				}
				return
			}
			a.openRotationPlaylist()
		})
	}()
}

// The lists OSG just returned for this key also serve the Stream tracker.
func (a *App) adoptTrackerPlaylists(key string, all []trackerPlaylist) {
	if a.trackerOn || a.trackerLoadedKey == key || key != strings.TrimSpace(a.key.Text()) {
		return
	}
	if a.trackerLoadCancel != nil {
		a.trackerLoadCancel()
		a.trackerLoadCancel = nil
	}
	a.trackerLoadGeneration++
	a.fillTrackerPlaylists(all)
	a.trackerLoadedKey = key
	a.trackerStart.SetEnabled(len(all) > 0)
}

// Rotation and tracking run together: points can only be earned while the tracker is on.
func (a *App) trackWithRotation() {
	key := strings.TrimSpace(a.key.Text())
	if a.trackerOn || key == "" || key != a.trackerLoadedKey {
		return
	}
	a.startTracker()
}

// Fills the rotator from the member's Spotify room playlists on OSG: no copying links.
func (a *App) loadRotationPlaylists() {
	if a.rotation.On {
		return
	}
	key := strings.TrimSpace(a.key.Text())
	if key == "" {
		a.rotationStatus.SetText("Paste your OSG key above first, then click Load my OSG playlists.")
		return
	}
	a.rotationStatus.SetText("Loading your Spotify room playlists from OSG...")
	a.rotationLoad.SetEnabled(false)
	generation := a.rotationGeneration
	go func() {
		r, err := trackerAPI(map[string]any{"action": "playlists", "key": key})
		a.window.Synchronize(func() {
			if generation != a.rotationGeneration || a.rotation.On {
				return
			}
			a.rotationLoad.SetEnabled(true)
			if err != nil {
				a.rotationStatus.SetText("Could not load your OSG playlists: " + err.Error())
				return
			}
			a.adoptTrackerPlaylists(key, r.Playlists)
			text, added := mergeRotationText(a.rotationText.Text(), r.Playlists)
			if len(playlistsFor(r.Playlists, "spotify")) == 0 {
				a.rotationStatus.SetText("OSG has no Spotify room playlists for this key. Join a Spotify room, or paste links by hand.")
				return
			}
			_ = a.rotationText.SetText(text)
			a.refreshRotationChecklist()
			if a.rotationChecklist != nil && a.rotationLoadedText == a.rotationText.Text() {
				a.rotationStatus.SetText(fmt.Sprintf("Added %d playlist(s) from OSG. %d in the checklist - tick the ones to play, then Start rotation.", added, len(a.rotationChecklist.rows)))
			}
		})
	}()
}
