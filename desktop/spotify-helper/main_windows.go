package main

import (
	"context"
	"fmt"
	"runtime"
	"strings"
	"syscall"
	"time"

	"github.com/lxn/walk"
	. "github.com/lxn/walk/declarative"
	"github.com/lxn/win"
)

type App struct {
	window                                               *walk.MainWindow
	tabs                                                 *walk.TabWidget
	key                                                  *walk.LineEdit
	list                                                 *walk.ListBox
	tracks                                               *walk.TextEdit
	manual                                               *walk.TextEdit
	playlist                                             *walk.LineEdit
	holdingPlaylist                                      *walk.LineEdit
	holdingButton                                        *walk.PushButton
	confirmationPanel                                    *walk.Composite
	confirmationText                                     *walk.Label
	confirmationYes, confirmationNo                      *walk.PushButton
	pending                                              pasteConfirmation
	status, queueStatus                                  *walk.Label
	loadButton, addButton, manualButton                  *walk.PushButton
	data                                                 []Playlist
	busy                                                 bool
	rotation                                             rotationState
	rotationText                                         *walk.TextEdit
	rotationList                                         *walk.TableView
	rotationChecklist                                    *rotationChecklistModel
	rotationRefresh, rotationSelectAll, rotationClearAll *walk.PushButton
	rotationLoad                                         *walk.PushButton
	rotationShuffle                                      *walk.CheckBox
	rotationLoadedText                                   string
	rotationExcluded                                     string
	rotationMinutes                                      *walk.NumberEdit
	rotationToggle                                       *walk.PushButton
	rotationStop                                         *walk.PushButton
	rotationConfirm                                      *walk.PushButton
	rotationStatus                                       *walk.Label
	rotationCancel                                       context.CancelFunc
	rotationGeneration                                   int
	rotationMode                                         *walk.ComboBox
	rotationTarget                                       *walk.NumberEdit
	rotationModeHelp                                     *walk.Label
	rotationPointsBusy                                   bool
	rotationPointsGeneration                             int
	rotationLog                                          debugLog
	trackerCombos                                        [3]*walk.ComboBox
	trackerStatus                                        [3]*walk.Label
	trackerChoices                                       [3][]trackerPlaylist
	trackerSlots                                         [3]*trackerSlot
	trackerStart, trackerStop                            *walk.PushButton
	trackerInfo                                          *walk.Label
	trackerOn, trackerFilling                            bool
	trackerKey                                           string
	trackerCancel                                        context.CancelFunc
	trackerGeneration                                    int
	trackerLoadGeneration                                int
	trackerLoadedKey                                     string
	trackerLoadCancel                                    context.CancelFunc
}

func (a *App) message(text string) { a.window.Synchronize(func() { a.status.SetText(text) }) }
func (a *App) setBusy(value bool) {
	a.busy = value
	a.loadButton.SetEnabled(!value)
	a.addButton.SetEnabled(!value)
	a.manualButton.SetEnabled(!value)
	a.holdingButton.SetEnabled(!value)
	a.key.SetEnabled(!value)
	a.list.SetEnabled(!value)
}
func (a *App) load() {
	key := strings.TrimSpace(a.key.Text())
	if key == "" {
		walk.MsgBox(a.window, "Desktop key", "Copy your desktop key from the OSG Curator page first.", walk.MsgBoxIconInformation)
		return
	}
	a.setBusy(true)
	a.queueStatus.SetText("Loading your curator queue...")
	go func() {
		r, err := desktopAPI(key, "queue", nil)
		a.window.Synchronize(func() {
			defer a.setBusy(false)
			if err != nil {
				a.queueStatus.SetText(err.Error())
				return
			}
			a.data = r.Playlists
			prioritizeWaitingPlaylists(a.data)
			names := make([]string, len(a.data))
			total := 0
			for i, p := range a.data {
				names[i] = playlistLabel(p)
				total += len(p.Tracks)
			}
			a.list.SetModel(names)
			a.tracks.SetText("")
			if len(names) > 0 {
				a.list.SetCurrentIndex(0)
				a.showTracks()
			}
			a.queueStatus.SetText(fmt.Sprintf("%d track(s) waiting to be added.", total))
		})
	}()
}
func (a *App) showTracks() {
	i := a.list.CurrentIndex()
	if i < 0 || i >= len(a.data) {
		return
	}
	var names []string
	for _, t := range a.data[i].Tracks {
		names = append(names, t.Name)
	}
	a.tracks.SetText(strings.Join(names, "\r\n"))
}
func (a *App) addQueue() {
	a.addSelectedQueue(false)
}
func (a *App) addHoldingQueue() {
	a.addSelectedQueue(true)
}
func (a *App) addSelectedQueue(holding bool) {
	i := a.list.CurrentIndex()
	if i < 0 || i >= len(a.data) || len(a.data[i].Tracks) == 0 {
		walk.MsgBox(a.window, "Nothing to add", "Select a playlist with waiting tracks.", walk.MsgBoxIconInformation)
		return
	}
	p := a.data[i]
	if directPasteBlocked(p, holding) {
		walk.MsgBox(a.window, "Helper only playlist", "'"+p.Name+"' is marked Helper only on OSG, so it can't be added to directly.\n\nUse \"Paste selected queue to holding playlist\" instead.", walk.MsgBoxIconWarning)
		return
	}
	link, name := "", p.Name
	if holding {
		link = strings.TrimSpace(a.holdingPlaylist.Text())
		if link == "" {
			walk.MsgBox(a.window, "Holding playlist", "Enter the link to a Spotify playlist you can edit.", walk.MsgBoxIconInformation)
			return
		}
		name = "your holding playlist (for " + p.Name + ")"
	}
	pid, uris, ids, err := queuePaste(p, link)
	if err != nil {
		walk.MsgBox(a.window, "Playlist link", err.Error(), walk.MsgBoxIconInformation)
		return
	}
	if !holding {
		name = "'" + name + "'"
	} else if path, err := settingsPath(); err == nil {
		s := loadSettings(path)
		s.HoldingPlaylist = link
		_ = saveSettings(path, s)
	}
	a.paste(pid, name, uris, ids)
}
func (a *App) addManual() {
	uris := manualTracks(a.manual.Text())
	match := playlistPattern.FindStringSubmatch(strings.TrimSpace(a.playlist.Text()))
	if len(uris) == 0 || match == nil {
		walk.MsgBox(a.window, "Missing links", "Enter Spotify track links and a Spotify playlist link.", walk.MsgBoxIconInformation)
		return
	}
	a.paste(match[1], "your playlist", uris, nil)
}

func (a *App) paste(pid, name string, uris, ids []string) {
	if a.rotation.On {
		a.stopRotation()
		a.rotationStatus.SetText("OFF — stopped rotation so it cannot interrupt your paste.")
	}
	if a.busy {
		return
	}
	if !spotifyIDPattern.MatchString(pid) || len(uris) == 0 {
		a.status.SetText("Invalid Spotify playlist or empty track list.")
		return
	}
	for _, uri := range uris {
		if !uriPattern.MatchString(uri) {
			a.status.SetText("Invalid Spotify track link in queue.")
			return
		}
	}
	if err := walk.Clipboard().SetText(strings.Join(uris, "\r\n")); err != nil {
		a.status.SetText("Could not copy track links.")
		return
	}
	if !win.ShellExecute(a.window.Handle(), syscall.StringToUTF16Ptr("open"), syscall.StringToUTF16Ptr("spotify:playlist:"+pid), nil, nil, win.SW_SHOWNORMAL) {
		a.status.SetText("Install and open the Spotify desktop app first.")
		return
	}
	key := strings.TrimSpace(a.key.Text())
	a.setBusy(true)
	a.status.SetText(fmt.Sprintf("Opening %s in Spotify. The helper will bring Spotify forward and paste automatically.", name))
	go func() {
		if err := focusSpotifyAndPaste(); err != nil {
			a.window.Synchronize(func() { a.setBusy(false); a.status.SetText(err.Error()) })
			return
		}
		time.Sleep(3 * time.Second)
		a.window.Synchronize(func() {
			if ids == nil {
				a.setBusy(false)
				a.status.SetText(fmt.Sprintf("Pasted %d track link(s). Check Spotify to confirm.", len(uris)))
				return
			}
			a.pending = pasteConfirmation{Key: key, IDs: append([]string(nil), ids...)}
			a.confirmationText.SetText(fmt.Sprintf("Did all %d tracks appear in %s?\r\nYes removes them from your OSG list. No keeps them waiting.", len(uris), name))
			a.confirmationYes.SetEnabled(true)
			a.confirmationNo.SetEnabled(true)
			a.confirmationPanel.SetVisible(true)
			a.status.SetText("Check Spotify, then answer Yes or No here in the Helper.")
		})
	}()
}

// The pending confirmation keeps its original key and IDs while queue controls are disabled.
func (a *App) confirmPaste(yes bool) {
	if len(a.pending.IDs) == 0 {
		return
	}
	a.confirmationYes.SetEnabled(false)
	a.confirmationNo.SetEnabled(false)
	if !yes {
		a.pending.answer(false)
		a.confirmationPanel.SetVisible(false)
		a.setBusy(false)
		a.status.SetText("Not added — kept on your list. You can try again when ready.")
		return
	}
	key, ids := a.pending.Key, append([]string(nil), a.pending.IDs...)
	a.status.SetText("Saving your confirmation on OSG...")
	go func() {
		r, err := desktopAPI(key, "mark_added", ids)
		a.window.Synchronize(func() {
			if err != nil {
				a.status.SetText("Tracks pasted, but OSG was not updated: " + err.Error() + ". Choose Yes to retry or No to keep them waiting.")
				a.confirmationYes.SetEnabled(true)
				a.confirmationNo.SetEnabled(true)
				return
			}
			a.pending.answer(true)
			a.confirmationPanel.SetVisible(false)
			a.setBusy(false)
			a.status.SetText(fmt.Sprintf("Marked %d track(s) added on OSG.", r.Updated))
			a.load()
		})
	}()
}

func main() {
	runtime.LockOSThread()
	if handleUpdateArguments() {
		return
	}
	a := &App{}
	err := (MainWindow{
		AssignTo: &a.window, Title: "OSG Spotify Helper " + strings.TrimSpace(embeddedVersion), MinSize: Size{Width: 700, Height: 700}, Size: Size{Width: 800, Height: 780}, Layout: VBox{},
		Children: []Widget{
			Composite{Layout: HBox{}, Children: []Widget{
				Label{Text: "OSG key:"}, LineEdit{AssignTo: &a.key, PasswordMode: true, OnTextChanged: a.trackerKeyChanged},
				PushButton{AssignTo: &a.loadButton, Text: "Load queue", OnClicked: a.load},
			}},
			TabWidget{AssignTo: &a.tabs, Pages: []TabPage{
				{Title: "Curator queue", Layout: VBox{}, Children: []Widget{
					ListBox{AssignTo: &a.list, MinSize: Size{Height: 120}, OnCurrentIndexChanged: a.showTracks},
					TextEdit{AssignTo: &a.tracks, ReadOnly: true, VScroll: true},
					PushButton{AssignTo: &a.addButton, Text: "Add selected playlist's queue to Spotify", OnClicked: a.addQueue},
					Label{Text: "Holding / custom playlist link (a playlist you can edit) - remembered after a paste:"},
					LineEdit{AssignTo: &a.holdingPlaylist},
					PushButton{AssignTo: &a.holdingButton, Text: "Paste selected queue to holding playlist", OnClicked: a.addHoldingQueue},
					Label{Text: "After pasting, answer Yes to remove the tracks from your list, or No to keep them."},
					Label{AssignTo: &a.queueStatus, Text: "Curators: copy your desktop key from orangesoundguild.com/curator to load your queue.", MinSize: Size{Height: 46}},
				}},
				a.rotationTab(),
				a.trackerTab(),
				{Title: "Manual links", Layout: VBox{}, Children: []Widget{
					Label{Text: "Spotify track links:"}, TextEdit{AssignTo: &a.manual, VScroll: true},
					Label{Text: "Destination Spotify playlist link:"}, LineEdit{AssignTo: &a.playlist},
					PushButton{AssignTo: &a.manualButton, Text: "Add links to playlist", OnClicked: a.addManual},
				}},
			}},
			Composite{AssignTo: &a.confirmationPanel, Visible: false, Layout: VBox{}, Children: []Widget{
				Label{AssignTo: &a.confirmationText, MinSize: Size{Height: 48}},
				Composite{Layout: HBox{}, Children: []Widget{
					PushButton{AssignTo: &a.confirmationYes, Text: "Yes — tracks appeared", OnClicked: func() { a.confirmPaste(true) }},
					PushButton{AssignTo: &a.confirmationNo, Text: "No — keep waiting", OnClicked: func() { a.confirmPaste(false) }},
				}},
			}},
			Label{AssignTo: &a.status, Text: "Listeners: copy your Helper key from the room page, paste it above, pick your playlist, then click Start tracking.", MinSize: Size{Height: 46}},
		},
	}).Create()
	if err != nil {
		walk.MsgBox(nil, "OSG Spotify Helper", err.Error(), walk.MsgBoxIconError)
		return
	}
	_ = a.tabs.SetCurrentIndex(2)
	if path, err := settingsPath(); err == nil {
		s := loadSettings(path)
		a.holdingPlaylist.SetText(s.HoldingPlaylist)
		a.rotationText.SetText(s.RotationText)
		a.rotationMinutes.SetValue(rotationMinutesValue(s.RotationMinutes))
		a.rotationExcluded = s.RotationExcluded
		a.rotationShuffle.SetChecked(s.RotationShuffle)
		a.rotationMode.SetCurrentIndex(s.RotationMode)
		a.rotationTarget.SetValue(rotationTargetValue(s.RotationTarget))
		a.rotationModeChanged()
		if strings.TrimSpace(s.RotationText) != "" {
			a.refreshRotationChecklist()
		}
	}
	// Update only on opening, before a paste or confirmation can be interrupted.
	go a.window.Synchronize(func() { a.checkForUpdate() })
	a.runRotationTicker()
	a.window.Run()
	if a.trackerLoadCancel != nil {
		a.trackerLoadCancel()
	}
	a.trackerLoadGeneration++
	a.stopRotation()
	a.stopTracker()
}
