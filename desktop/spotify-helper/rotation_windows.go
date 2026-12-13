package main

import (
	"context"
	"fmt"
	"os/exec"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/lxn/walk"
	. "github.com/lxn/walk/declarative"
	"github.com/lxn/win"
)

func (a *App) rotationTab() TabPage {
	return TabPage{Title: "Playlist rotator", Layout: VBox{}, Children: []Widget{
		Label{Text: "1. Paste your Spotify playlist links below, one per line. Names are optional."},
		TextEdit{AssignTo: &a.rotationText, VScroll: true},
		Composite{Layout: HBox{}, Children: []Widget{Label{Text: "Switch every (minutes):"}, NumberEdit{AssignTo: &a.rotationMinutes, Value: rotationMinutesValue(180), MinValue: 1, MaxValue: 10080, Decimals: 0}}},
		Label{Text: "Timer mode does not detect playlist completion. Keep Spotify repeat and autoplay off. Pauses do not pause this timer."},
		Composite{Layout: HBox{}, Children: []Widget{
			PushButton{AssignTo: &a.rotationToggle, Text: "Start rotation", OnClicked: a.startRotation},
			PushButton{AssignTo: &a.rotationStop, Text: "Stop rotation", Enabled: false, OnClicked: func() {
				a.stopRotation()
				a.rotationStatus.SetText("Stopped. No more playlist switches. Spotify keeps playing.")
			}},
		}},
		PushButton{AssignTo: &a.rotationConfirm, Text: "Music is playing — start countdown", Visible: false, Enabled: false, OnClicked: a.confirmRotation},
		Label{AssignTo: &a.rotationStatus, Text: "Stopped. Paste links, then click Start rotation. 180 minutes = 3 hours. Keep this Helper open."},
	}}
}
func (a *App) stopRotation() {
	a.rotationGeneration++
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
	items, err := parseRotation(a.rotationText.Text(), false)
	if err != nil {
		a.rotationStatus.SetText(err.Error())
		return
	}
	path, err := settingsPath()
	if err == nil {
		s := loadSettings(path)
		s.HoldingPlaylist = a.holdingPlaylist.Text()
		s.RotationText = a.rotationText.Text()
		s.RotationMinutes = int(a.rotationMinutes.Value())
		err = saveSettings(path, s)
	}
	if err != nil {
		a.rotationStatus.SetText("Could not save rotator settings: " + err.Error())
		return
	}
	a.rotation = rotationState{On: true, Items: items, Interval: time.Duration(a.rotationMinutes.Value()) * time.Minute}
	a.rotationToggle.SetEnabled(false)
	a.rotationStop.SetEnabled(true)
	a.rotationText.SetEnabled(false)
	a.rotationMinutes.SetEnabled(false)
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
	if !a.rotation.On || a.rotation.Deadline.IsZero() {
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
	if p.Name == "" {
		a.rotationConfirm.SetVisible(true)
		a.rotationConfirm.SetEnabled(true)
		a.rotationStatus.SetText("Waiting for music: click Play in the opened Spotify playlist, then click 'Music is playing — start countdown'.")
		return
	}
	a.rotationGeneration++
	generation := a.rotationGeneration
	ctx, cancel := context.WithTimeout(context.Background(), 25*time.Second)
	a.rotationCancel = cancel
	go func() {
		defer cancel()
		err := playSpotifyPlaylist(ctx, p.Name)
		a.window.Synchronize(func() {
			if generation != a.rotationGeneration || !a.rotation.On {
				return
			}
			a.rotationCancel = nil
			if err != nil {
				a.rotationConfirm.SetVisible(true)
				a.rotationConfirm.SetEnabled(true)
				a.rotationStatus.SetText("Waiting — click Play on '" + p.Name + "' in Spotify, then confirm here. Automatic Play was unavailable; no timer is running.")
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
		for {
			select {
			case <-ctx.Done():
				return
			case now := <-ticker.C:
				a.window.Synchronize(func() {
					if a.rotation.due(now) {
						a.rotation.next()
						a.openRotationPlaylist()
					} else {
						a.showRotationCountdown()
					}
				})
			}
		}
	}()
}

// Invoke only a uniquely named playlist Play control in a verified Spotify process.
// Never send Space/MediaPlayPause: those can resume the old playlist or pause music.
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
$root=[System.Windows.Automation.AutomationElement]::FromHandle([IntPtr]` + strconv.FormatUint(uint64(hwnd), 10) + `)
$name='` + strings.ReplaceAll(name, "'", "''") + `'
$until=[DateTime]::UtcNow.AddSeconds(18)
do {
 $headings=$root.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty,$name))
 $buttons=$root.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.AndCondition]::new([System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty,[System.Windows.Automation.ControlType]::Button),[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty,('Play '+$name))))
 if ($headings.Count -gt 0 -and $buttons.Count -eq 1 -and $buttons[0].Current.IsEnabled -and -not $buttons[0].Current.IsOffscreen) {
  $pattern=$buttons[0].GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)
  $pattern.Invoke();exit 0
 }
 Start-Sleep -Milliseconds 300
} while ([DateTime]::UtcNow -lt $until)
exit 3
`
	cmd := exec.CommandContext(ctx, "powershell.exe", "-NoProfile", "-NonInteractive", "-Command", script)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	return cmd.Run()
}
