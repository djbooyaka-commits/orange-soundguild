package main

import (
	"fmt"

	"github.com/lxn/walk"
)

type rotationChecklistModel struct {
	walk.TableModelBase
	rows    []rotationChoice
	changed func()
}

func (m *rotationChecklistModel) RowCount() int { return len(m.rows) }
func (m *rotationChecklistModel) Value(row, col int) interface{} {
	p := m.rows[row].Playlist
	if col == 0 {
		return rotationPlaylistLabel(p, row)
	}
	return "https://open.spotify.com/playlist/" + p.ID
}
func (m *rotationChecklistModel) Checked(row int) bool { return m.rows[row].Selected }
func (m *rotationChecklistModel) SetChecked(row int, checked bool) error {
	m.rows[row].Selected = checked
	m.PublishRowChanged(row)
	m.changed()
	return nil
}

func (a *App) enableRotationChecklist(enabled bool) {
	a.rotationList.SetEnabled(enabled)
	a.rotationRefresh.SetEnabled(enabled)
	a.rotationLoad.SetEnabled(enabled)
	a.rotationSelectAll.SetEnabled(enabled)
	a.rotationClearAll.SetEnabled(enabled)
	a.rotationShuffle.SetEnabled(enabled)
}

func (a *App) saveRotationPreferences() {
	// Widget creation can fire CheckedChanged before the other controls exist.
	if a.rotationStatus == nil || a.rotationText == nil || a.rotationMinutes == nil || a.rotationTarget == nil {
		return
	}
	path, err := settingsPath()
	if err == nil {
		s := loadSettings(path)
		s.RotationText = a.rotationText.Text()
		s.RotationMinutes = int(a.rotationMinutes.Value())
		s.RotationShuffle = a.rotationShuffle.Checked()
		s.RotationMode = a.rotationModeIndex()
		s.RotationTarget = int(a.rotationTarget.Value())
		if a.rotationChecklist != nil {
			a.rotationExcluded = excludedRotationIDs(a.rotationChecklist.rows)
		}
		s.RotationExcluded = a.rotationExcluded
		err = saveSettings(path, s)
	}
	if err != nil {
		a.rotationStatus.SetText("Could not save checklist: " + err.Error())
	}
}

func (a *App) refreshRotationChecklist() {
	if a.rotation.On {
		return
	}
	items, err := parseRotation(a.rotationText.Text(), false)
	if err != nil {
		a.rotationStatus.SetText(err.Error())
		return
	}
	if a.rotationChecklist != nil {
		a.rotationExcluded = excludedRotationIDs(a.rotationChecklist.rows)
	}
	m := &rotationChecklistModel{rows: rotationChoices(items, a.rotationExcluded), changed: a.rotationSelectionChanged}
	if err := a.rotationList.SetModel(m); err != nil {
		a.rotationStatus.SetText("Could not display checklist: " + err.Error())
		return
	}
	a.rotationChecklist = m
	a.rotationLoadedText = a.rotationText.Text()
	a.rotationSelectionChanged()
}

func (a *App) setAllRotation(selected bool) {
	if a.rotation.On {
		return
	}
	if a.rotationChecklist == nil || a.rotationLoadedText != a.rotationText.Text() {
		a.refreshRotationChecklist()
	}
	if a.rotationChecklist == nil || a.rotationLoadedText != a.rotationText.Text() {
		return
	}
	selectAllRotation(a.rotationChecklist.rows, selected)
	a.rotationChecklist.PublishRowsReset()
	a.rotationSelectionChanged()
}

func (a *App) rotationSelectionChanged() {
	n := 0
	for _, row := range a.rotationChecklist.rows {
		if row.Selected {
			n++
		}
	}
	a.rotationStatus.SetText(fmt.Sprintf("Stopped. %d of %d playlists selected. Click Start rotation when ready.", n, len(a.rotationChecklist.rows)))
	a.saveRotationPreferences()
}
