package main

import (
	"fmt"
	"strings"
	"time"
)

type RotationPlaylist struct {
	Name, ID string
	Duration time.Duration
}

// Links are explicit, not inferred from submission queues: playback never changes submissions.
func parseRotation(text string, runtimeMode bool) ([]RotationPlaylist, error) {
	var result []RotationPlaylist
	for i, line := range strings.Split(strings.ReplaceAll(text, "\r", ""), "\n") {
		if strings.TrimSpace(line) == "" {
			continue
		}
		parts := strings.Split(line, "|")
		if len(parts) < 2 || len(parts) > 3 || strings.TrimSpace(parts[0]) == "" {
			return nil, fmt.Errorf("Line %d: enter Playlist name | Spotify playlist link", i+1)
		}
		match := playlistPattern.FindStringSubmatch(strings.TrimSpace(parts[1]))
		if match == nil {
			return nil, fmt.Errorf("Line %d: invalid Spotify playlist link", i+1)
		}
		p := RotationPlaylist{Name: strings.TrimSpace(parts[0]), ID: match[1]}
		if runtimeMode {
			if len(parts) != 3 {
				return nil, fmt.Errorf("Line %d: add | running time in minutes", i+1)
			}
			var minutes int
			if _, err := fmt.Sscanf(strings.TrimSpace(parts[2]), "%d", &minutes); err != nil || minutes < 1 || minutes > 10080 || fmt.Sprint(minutes) != strings.TrimSpace(parts[2]) {
				return nil, fmt.Errorf("Line %d: running time must be a whole number of minutes (1–10080)", i+1)
			}
			p.Duration = time.Duration(minutes) * time.Minute
		}
		result = append(result, p)
		if len(result) > 100 {
			return nil, fmt.Errorf("Use at most 100 playlists")
		}
	}
	if len(result) == 0 {
		return nil, fmt.Errorf("Enter at least one playlist")
	}
	return result, nil
}

type rotationState struct {
	On          bool
	Index       int
	Deadline    time.Time
	Items       []RotationPlaylist
	Interval    time.Duration
	RuntimeMode bool
}

func (r *rotationState) stop() { r.On = false; r.Deadline = time.Time{} }
func (r *rotationState) started(now time.Time) {
	d := r.Interval
	if r.RuntimeMode {
		d = r.Items[r.Index].Duration
	}
	r.Deadline = now.Add(d)
}
func (r *rotationState) due(now time.Time) bool {
	return r.On && !r.Deadline.IsZero() && !now.Before(r.Deadline)
}
func (r *rotationState) next() { r.Index = (r.Index + 1) % len(r.Items); r.Deadline = time.Time{} }

// Walk number properties require float64, and saved values must fit the control range.
func rotationMinutesValue(minutes int) float64 {
	if minutes < 1 || minutes > 10080 {
		return 180.0
	}
	return float64(minutes)
}
