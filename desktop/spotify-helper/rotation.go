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

// Rotation modes: a fixed timer, a points target per playlist, or playing only the
// playlists that still have no points.
const (
	rotationModeTime = iota
	rotationModePoints
	rotationModeZero
)

var rotationModeNames = []string{"Time", "Points", "Only playlists with 0 points"}

// Walk number properties require float64, and saved values must fit the control range.
func rotationTargetValue(points int) float64 {
	if points < 1 || points > 100000 {
		return 50.0
	}
	return float64(points)
}

// A playlist moves on once its own points balance reaches the target; a 0-pt playlist
// moves on as soon as it earns anything.
func rotationTargetReached(mode, target, points int) bool {
	switch mode {
	case rotationModeZero:
		return points > 0
	case rotationModePoints:
		return points >= target
	}
	return false
}

// Selected playlists OSG cannot report a points balance for.
func rotationUnknownPlaylists(items []RotationPlaylist, points map[string]int) []string {
	var out []string
	for i, p := range items {
		if _, ok := points[p.ID]; !ok {
			out = append(out, rotationPlaylistLabel(p, i))
		}
	}
	return out
}

// The playlists still worth playing: none that already reached its target.
func rotationEligible(items []RotationPlaylist, mode, target int, points map[string]int) []RotationPlaylist {
	if mode == rotationModeTime {
		return items
	}
	var out []RotationPlaylist
	for _, p := range items {
		if !rotationTargetReached(mode, target, points[p.ID]) {
			out = append(out, p)
		}
	}
	return out
}

// The next playlist still worth playing after from, or -1 when every one is done.
func rotationNextIndex(items []RotationPlaylist, mode, target int, points map[string]int, from int) int {
	if len(items) == 0 {
		return -1
	}
	for i := 1; i <= len(items); i++ {
		at := (from + i) % len(items)
		if !rotationTargetReached(mode, target, points[items[at].ID]) {
			return at
		}
	}
	return -1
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
	Mode        int
	Target      int
	Points      map[string]int
	// Playing is true only once Spotify is confirmed playing the current playlist.
	Playing bool
}

func (r *rotationState) stop() {
	r.On = false
	r.Playing = false
	r.Deadline = time.Time{}
	r.RetryAt = time.Time{}
	r.Attempts = 0
}
func (r *rotationState) started(now time.Time) {
	r.Playing = true
	r.RetryAt = time.Time{}
	r.Attempts = 0
	if r.pointsMode() {
		// Points mode has no timer: OSG's own balance decides when to move on.
		r.Deadline = time.Time{}
		return
	}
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
	r.Playing = false
	r.Deadline = time.Time{}
	r.RetryAt = time.Time{}
	r.Attempts = 0
}

// Keep opening/retry errors visible until playback has actually been confirmed.
func (r *rotationState) showRunning() bool { return r.On && r.Playing }

func (r *rotationState) pointsMode() bool { return r.Mode != rotationModeTime }

// The playlist now playing has earned enough to move on.
func (r *rotationState) targetReached() bool {
	if !r.pointsMode() || r.Index >= len(r.Items) {
		return false
	}
	points, ok := r.Points[r.Items[r.Index].ID]
	return ok && rotationTargetReached(r.Mode, r.Target, points)
}

// Move to the next playlist still worth playing; false when every one has reached its target.
func (r *rotationState) advance() bool {
	at := rotationNextIndex(r.Items, r.Mode, r.Target, r.Points, r.Index)
	if at < 0 {
		return false
	}
	r.Index = at
	r.Playing = false
	r.Deadline = time.Time{}
	r.RetryAt = time.Time{}
	r.Attempts = 0
	return true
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

// Adds the member's Spotify room playlists from OSG to the pasted links, skipping any
// already listed, so nobody has to copy names and links from the site by hand.
func mergeRotationText(text string, all []trackerPlaylist) (string, int) {
	have := map[string]bool{}
	for _, m := range playlistPattern.FindAllStringSubmatch(text, -1) {
		have[m[1]] = true
	}
	lines := []string{}
	if t := strings.TrimSpace(strings.ReplaceAll(text, "\r", "")); t != "" {
		lines = append(lines, strings.ReplaceAll(t, "\n", "\r\n"))
	}
	added := 0
	for _, p := range all {
		if p.Platform != "spotify" || have[p.ID] || playlistPattern.FindStringSubmatch("spotify:playlist:"+p.ID) == nil {
			continue
		}
		have[p.ID] = true
		name := strings.TrimSpace(strings.NewReplacer("|", "-", "\r", " ", "\n", " ", "open.spotify.com/", "", "spotify:playlist:", "").Replace(p.Name))
		lines = append(lines, strings.TrimSpace(name+" https://open.spotify.com/playlist/"+p.ID))
		added++
	}
	return strings.Join(lines, "\r\n"), added
}
