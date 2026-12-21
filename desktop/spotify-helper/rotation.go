package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"math/rand"
	"net/http"
	"strings"
	"time"
)

type RotationPlaylist struct {
	Name, ID string
	Duration time.Duration
}

type rotationChoice struct {
	Playlist RotationPlaylist
	Selected bool
}

// Selection follows playlist IDs, not row numbers, when links are edited or reordered.
func rotationChoices(items []RotationPlaylist, excluded string) []rotationChoice {
	off := map[string]bool{}
	for _, id := range strings.Fields(excluded) {
		off[id] = true
	}
	seen := map[string]bool{}
	var rows []rotationChoice
	for _, p := range items {
		if !seen[p.ID] {
			rows = append(rows, rotationChoice{p, !off[p.ID]})
			seen[p.ID] = true
		}
	}
	return rows
}

func excludedRotationIDs(rows []rotationChoice) string {
	var ids []string
	for _, row := range rows {
		if !row.Selected {
			ids = append(ids, row.Playlist.ID)
		}
	}
	return strings.Join(ids, "\n")
}

func selectAllRotation(rows []rotationChoice, selected bool) {
	for i := range rows {
		rows[i].Selected = selected
	}
}

// Shuffle only the selected playback snapshot, never the checklist or submission queue.
func selectedRotation(rows []rotationChoice, shuffle bool, rng *rand.Rand) ([]RotationPlaylist, error) {
	var items []RotationPlaylist
	for _, row := range rows {
		if row.Selected {
			items = append(items, row.Playlist)
		}
	}
	if len(items) == 0 {
		return nil, fmt.Errorf("Tick at least one playlist before starting rotation")
	}
	if shuffle {
		rng.Shuffle(len(items), func(i, j int) { items[i], items[j] = items[j], items[i] })
	}
	return items, nil
}

// Links are explicit, not inferred from submission queues: playback never changes submissions.
func parseRotation(text string, runtimeMode bool) ([]RotationPlaylist, error) {
	var result []RotationPlaylist
	for i, line := range strings.Split(strings.ReplaceAll(text, "\r", ""), "\n") {
		if strings.TrimSpace(line) == "" {
			continue
		}
		parts := strings.Split(line, "|")
		if len(parts) > 3 {
			return nil, fmt.Errorf("Line %d: paste one Spotify playlist link per line", i+1)
		}
		link := strings.TrimSpace(parts[0])
		name := ""
		if len(parts) >= 2 {
			name = link
			link = strings.TrimSpace(parts[1])
		} else {
			// Accept a name followed by a link as well as a bare link.
			for _, prefix := range []string{"https://open.spotify.com/", "http://open.spotify.com/", "open.spotify.com/", "spotify:playlist:"} {
				if at := strings.Index(link, prefix); at >= 0 {
					name = strings.TrimSpace(link[:at])
					link = link[at:]
					break
				}
			}
		}
		match := playlistPattern.FindStringSubmatch(link)
		if match == nil {
			return nil, fmt.Errorf("Line %d: copy a playlist link from Spotify and paste it here", i+1)
		}
		p := RotationPlaylist{Name: name, ID: match[1]}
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

func rotationPlaylistLabel(p RotationPlaylist, index int) string {
	if p.Name != "" {
		return p.Name
	}
	return fmt.Sprintf("Playlist %d", index+1)
}

type rotationState struct {
	On          bool
	Index       int
	Deadline    time.Time
	Items       []RotationPlaylist
	Interval    time.Duration
	RuntimeMode bool
	RetryAt     time.Time
	Attempts    int
}

func (r *rotationState) stop() {
	r.On = false
	r.Deadline = time.Time{}
	r.RetryAt = time.Time{}
	r.Attempts = 0
}
func (r *rotationState) started(now time.Time) {
	r.RetryAt = time.Time{}
	r.Attempts = 0
	d := r.Interval
	if r.RuntimeMode {
		d = r.Items[r.Index].Duration
	}
	r.Deadline = now.Add(d)
}
func (r *rotationState) due(now time.Time) bool {
	return r.On && !r.Deadline.IsZero() && !now.Before(r.Deadline)
}
func (r *rotationState) next() {
	r.Index = (r.Index + 1) % len(r.Items)
	r.Deadline = time.Time{}
	r.RetryAt = time.Time{}
	r.Attempts = 0
}

// Unattended switching: a failed automatic Play is tried again without a click,
// every minute at first and every ten minutes after five misses.
func (r *rotationState) failed(now time.Time) {
	r.Attempts++
	wait := time.Minute
	if r.Attempts > 5 {
		wait = 10 * time.Minute
	}
	r.RetryAt = now.Add(wait)
}
func (r *rotationState) retryDue(now time.Time) bool {
	return r.On && r.Deadline.IsZero() && !r.RetryAt.IsZero() && !now.Before(r.RetryAt)
}

// Spotify's public embed description names a playlist without an account, key or the Web API.
func playlistNameFromEmbed(body []byte) string {
	var v struct {
		Title string `json:"title"`
	}
	if json.Unmarshal(body, &v) != nil {
		return ""
	}
	name := strings.TrimSpace(v.Title)
	if len(name) > 200 || strings.ContainsAny(name, "\r\n") {
		return ""
	}
	return name
}

func lookupPlaylistName(ctx context.Context, id string) string {
	if playlistPattern.FindStringSubmatch("spotify:playlist:"+id) == nil {
		return ""
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "https://open.spotify.com/oembed?url=https%3A%2F%2Fopen.spotify.com%2Fplaylist%2F"+id, nil)
	if err != nil {
		return ""
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 OSG-Spotify-Helper")
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return ""
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return ""
	}
	body, err := io.ReadAll(io.LimitReader(res.Body, 1<<16))
	if err != nil {
		return ""
	}
	return playlistNameFromEmbed(body)
}

// Walk number properties require float64, and saved values must fit the control range.
func rotationMinutesValue(minutes int) float64 {
	if minutes < 1 || minutes > 10080 {
		return 180.0
	}
	return float64(minutes)
}
