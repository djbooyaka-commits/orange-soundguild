package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"
)

const site = "https://orangesoundguild.com"

type Track struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	URI  string `json:"uri"`
}
type Playlist struct {
	ID         string  `json:"id"`
	Name       string  `json:"name"`
	SpotifyID  string  `json:"spotify_playlist_id"`
	HelperOnly bool    `json:"helper_only"`
	Tracks     []Track `json:"tracks"`
}
type Response struct {
	Playlists []Playlist `json:"playlists"`
	Updated   int        `json:"updated"`
	Error     string     `json:"error"`
}

var trackPattern = regexp.MustCompile(`(?:spotify:track:|open\.spotify\.com/(?:intl-[a-z]+/)?track/)([A-Za-z0-9]{22})(?:[^A-Za-z0-9]|$)`)
var playlistPattern = regexp.MustCompile(`(?:spotify:playlist:|open\.spotify\.com/(?:intl-[a-z]+/)?playlist/)([A-Za-z0-9]{22})(?:[^A-Za-z0-9]|$)`)
var spotifyIDPattern = regexp.MustCompile(`^[A-Za-z0-9]{22}$`)
var uriPattern = regexp.MustCompile(`^spotify:track:[A-Za-z0-9]{22}$`)

func prioritizeWaitingPlaylists(playlists []Playlist) {
	sort.SliceStable(playlists, func(i, j int) bool {
		return len(playlists[i].Tracks) > 0 && len(playlists[j].Tracks) == 0
	})
}

// Settings hold only non-secret preferences; the desktop key is never written to disk.
type Settings struct {
	HoldingPlaylist  string `json:"holding_playlist"`
	RotationText     string `json:"rotation_text,omitempty"`
	RotationMinutes  int    `json:"rotation_minutes,omitempty"`
	RotationRuntime  bool   `json:"rotation_runtime,omitempty"`
	RotationExcluded string `json:"rotation_excluded,omitempty"`
	RotationShuffle  bool   `json:"rotation_shuffle,omitempty"`
	RotationMode     int    `json:"rotation_mode,omitempty"`
	RotationTarget   int    `json:"rotation_target,omitempty"`
	// Room playlist picked per desktop player for the stream tracker (service IDs, not secret).
	TrackerSpotify string `json:"tracker_spotify,omitempty"`
	TrackerTidal   string `json:"tracker_tidal,omitempty"`
	TrackerApple   string `json:"tracker_apple,omitempty"`
}

func settingsPath() (string, error) {
	dir, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, "OSG-Spotify-Helper", "config.json"), nil
}

func loadSettings(path string) Settings {
	var s Settings
	data, err := os.ReadFile(path)
	if err != nil || len(data) > 1<<16 || json.Unmarshal(data, &s) != nil {
		return Settings{}
	}
	if playlistPattern.FindStringSubmatch(strings.TrimSpace(s.HoldingPlaylist)) == nil {
		s.HoldingPlaylist = ""
	}
	if s.RotationMode < rotationModeTime || s.RotationMode > rotationModeZero {
		s.RotationMode = rotationModeTime
	}
	if s.RotationTarget < 0 || s.RotationTarget > 100000 {
		s.RotationTarget = 0
	}
	return s
}

func saveSettings(path string, s Settings) error {
	data, err := json.Marshal(s)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return err
	}
	return os.WriteFile(path, data, 0o600)
}

func playlistLabel(p Playlist) string {
	mark := ""
	if p.HelperOnly {
		mark = " [Helper only]"
	}
	return fmt.Sprintf("%s%s — %d to add", p.Name, mark, len(p.Tracks))
}

// A Helper only playlist belongs to someone else's Spotify account, so its queue
// may only be pasted into the holding playlist.
func directPasteBlocked(p Playlist, holding bool) bool { return p.HelperOnly && !holding }

func manualTracks(text string) []string {
	var uris []string
	seen := map[string]bool{}
	for _, match := range trackPattern.FindAllStringSubmatch(text, -1) {
		uri := "spotify:track:" + match[1]
		if !seen[uri] {
			seen[uri] = true
			uris = append(uris, uri)
		}
	}
	return uris
}

// Holding pastes keep the confirmation IDs: the curator confirms the paste, then the
// playlist owner moves the tracks on, so a confirmed holding paste clears the queue.
func queuePaste(p Playlist, holdingLink string) (string, []string, []string, error) {
	if len(p.Tracks) == 0 {
		return "", nil, nil, fmt.Errorf("Select a playlist with waiting tracks.")
	}
	pid := p.SpotifyID
	holding := strings.TrimSpace(holdingLink) != ""
	if holding {
		match := playlistPattern.FindStringSubmatch(strings.TrimSpace(holdingLink))
		if match == nil {
			return "", nil, nil, fmt.Errorf("Enter a valid Spotify holding playlist link.")
		}
		pid = match[1]
	}
	var uris, ids []string
	for _, t := range p.Tracks {
		uris = append(uris, t.URI)
		ids = append(ids, t.ID)
	}
	return pid, uris, ids, nil
}

func callAPI(client *http.Client, endpoint, key, action string, ids []string) (Response, error) {
	payload := map[string]any{"key": strings.TrimSpace(key), "action": action}
	if ids != nil {
		payload["ids"] = ids
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return Response{}, err
	}
	req, err := http.NewRequest("POST", endpoint, bytes.NewReader(body))
	if err != nil {
		return Response{}, err
	}
	req.Header.Set("Content-Type", "application/json")
	r, err := client.Do(req)
	if err != nil {
		return Response{}, fmt.Errorf("could not reach OSG; check your connection")
	}
	defer r.Body.Close()
	var result Response
	if err := json.NewDecoder(io.LimitReader(r.Body, 4<<20)).Decode(&result); err != nil {
		return Response{}, fmt.Errorf("OSG returned an unreadable response; try again after publishing the site")
	}
	if r.StatusCode < 200 || r.StatusCode >= 300 || result.Error != "" {
		if result.Error != "" {
			return Response{}, fmt.Errorf("%s", result.Error)
		}
		return Response{}, fmt.Errorf("OSG request failed (%d)", r.StatusCode)
	}
	return result, nil
}

func desktopAPI(key, action string, ids []string) (Response, error) {
	client := &http.Client{Timeout: 30 * time.Second, CheckRedirect: func(req *http.Request, via []*http.Request) error { return http.ErrUseLastResponse }}
	return callAPI(client, site+"/api/public/curator-desktop", key, action, ids)
}

func pasteWhenSpotifyActive(active func() bool, sendKeys func() error) error {
	if !active() {
		return fmt.Errorf("Spotify was not the active window. Click its playlist window and press Ctrl+V; the links are already copied. Nothing marked added.")
	}
	return sendKeys()
}

// Confirmation is cleared only after No or a successfully saved Yes.
type pasteConfirmation struct {
	Key string
	IDs []string
}

func (p *pasteConfirmation) answer(yes bool) []string {
	var ids []string
	if yes {
		ids = append([]string(nil), p.IDs...)
	}
	p.Key = ""
	p.IDs = nil
	return ids
}
