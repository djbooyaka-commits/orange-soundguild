package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

// Desktop stream tracker: Windows reports the song each desktop player shows, never the
// playlist, so the member picks the room playlist and OSG checks the song is on it.
// OSG also measures the listening time itself; this app only reports what it sees.
type mediaSession struct {
	App      string  `json:"app"`
	Title    string  `json:"title"`
	Artist   string  `json:"artist"`
	Status   int     `json:"status"`
	Position float64 `json:"position"`
	Duration float64 `json:"duration"`
}
type mediaReading struct {
	Sessions []mediaSession `json:"sessions"`
	Error    string         `json:"error"`
}

const mediaPlaying = 4 // Windows playback status "Playing"

var trackerPlatforms = []string{"spotify", "tidal", "apple_music"}
var trackerPlatformNames = map[string]string{"spotify": "Spotify", "tidal": "Tidal", "apple_music": "Apple Music"}

// Only the three desktop players count; browsers belong to the Web Player Tracker.
func sessionPlatform(app string) string {
	a := strings.ToLower(app)
	for _, browser := range []string{"chrome", "msedge", "firefox", "brave", "opera", "vivaldi"} {
		if strings.Contains(a, browser) {
			return ""
		}
	}
	switch {
	case strings.Contains(a, "spotify"):
		return "spotify"
	case strings.Contains(a, "tidal"), strings.Contains(a, "wimpmusic"):
		return "tidal"
	case strings.Contains(a, "applemusic"), strings.Contains(a, "apple music"), strings.Contains(a, "itunes"):
		return "apple_music"
	}
	return ""
}

func playingSession(sessions []mediaSession, platform string) *mediaSession {
	for i := range sessions {
		s := &sessions[i]
		if s.Status == mediaPlaying && strings.TrimSpace(s.Title) != "" && sessionPlatform(s.App) == platform {
			return s
		}
	}
	return nil
}

// Apple Music for Windows reports "Artist — Album" in the artist field.
func cleanArtist(platform, artist string) string {
	if platform == "apple_music" {
		if at := strings.Index(artist, " — "); at > 0 {
			artist = artist[:at]
		}
	}
	return strings.TrimSpace(artist)
}

type trackerPlaylist struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Room     string `json:"room"`
	Platform string `json:"platform"`
	Points   int    `json:"points"`
}

func playlistsFor(all []trackerPlaylist, platform string) []trackerPlaylist {
	var out []trackerPlaylist
	for _, p := range all {
		if p.Platform == platform {
			out = append(out, p)
		}
	}
	return out
}

// Points per Spotify room playlist; the rotator only ever plays Spotify playlists.
func spotifyPoints(all []trackerPlaylist) map[string]int {
	out := map[string]int{}
	for _, p := range all {
		if p.Platform == "spotify" {
			out[p.ID] += p.Points
		}
	}
	return out
}

func trackerPlaylistLabel(p trackerPlaylist) string {
	if p.Room == "" {
		return fmt.Sprintf("%s (%d pts)", p.Name, p.Points)
	}
	return fmt.Sprintf("%s — %s (%d pts)", p.Name, p.Room, p.Points)
}

// While the rotator runs, Spotify is playing the rotator's playlist, so only that one
// may earn the point; the picked playlist applies only when the rotator is off.
func spotifyTrackerPlaylist(rotation rotationState, chosen string) string {
	if !rotation.On {
		return chosen
	}
	// Points rotation has no timer, so confirmed playback (not a deadline) decides this.
	if !rotation.Playing || rotation.Index >= len(rotation.Items) {
		return ""
	}
	return rotation.Items[rotation.Index].ID
}

const (
	phaseIdle = iota
	phaseAsking
	phaseCounting
	phaseFinishing
	phaseCounted
	phaseSkipped
)

type trackerAction int

const (
	actionNone trackerAction = iota
	actionStart
	actionComplete
)

// One slot per service: one song at a time, counted by real elapsed playing time.
type trackerSlot struct {
	Platform               string
	Key                    string
	Title, Artist          string
	Playlist, PlaylistName string
	DurationMs             int64
	Ticket                 string
	Required               time.Duration
	Phase                  int
	Reason                 string
	Counted                int
	Playing                bool
	listened, total        time.Duration
	last, retryAt          time.Time
	lastPos                float64
}

const (
	settleTime  = 4 * time.Second  // a new song's length can lag behind its title
	maxGap      = 10 * time.Second // readings arrive every 2 seconds; longer gaps are not listening
	maxDuration = 4 * 60 * 60 * 1000
)

func (s *trackerSlot) replayed(m *mediaSession) bool {
	if s.Phase != phaseCounted {
		return false
	}
	if m.Position+5000 < s.lastPos && m.Position < 15000 {
		return true
	}
	return s.DurationMs > 0 && s.total >= time.Duration(s.DurationMs)*time.Millisecond+2*time.Second
}

func (s *trackerSlot) observe(now time.Time, m *mediaSession, playlist string) trackerAction {
	s.Playing = m != nil
	if playlist == "" {
		*s = trackerSlot{Platform: s.Platform, Counted: s.Counted, Playing: s.Playing}
		return actionNone
	}
	if s.Playlist != playlist {
		*s = trackerSlot{Platform: s.Platform, Counted: s.Counted, Playlist: playlist, Playing: s.Playing}
	}
	if m == nil {
		s.last = time.Time{}
		return actionNone
	}
	title, artist := strings.TrimSpace(m.Title), cleanArtist(s.Platform, m.Artist)
	key := title + "\x00" + artist + "\x00" + playlist
	if s.Key != key || s.replayed(m) {
		*s = trackerSlot{Platform: s.Platform, Counted: s.Counted, Playing: true, Key: key, Title: title, Artist: artist, Playlist: playlist}
	}
	if !s.last.IsZero() {
		if d := now.Sub(s.last); d > 0 {
			if d > maxGap {
				d = maxGap
			}
			s.listened += d
			s.total += d
		}
	}
	s.last, s.lastPos = now, m.Position
	switch s.Phase {
	case phaseIdle:
		if s.total >= settleTime && !now.Before(s.retryAt) {
			if m.Duration > 0 && m.Duration <= maxDuration {
				s.DurationMs = int64(m.Duration)
			}
			s.Phase = phaseAsking
			return actionStart
		}
	case phaseCounting:
		if s.listened >= s.Required && !now.Before(s.retryAt) {
			s.Phase = phaseFinishing
			return actionComplete
		}
	}
	return actionNone
}

type trackerResponse struct {
	Error        string            `json:"error"`
	Username     string            `json:"username"`
	Playlists    []trackerPlaylist `json:"playlists"`
	Matched      bool              `json:"matched"`
	Reason       string            `json:"reason"`
	RequiredMs   int64             `json:"requiredMs"`
	PlaylistName string            `json:"playlistName"`
	Ticket       string            `json:"ticket"`
	Credited     int               `json:"credited"`
	WaitMs       int64             `json:"waitMs"`
}

// Answers for a song that is no longer the current one are ignored.
func (s *trackerSlot) started(key string, r trackerResponse, err error, now time.Time) {
	if s.Key != key || s.Phase != phaseAsking {
		return
	}
	switch {
	case err != nil:
		s.Phase, s.retryAt = phaseIdle, now.Add(20*time.Second)
	case r.Matched && r.Ticket != "" && r.RequiredMs > 0:
		// OSG starts its own clock when it hands out the ticket, so counting restarts here.
		s.Phase, s.Ticket, s.listened = phaseCounting, r.Ticket, 0
		if s.PlaylistName == "" {
			s.PlaylistName = r.PlaylistName
		}
		s.Required = time.Duration(r.RequiredMs) * time.Millisecond
	default:
		s.Phase, s.Reason = phaseSkipped, r.Reason
	}
}

func (s *trackerSlot) completed(key string, r trackerResponse, err error, now time.Time) {
	if s.Key != key || s.Phase != phaseFinishing {
		return
	}
	switch {
	case err != nil:
		s.Phase, s.retryAt = phaseCounting, now.Add(20*time.Second)
	case r.Reason == "too_early":
		s.Phase, s.retryAt = phaseCounting, now.Add(time.Duration(r.WaitMs)*time.Millisecond+time.Second)
	case r.Reason != "":
		s.Phase, s.Reason = phaseSkipped, r.Reason
	default:
		s.Phase = phaseCounted
		if r.Credited > 0 {
			s.Counted++
		}
	}
}

func (s *trackerSlot) percent() int {
	if s.Required <= 0 {
		return 0
	}
	p := int(s.listened * 100 / s.Required)
	if p > 99 {
		p = 99
	}
	return p
}

func skipReason(reason, service string) string {
	switch reason {
	case "not_on_playlist":
		return "is not on the playlist you picked, so it does not count"
	case "playlist_not_in_rooms", "no_playlist":
		return "is playing from a playlist that is not one of your room playlists"
	case "overlap":
		return "did not count: another " + service + " song was already counting at the same time"
	case "hourly_limit":
		return "did not count: you reached this hour's limit"
	case "lastfm_running":
		return "is being counted by Last.fm tracking instead"
	case "expired", "bad_ticket":
		return "took too long to finish, so it did not count"
	}
	return "did not count"
}

// Labels do not wrap, so a very long title would stretch the window.
func shortTitle(title string) string {
	r := []rune(title)
	if len(r) > 60 {
		return string(r[:57]) + "..."
	}
	return title
}

func (s *trackerSlot) statusText() string {
	service := trackerPlatformNames[s.Platform]
	if s.PlaylistName != "" {
		service += " [" + s.PlaylistName + "]"
	}
	title := shortTitle(s.Title)
	if s.Playlist == "" {
		return service + ": not tracking — pick a room playlist."
	}
	if s.Key == "" {
		return service + ": waiting for a song in the " + service + " desktop app."
	}
	if !s.Playing {
		return service + ": paused or waiting for desktop playback. Tracking will resume automatically."
	}
	switch s.Phase {
	case phaseCounting, phaseFinishing:
		return fmt.Sprintf("%s: listening to %s — %d%% of the way to counting.", service, title, s.percent())
	case phaseCounted:
		return fmt.Sprintf("%s: counted %s. %d counted since you started tracking.", service, title, s.Counted)
	case phaseSkipped:
		return fmt.Sprintf("%s: %s %s.", service, title, skipReason(s.Reason, service))
	}
	return fmt.Sprintf("%s: checking %s...", service, title)
}

func trackerCall(client *http.Client, endpoint string, payload map[string]any) (trackerResponse, error) {
	body, err := json.Marshal(payload)
	if err != nil {
		return trackerResponse{}, err
	}
	req, err := http.NewRequest("POST", endpoint, bytes.NewReader(body))
	if err != nil {
		return trackerResponse{}, err
	}
	req.Header.Set("Content-Type", "application/json")
	r, err := client.Do(req)
	if err != nil {
		return trackerResponse{}, fmt.Errorf("could not reach OSG; check your connection")
	}
	defer r.Body.Close()
	var result trackerResponse
	if err := json.NewDecoder(io.LimitReader(r.Body, 4<<20)).Decode(&result); err != nil {
		return trackerResponse{}, fmt.Errorf("OSG returned an unreadable response; try again after publishing the site")
	}
	if r.StatusCode < 200 || r.StatusCode >= 300 || result.Error != "" {
		if result.Error != "" {
			return trackerResponse{}, fmt.Errorf("%s", result.Error)
		}
		return trackerResponse{}, fmt.Errorf("OSG request failed (%d)", r.StatusCode)
	}
	return result, nil
}

func trackerAPI(payload map[string]any) (trackerResponse, error) {
	client := &http.Client{Timeout: 30 * time.Second, CheckRedirect: func(req *http.Request, via []*http.Request) error { return http.ErrUseLastResponse }}
	return trackerCall(client, site+"/api/public/web-tracker", payload)
}

func startPayload(key string, s *trackerSlot) map[string]any {
	p := map[string]any{"action": "start", "key": key, "platform": s.Platform, "title": s.Title, "artist": s.Artist, "playlistIds": []string{s.Playlist}}
	if s.DurationMs > 0 {
		p["durationMs"] = s.DurationMs
	}
	return p
}
