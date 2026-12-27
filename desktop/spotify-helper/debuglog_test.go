package main

import (
	"strings"
	"testing"
	"time"
)

func TestPlayOutputKeepsOnlyStepsAndShortReason(t *testing.T) {
	out := "#< CLIXML\r\n<Objs Version=\"1.1\"><Obj>Preparing modules for first use.</Obj></Objs>\r\nOSGLOG: check 1: playlist page not showing yet\r\nOSGERR: " + strings.Repeat("x", 400) + "\r\n"
	steps, reason := parsePlayOutput(out)
	if len(steps) != 1 || steps[0] != "check 1: playlist page not showing yet" {
		t.Fatalf("steps = %q", steps)
	}
	if strings.Contains(reason, "CLIXML") || len(reason) > 150 || !strings.HasPrefix(reason, "xxx") {
		t.Fatalf("reason must be short and free of start-up text: %q", reason)
	}
	if _, reason := parsePlayOutput("#< CLIXML\n<Objs/>"); reason != "" {
		t.Fatalf("start-up text became a reason: %q", reason)
	}
}

func TestPlayScriptReportsStepsAndSilencesStartupText(t *testing.T) {
	s := spotifyPlayScript(42, 123, "New playlist")
	for _, required := range []string{"$ProgressPreference='SilentlyContinue'", "'OSGERR: '", "'OSGLOG: '", "$seen -ge 25"} {
		if !strings.Contains(s, required) {
			t.Fatal("missing:", required)
		}
	}
}

func TestDebugLogIsBoundedAndSingleLine(t *testing.T) {
	var d debugLog
	now := time.Date(2026, 12, 27, 9, 5, 7, 0, time.UTC)
	d.add(now, "first\r\nline", "")
	for i := 0; i < debugLogMax+20; i++ {
		d.add(now, "step")
	}
	if len(d.lines) != debugLogMax {
		t.Fatalf("kept %d lines", len(d.lines))
	}
	d = debugLog{}
	d.add(now, "first\r\nline")
	if got := d.text("1.4.7\n"); got != "OSG Spotify Helper 1.4.7 rotator log\r\n09:05:07 first line\r\n" {
		t.Fatalf("log = %q", got)
	}
}
