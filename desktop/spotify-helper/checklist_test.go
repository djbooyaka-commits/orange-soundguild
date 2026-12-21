package main

import (
	"math/rand"
	"path/filepath"
	"reflect"
	"testing"
)

func checklistFixture() []RotationPlaylist {
	return []RotationPlaylist{{Name: "One", ID: "1234567890123456789012"}, {Name: "Two", ID: "abcdefghijklmnopqrstuv"}, {Name: "Three", ID: "ABCDEFGHIJKLMNOPQRSTUV"}}
}

func TestChecklistOnlyCheckedPlaylistsRotate(t *testing.T) {
	rows := rotationChoices(checklistFixture(), "abcdefghijklmnopqrstuv")
	got, err := selectedRotation(rows, false, nil)
	if err != nil || len(got) != 2 || got[0].Name != "One" || got[1].Name != "Three" {
		t.Fatalf("unchecked playlist entered playback: %+v, %v", got, err)
	}
}

func TestChecklistSelectAllClearAll(t *testing.T) {
	rows := rotationChoices(checklistFixture(), "")
	selectAllRotation(rows, false)
	if _, err := selectedRotation(rows, false, nil); err == nil {
		t.Fatal("empty checklist started playback")
	}
	selectAllRotation(rows, true)
	got, err := selectedRotation(rows, false, nil)
	if err != nil || len(got) != 3 {
		t.Fatal("Select All missed playlists")
	}
}

func TestChecklistSavedSelectionFollowsIDs(t *testing.T) {
	rows := rotationChoices(checklistFixture(), "")
	rows[1].Selected = false
	path := filepath.Join(t.TempDir(), "settings.json")
	s := Settings{HoldingPlaylist: "spotify:playlist:1234567890123456789012", RotationExcluded: excludedRotationIDs(rows), RotationShuffle: true, RotationMinutes: 180}
	if err := saveSettings(path, s); err != nil {
		t.Fatal(err)
	}
	if got := loadSettings(path); got != s {
		t.Fatalf("lost saved preferences: %+v", got)
	}
	items := checklistFixture()
	items[0], items[1] = items[1], items[0]
	items = append(items, RotationPlaylist{Name: "New", ID: "new"})
	restored := rotationChoices(items, loadSettings(path).RotationExcluded)
	if restored[0].Selected || !restored[1].Selected || !restored[3].Selected {
		t.Fatal("selection followed row position rather than playlist ID")
	}
}

func TestChecklistShuffleSelectedOnlyWithoutChangingRows(t *testing.T) {
	rows := rotationChoices(checklistFixture(), "abcdefghijklmnopqrstuv")
	before := append([]rotationChoice(nil), rows...)
	changed := false
	for seed := int64(0); seed < 20; seed++ {
		got, err := selectedRotation(rows, true, rand.New(rand.NewSource(seed)))
		if err != nil || len(got) != 2 || got[0].ID == "abcdefghijklmnopqrstuv" || got[1].ID == "abcdefghijklmnopqrstuv" || got[0].ID == got[1].ID {
			t.Fatal("shuffle changed selected membership")
		}
		if got[0].Name == "Three" {
			changed = true
		}
	}
	if !changed || !reflect.DeepEqual(rows, before) {
		t.Fatal("shuffle did not reorder playback independently of checklist")
	}
}

func TestChecklistDeduplicatesPlaylistLinks(t *testing.T) {
	items := checklistFixture()
	items = append(items, items[0])
	rows := rotationChoices(items, "")
	if len(rows) != 3 {
		t.Fatal("same playlist appeared twice")
	}
}
