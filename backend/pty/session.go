package pty

import (
	"errors"
	"io"
	"os"
	"os/exec"
	"sync"
	"sync/atomic"

	gopty "github.com/aymanbagabas/go-pty"
)

// OutputHandler receives raw bytes from a PTY. Implementations must be safe for
// concurrent use; the read goroutine calls it without holding any locks.
type OutputHandler func(id string, data []byte)

// ExitHandler is invoked once per session when the underlying process exits or
// the PTY closes. err is nil on clean exit.
type ExitHandler func(id string, err error)

// Session wraps a single PTY plus the OS process attached to it.
type Session struct {
	ID    string
	Shell string

	pty  gopty.Pty
	cmd  *gopty.Cmd
	exec *exec.Cmd

	onOutput OutputHandler
	onExit   ExitHandler

	closed atomic.Bool
	mu     sync.Mutex
}

// SpawnConfig describes how to launch a shell inside a new PTY.
type SpawnConfig struct {
	ID       string
	Shell    string
	Args     []string
	Env      []string
	Cwd      string
	Cols     uint16
	Rows     uint16
	OnOutput OutputHandler
	OnExit   ExitHandler
}

// newSession opens a PTY, starts the configured shell inside it, and spawns a
// goroutine that pumps stdout/stderr through OnOutput until the process exits.
func newSession(cfg SpawnConfig) (*Session, error) {
	if cfg.OnOutput == nil || cfg.OnExit == nil {
		return nil, errors.New("pty: OnOutput and OnExit handlers required")
	}
	if cfg.Shell == "" {
		return nil, errors.New("pty: shell path required")
	}
	if cfg.Cols == 0 {
		cfg.Cols = 80
	}
	if cfg.Rows == 0 {
		cfg.Rows = 24
	}

	p, err := gopty.New()
	if err != nil {
		return nil, err
	}
	if err := p.Resize(int(cfg.Cols), int(cfg.Rows)); err != nil {
		_ = p.Close()
		return nil, err
	}

	cmd := p.Command(cfg.Shell, cfg.Args...)
	if len(cfg.Env) > 0 {
		cmd.Env = cfg.Env
	}
	// Default the working directory to the user's home dir rather than letting
	// the child inherit the running app's binary location (which surfaces a
	// confusing path like the install dir to anyone opening a fresh terminal
	// without an active project). UserHomeDir failure falls through to inherit.
	if cfg.Cwd != "" {
		cmd.Dir = cfg.Cwd
	} else if home, err := os.UserHomeDir(); err == nil && home != "" {
		cmd.Dir = home
	}
	if err := cmd.Start(); err != nil {
		_ = p.Close()
		return nil, err
	}

	s := &Session{
		ID:       cfg.ID,
		Shell:    cfg.Shell,
		pty:      p,
		cmd:      cmd,
		onOutput: cfg.OnOutput,
		onExit:   cfg.OnExit,
	}
	go s.readLoop()
	return s, nil
}

// readLoop pumps PTY output to OnOutput. Returns when the PTY closes (EOF) or
// the OS process dies. OnExit always fires exactly once.
func (s *Session) readLoop() {
	buf := make([]byte, 32*1024)
	for {
		n, err := s.pty.Read(buf)
		if n > 0 {
			chunk := make([]byte, n)
			copy(chunk, buf[:n])
			s.onOutput(s.ID, chunk)
		}
		if err != nil {
			waitErr := s.cmd.Wait()
			if errors.Is(err, io.EOF) {
				err = waitErr
			}
			s.closed.Store(true)
			s.onExit(s.ID, err)
			return
		}
	}
}

// Write forwards keystrokes from the frontend to the shell.
func (s *Session) Write(data []byte) (int, error) {
	if s.closed.Load() {
		return 0, errors.New("pty: session closed")
	}
	return s.pty.Write(data)
}

// Resize tells the PTY (and the shell, via SIGWINCH on unix) about a new
// terminal geometry. ConPTY is known to drop a few bytes after resize, so the
// caller should debounce to ≥50ms.
func (s *Session) Resize(cols, rows uint16) error {
	if s.closed.Load() {
		return errors.New("pty: session closed")
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.pty.Resize(int(cols), int(rows))
}

// Close terminates the shell and releases PTY resources. Safe to call multiple
// times. The readLoop will deliver OnExit shortly after.
func (s *Session) Close() error {
	if s.closed.Swap(true) {
		return nil
	}
	return s.pty.Close()
}
