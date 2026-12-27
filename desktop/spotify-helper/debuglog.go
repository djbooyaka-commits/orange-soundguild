package main

import (
	"strings"
	"time"
)

const debugLogMax = 300

// Recent rotator steps the member can copy into a support chat. Never holds the OSG key.
type debugLog struct{ lines []string }

func oneLine(text string, max int) string {
	text = strings.Join(strings.FieldsFunc(text, func(r rune) bool { return r < 0x20 || r == 0x7f }), " ")
	text = strings.TrimSpace(text)
	if runes := []rune(text); len(runes) > max {
		text = string(runes[:max]) + "..."
	}
	return text
}

func (d *debugLog) add(now time.Time, lines ...string) {
	for _, line := range lines {
		if line = oneLine(line, 300); line != "" {
			d.lines = append(d.lines, now.Format("15:04:05")+" "+line)
		}
	}
	if extra := len(d.lines) - debugLogMax; extra > 0 {
		d.lines = append([]string(nil), d.lines[extra:]...)
	}
}

func (d *debugLog) text(version string) string {
	return "OSG Spotify Helper " + strings.TrimSpace(version) + " rotator log\r\n" + strings.Join(d.lines, "\r\n") + "\r\n"
}
