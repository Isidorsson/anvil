package ipc

import (
	"context"
	"errors"
	"log"
	"sync"

	"anvil/backend/projects"
	"anvil/backend/pty"
)

// API is the single struct bound to Wails. Every exported method is callable
// from the frontend through the generated wailsjs bindings.
type API struct {
	ctx context.Context

	manager  *pty.Manager
	projects *projects.Store

	mu       sync.Mutex
	batchers map[string]*outputBatcher
}

// New constructs an API with no PTY sessions running. Call Startup from the
// Wails OnStartup hook to supply the context that EventsEmit needs.
func New() *API {
	api := &API{batchers: make(map[string]*outputBatcher)}
	api.manager = pty.NewManager(api.handleOutput, api.handleExit)
	// Store init failure is non-fatal: log and continue with an empty
	// in-memory store so terminals still work. The frontend will see an
	// empty project list and surface the error on next Add.
	store, err := projects.NewStore()
	if err != nil {
		log.Printf("ipc: projects store init failed: %v", err)
	}
	api.projects = store
	return api
}

// Startup is wired into wails.Run options. Without the context we cannot emit
// events.
func (a *API) Startup(ctx context.Context) {
	a.ctx = ctx
}

// Shutdown is wired into the Wails OnShutdown hook. Closes every PTY so we
// don't leak shells when the window goes away.
func (a *API) Shutdown(_ context.Context) {
	a.manager.Shutdown()
	a.mu.Lock()
	for _, b := range a.batchers {
		b.Stop()
	}
	a.batchers = make(map[string]*outputBatcher)
	a.mu.Unlock()
}

// SpawnRequest mirrors the JSON shape sent from the frontend.
type SpawnRequest struct {
	Shell string   `json:"shell"`
	Args  []string `json:"args,omitempty"`
	Cwd   string   `json:"cwd,omitempty"`
	Cols  uint16   `json:"cols,omitempty"`
	Rows  uint16   `json:"rows,omitempty"`
}

// SpawnResponse is the JSON shape returned to the frontend.
type SpawnResponse struct {
	ID    string `json:"id"`
	Shell string `json:"shell"`
}

// Spawn starts a new PTY-backed shell. The frontend must subscribe to the
// pty:<id>:data and pty:<id>:exit events before calling Spawn to avoid losing
// the first burst of output (Wails event registration race #2448).
func (a *API) Spawn(req SpawnRequest) (SpawnResponse, error) {
	if a.ctx == nil {
		return SpawnResponse{}, errors.New("ipc: API not started")
	}

	shellPath := req.Shell
	var args []string
	if shellPath == "" {
		def := pty.DefaultShell()
		shellPath = def.Path
		args = def.Args
	}
	if len(req.Args) > 0 {
		args = req.Args
	}

	id, err := a.manager.Spawn(pty.SpawnRequest{
		Shell: shellPath,
		Args:  args,
		Cwd:   req.Cwd,
		Cols:  req.Cols,
		Rows:  req.Rows,
	})
	if err != nil {
		return SpawnResponse{}, err
	}

	a.mu.Lock()
	a.batchers[id] = newBatcher(a.ctx, id)
	a.mu.Unlock()

	return SpawnResponse{ID: id, Shell: shellPath}, nil
}

// WriteToTerminal forwards keystrokes from the frontend xterm.js to the shell.
// Data is base64-encoded because Wails IPC marshals strings as JSON and binary
// keystrokes (arrow keys, etc.) would otherwise be mangled.
func (a *API) WriteToTerminal(id, dataB64 string) error {
	data, err := decodeBase64(dataB64)
	if err != nil {
		return err
	}
	return a.manager.Write(id, data)
}

// ResizeTerminal updates the PTY geometry. Callers should debounce to ≥50ms
// because ConPTY occasionally drops bytes immediately after a resize.
func (a *API) ResizeTerminal(id string, cols, rows uint16) error {
	return a.manager.Resize(id, cols, rows)
}

// KillTerminal closes the named PTY. The exit event fires through the normal
// channel; the frontend should not assume the terminal is gone until it
// arrives.
func (a *API) KillTerminal(id string) error {
	return a.manager.Kill(id)
}

// ListShells returns every shell DetectShells could resolve on PATH, in the
// order the picker should present them.
func (a *API) ListShells() []pty.ShellInfo {
	return pty.DetectShells()
}

func (a *API) handleOutput(id string, data []byte) {
	a.mu.Lock()
	b, ok := a.batchers[id]
	a.mu.Unlock()
	if !ok {
		return
	}
	b.Push(data)
}

func (a *API) handleExit(id string, err error) {
	a.mu.Lock()
	b, ok := a.batchers[id]
	if ok {
		delete(a.batchers, id)
	}
	a.mu.Unlock()
	if b != nil {
		b.Stop()
	}
	if a.ctx != nil {
		emitExit(a.ctx, id, err)
	}
}
