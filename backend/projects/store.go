package projects

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
)

// Command is a user-defined named shell command that runs at a project's path.
// Persisted as part of the parent Project; not addressable on its own.
type Command struct {
	ID    string `json:"id"`
	Label string `json:"label"`
	Cmd   string `json:"cmd"`
}

// Project is a user-registered working directory the UI can act on.
type Project struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	Path      string    `json:"path"`
	CreatedAt int64     `json:"createdAt"`
	URL       string    `json:"url,omitempty"`
	Commands  []Command `json:"commands,omitempty"`
}

// Settings is the global app-level config. Kept tiny on purpose; grow only as
// the UI exposes a new control.
type Settings struct {
	// EditorCommand is the executable invoked with the project path as the
	// final argument when the user hits "Open in editor". Examples: `code`,
	// `cursor`, `subl`, `nvim`. Must be on PATH.
	EditorCommand string `json:"editorCommand"`
	// DefaultShell is the ShellInfo.ID used when spawning a terminal without an
	// explicit shell override. Empty string = "first detected" — the previous
	// behaviour, preserved for forward-compat with old settings files.
	DefaultShell string `json:"defaultShell,omitempty"`
	// ActiveProjectID is the project most recently pinned/used as the spawn
	// target. New terminals opened from the sidebar fall back to this project's
	// path when no explicit cwd is supplied. Empty = no project pinned, falls
	// back to the user's home dir.
	ActiveProjectID string `json:"activeProjectId,omitempty"`
	// Keybindings stores user overrides for the default keybinding registry,
	// keyed by action id. Values are KeySpec strings (e.g. "CmdOrCtrl+P",
	// "Ctrl+Shift+T"). Defaults live in the frontend registry; only diffs are
	// persisted so changing a default in code does not require migration.
	// An empty string explicitly clears a default (action becomes unbound).
	Keybindings map[string]string `json:"keybindings,omitempty"`
}

func defaultSettings() Settings {
	return Settings{EditorCommand: "code"}
}

// Store is the persistent project + settings registry. Safe for concurrent use.
// Persists to ~/.config/anvil/{projects,settings}.json (os.UserConfigDir).
type Store struct {
	dir string

	mu       sync.RWMutex
	projects []Project
	settings Settings
}

// NewStore opens (and creates if missing) the on-disk store. A missing file
// is not an error — first run starts with an empty project list and default
// settings.
func NewStore() (*Store, error) {
	cfgRoot, err := os.UserConfigDir()
	if err != nil {
		return nil, err
	}
	dir := filepath.Join(cfgRoot, "anvil")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, err
	}

	s := &Store{dir: dir, settings: defaultSettings()}
	if err := s.loadProjects(); err != nil {
		return nil, err
	}
	if err := s.loadSettings(); err != nil {
		return nil, err
	}
	return s, nil
}

func (s *Store) projectsPath() string { return filepath.Join(s.dir, "projects.json") }
func (s *Store) settingsPath() string { return filepath.Join(s.dir, "settings.json") }

func (s *Store) loadProjects() error {
	data, err := os.ReadFile(s.projectsPath())
	if errors.Is(err, os.ErrNotExist) {
		s.projects = nil
		return nil
	}
	if err != nil {
		return err
	}
	var list []Project
	if err := json.Unmarshal(data, &list); err != nil {
		return err
	}
	s.projects = list
	return nil
}

func (s *Store) loadSettings() error {
	data, err := os.ReadFile(s.settingsPath())
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	var v Settings
	if err := json.Unmarshal(data, &v); err != nil {
		return err
	}
	if v.EditorCommand == "" {
		v.EditorCommand = defaultSettings().EditorCommand
	}
	s.settings = v
	return nil
}

// writeAtomic does write-to-temp then rename so a crash mid-write can't leave
// an empty file behind.
func writeAtomic(path string, data []byte) error {
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, data, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

func (s *Store) persistProjectsLocked() error {
	data, err := json.MarshalIndent(s.projects, "", "  ")
	if err != nil {
		return err
	}
	return writeAtomic(s.projectsPath(), data)
}

func (s *Store) persistSettingsLocked() error {
	data, err := json.MarshalIndent(s.settings, "", "  ")
	if err != nil {
		return err
	}
	return writeAtomic(s.settingsPath(), data)
}

// List returns a copy of the current project list in user-controlled order.
// Order is the slice order on disk — Add appends, Reorder rewrites it.
func (s *Store) List() []Project {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]Project, len(s.projects))
	copy(out, s.projects)
	return out
}

// Reorder rewrites the project slice to match the supplied id order. Unknown
// ids are ignored; ids present in the store but missing from the input keep
// their relative order and are appended at the end (so a partial reorder
// from a stale frontend cannot drop projects).
func (s *Store) Reorder(ids []string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	byID := make(map[string]Project, len(s.projects))
	for _, p := range s.projects {
		byID[p.ID] = p
	}
	next := make([]Project, 0, len(s.projects))
	seen := make(map[string]bool, len(ids))
	for _, id := range ids {
		if p, ok := byID[id]; ok && !seen[id] {
			next = append(next, p)
			seen[id] = true
		}
	}
	for _, p := range s.projects {
		if !seen[p.ID] {
			next = append(next, p)
		}
	}
	prev := s.projects
	s.projects = next
	if err := s.persistProjectsLocked(); err != nil {
		s.projects = prev
		return err
	}
	return nil
}

// Add validates and inserts a project. Duplicate paths are rejected; a project
// path that does not exist on disk is rejected (catches typos early).
func (s *Store) Add(name, path string) (Project, error) {
	name = strings.TrimSpace(name)
	path = strings.TrimSpace(path)
	if path == "" {
		return Project{}, errors.New("projects: path required")
	}
	abs, err := filepath.Abs(path)
	if err != nil {
		return Project{}, err
	}
	info, err := os.Stat(abs)
	if err != nil {
		return Project{}, err
	}
	if !info.IsDir() {
		return Project{}, errors.New("projects: path is not a directory")
	}
	if name == "" {
		name = filepath.Base(abs)
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	for _, p := range s.projects {
		if strings.EqualFold(p.Path, abs) {
			return Project{}, errors.New("projects: already added")
		}
	}
	p := Project{
		ID:        uuid.NewString(),
		Name:      name,
		Path:      abs,
		CreatedAt: time.Now().UnixMilli(),
	}
	s.projects = append(s.projects, p)
	if err := s.persistProjectsLocked(); err != nil {
		// roll back in-memory insert on persist failure so list stays
		// consistent with disk
		s.projects = s.projects[:len(s.projects)-1]
		return Project{}, err
	}
	return p, nil
}

// Remove deletes a project by id. Missing id is a no-op (idempotent).
func (s *Store) Remove(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	idx := -1
	for i, p := range s.projects {
		if p.ID == id {
			idx = i
			break
		}
	}
	if idx < 0 {
		return nil
	}
	s.projects = append(s.projects[:idx], s.projects[idx+1:]...)
	if err := s.persistProjectsLocked(); err != nil {
		return err
	}
	// Drop the pin if it referenced the just-removed project so the spawn
	// fallback doesn't dangle on a stale id.
	if s.settings.ActiveProjectID == id {
		s.settings.ActiveProjectID = ""
		return s.persistSettingsLocked()
	}
	return nil
}

// Rename updates the display name of a project. Path is immutable — to change
// it, remove and re-add.
func (s *Store) Rename(id, name string) error {
	name = strings.TrimSpace(name)
	if name == "" {
		return errors.New("projects: name required")
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.projects {
		if s.projects[i].ID == id {
			s.projects[i].Name = name
			return s.persistProjectsLocked()
		}
	}
	return errors.New("projects: unknown id")
}

// SetURL persists a per-project dev URL (e.g. http://localhost:5173). Empty
// string clears it.
func (s *Store) SetURL(id, url string) error {
	url = strings.TrimSpace(url)
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.projects {
		if s.projects[i].ID == id {
			s.projects[i].URL = url
			return s.persistProjectsLocked()
		}
	}
	return errors.New("projects: unknown id")
}

// SetCommands replaces the saved commands for a project. Empty labels/cmds
// are dropped silently so the UI can pass partial drafts. Each command gets a
// fresh ID if missing.
func (s *Store) SetCommands(id string, cmds []Command) error {
	clean := make([]Command, 0, len(cmds))
	for _, c := range cmds {
		c.Label = strings.TrimSpace(c.Label)
		c.Cmd = strings.TrimSpace(c.Cmd)
		if c.Label == "" || c.Cmd == "" {
			continue
		}
		if c.ID == "" {
			c.ID = uuid.NewString()
		}
		clean = append(clean, c)
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.projects {
		if s.projects[i].ID == id {
			s.projects[i].Commands = clean
			return s.persistProjectsLocked()
		}
	}
	return errors.New("projects: unknown id")
}

// Get fetches a project by id.
func (s *Store) Get(id string) (Project, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, p := range s.projects {
		if p.ID == id {
			return p, true
		}
	}
	return Project{}, false
}

// Settings returns a copy of current settings.
func (s *Store) Settings() Settings {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.settings
}

// UpdateSettings replaces settings wholesale. Empty editor command is reset
// to the default so the UI cannot accidentally lock the user out of editor
// opening by clearing the field.
func (s *Store) UpdateSettings(v Settings) error {
	if strings.TrimSpace(v.EditorCommand) == "" {
		v.EditorCommand = defaultSettings().EditorCommand
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.settings = v
	return s.persistSettingsLocked()
}
