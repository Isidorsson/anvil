package ipc

import (
	"context"
	"encoding/base64"
	"sync"
	"time"

	wailsRuntime "github.com/wailsapp/wails/v2/pkg/runtime"
)

// Channel names used by both Go and the frontend. Keep in sync with
// frontend/src/lib/ipc/wails.ts.
const (
	EventDataPrefix = "pty:" // pty:<id>:data → { data: base64 }
	EventExitPrefix = "pty:" // pty:<id>:exit → { error?: string }

	flushInterval = 16 * time.Millisecond
	flushBytes    = 64 * 1024
)

// outputBatcher coalesces PTY bytes from one session and forwards them to the
// frontend as base64-encoded payloads. Without coalescing the Wails event
// channel will freeze the webview under high-throughput PTY output.
type outputBatcher struct {
	ctx context.Context
	id  string

	mu      sync.Mutex
	buf     []byte
	timer   *time.Timer
	stopped bool
}

func newBatcher(ctx context.Context, id string) *outputBatcher {
	return &outputBatcher{ctx: ctx, id: id, buf: make([]byte, 0, flushBytes)}
}

// Push appends data to the pending buffer, flushing immediately if the size
// threshold is exceeded, otherwise arming a timer.
func (b *outputBatcher) Push(data []byte) {
	if len(data) == 0 {
		return
	}
	b.mu.Lock()
	if b.stopped {
		b.mu.Unlock()
		return
	}
	b.buf = append(b.buf, data...)
	if len(b.buf) >= flushBytes {
		b.flushLocked()
		b.mu.Unlock()
		return
	}
	if b.timer == nil {
		b.timer = time.AfterFunc(flushInterval, b.flushFromTimer)
	}
	b.mu.Unlock()
}

// Flush forces an immediate emit. Used on session close so the last bytes are
// not lost.
func (b *outputBatcher) Flush() {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.flushLocked()
}

// Stop disables future Push/timer calls. After Stop returns, no more events
// will be emitted for this batcher.
func (b *outputBatcher) Stop() {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.stopped = true
	if b.timer != nil {
		b.timer.Stop()
		b.timer = nil
	}
	b.flushLocked()
}

func (b *outputBatcher) flushFromTimer() {
	b.mu.Lock()
	b.timer = nil
	b.flushLocked()
	b.mu.Unlock()
}

func (b *outputBatcher) flushLocked() {
	if len(b.buf) == 0 {
		return
	}
	payload := map[string]string{"data": base64.StdEncoding.EncodeToString(b.buf)}
	b.buf = b.buf[:0]
	wailsRuntime.EventsEmit(b.ctx, EventDataPrefix+b.id+":data", payload)
}

// emitExit is fired once per session by the API layer after the batcher is
// flushed and stopped.
func emitExit(ctx context.Context, id string, err error) {
	payload := map[string]string{}
	if err != nil {
		payload["error"] = err.Error()
	}
	wailsRuntime.EventsEmit(ctx, EventExitPrefix+id+":exit", payload)
}
