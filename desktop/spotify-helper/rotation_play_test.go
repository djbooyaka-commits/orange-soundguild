package main

import (
	"strings"
	"testing"
)

func TestPlaylistPlayNeverSearchesPersistentTransport(t *testing.T) {
	s := spotifyPlayScript(42, 123, "DJ's playlist")
	if !strings.Contains(s, "$name='DJ''s playlist'") {
		t.Fatal("playlist name not safely quoted")
	}
	for _, label := range []string{"Play '+$name", "Pause '+$name", "Named 'Play'"} {
		if !strings.Contains(s, label) {
			t.Fatal("missing playlist control", label)
		}
	}
	if strings.Contains(s, "$root.FindAll($scope,(Named 'Play'))") || !strings.Contains(s, "$area.FindAll($scope,(Named 'Play'))") {
		t.Fatal("transport search escaped the main playlist landmark")
	}
	if !strings.Contains(s, "$area.FindFirst($scope,[System.Windows.Automation.PropertyCondition]::new($A::NameProperty,$name,$ic))") {
		t.Fatal("playlist readiness must be checked within main area")
	}
	focus := strings.Index(s, "SetForegroundWindow($hwnd)")
	guard := strings.Index(s, "GetForegroundWindow() -ne $hwnd")
	click := strings.Index(s, "SetCursorPos([int]")
	if focus < 0 || guard < focus || click < guard {
		t.Fatal("click must refocus and verify Spotify first")
	}
}

func TestPlaylistLookupIsBoundedAndDoesNotEnumerateWholeWindow(t *testing.T) {
	s := spotifyPlayScript(42, 123, "New playlist")
	for _, forbidden := range []string{"TrueCondition", "AriaRoleProperty", "Start-Sleep -Milliseconds", "while ([DateTime]"} {
		if strings.Contains(s, forbidden) {
			t.Fatal("unbounded or unsupported scan:", forbidden)
		}
	}
	for _, required := range []string{"$attempt -lt 6", "Start-Sleep -Seconds 2", "$root.FindFirst($scope,$main)", "Named ('Play '+$name)"} {
		if !strings.Contains(s, required) {
			t.Fatal("missing bounded targeted lookup:", required)
		}
	}
	if strings.Contains(s, "$root.FindAll($scope,(Named 'Play'))") {
		t.Fatal("generic transport must never be selected outside main")
	}
}
