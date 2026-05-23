package pty

import (
	"errors"
	"sync"

	"github.com/google/uuid"
)

// Manager owns every active PTY Session and brokers all PTY-related calls
// coming from the IPC layer. One Manager per App.
type Manager struct {
	mu       sync.RWMutex
	sessions map[string]*Session
	onOutput OutputHandler
	onExit   ExitHandler
}

// NewManager wires the output/exit fan-out callbacks once. The IPC layer is
// expected to forward these to Wails events.
func NewManager(onOutput OutputHandler, onExit ExitHandler) *Manager {
	return &Manager{
		sessions: make(map[string]*Session),
		onOutput: onOutput,
		onExit:   onExit,
	}
}

// SpawnRequest is the IPC-facing shape of a spawn call. The Manager generates
// the ID so the frontend can't accidentally collide.
type SpawnRequest struct {
	Shell string
	Args  []string
	Env   []string
	Cwd   string
	Cols  uint16
	Rows  uint16
}

// Spawn launches a new shell session and returns its generated ID.
func (m *Manager) Spawn(req SpawnRequest) (string, error) {
	if req.Shell == "" {
		return "", errors.New("pty: shell required")
	}
	id := uuid.NewString()

	cfg := SpawnConfig{
		ID:    id,
		Shell: req.Shell,
		Args:  req.Args,
		Env:   req.Env,
		Cwd:   req.Cwd,
		Cols:  req.Cols,
		Rows:  req.Rows,
		OnOutput: func(sid string, data []byte) {
			m.onOutput(sid, data)
		},
		OnExit: func(sid string, err error) {
			m.mu.Lock()
			delete(m.sessions, sid)
			m.mu.Unlock()
			m.onExit(sid, err)
		},
	}

	s, err := newSession(cfg)
	if err != nil {
		return "", err
	}

	m.mu.Lock()
	m.sessions[id] = s
	m.mu.Unlock()
	return id, nil
}

// Write forwards keystrokes to the named session.
func (m *Manager) Write(id string, data []byte) error {
	s, ok := m.get(id)
	if !ok {
		return errors.New("pty: unknown session " + id)
	}
	_, err := s.Write(data)
	return err
}

// Resize updates terminal geometry on the named session.
func (m *Manager) Resize(id string, cols, rows uint16) error {
	s, ok := m.get(id)
	if !ok {
		return errors.New("pty: unknown session " + id)
	}
	return s.Resize(cols, rows)
}

// Kill closes the named session. Idempotent.
func (m *Manager) Kill(id string) error {
	s, ok := m.get(id)
	if !ok {
		return nil
	}
	return s.Close()
}

// Shutdown closes every active session, e.g. on app quit. Errors are coalesced.
func (m *Manager) Shutdown() {
	m.mu.Lock()
	sessions := make([]*Session, 0, len(m.sessions))
	for _, s := range m.sessions {
		sessions = append(sessions, s)
	}
	m.mu.Unlock()

	for _, s := range sessions {
		_ = s.Close()
	}
}

func (m *Manager) get(id string) (*Session, bool) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	s, ok := m.sessions[id]
	return s, ok
}
