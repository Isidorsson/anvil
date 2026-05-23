package projects

import (
	"errors"
	"os/exec"
	"runtime"
	"strings"
)

// OpenInEditor launches `editorCmd <path>` detached from the parent process so
// the editor outlives the Anvil app. editorCmd may contain extra args
// (e.g. "code -n") that are split on whitespace; the project path is appended
// last. PATH lookup uses the user's environment.
func OpenInEditor(editorCmd, path string) error {
	editorCmd = strings.TrimSpace(editorCmd)
	if editorCmd == "" {
		return errors.New("editor command is empty")
	}
	parts := strings.Fields(editorCmd)
	exe := parts[0]
	args := append(parts[1:], path)

	// On Windows the conventional `code` install puts a `code.cmd` shim on
	// PATH, not `code.exe`. exec.LookPath finds it but exec.Command refuses
	// to start a non-PE cmd shim without going through cmd.exe.
	if runtime.GOOS == "windows" && !strings.HasSuffix(strings.ToLower(exe), ".exe") {
		resolved, err := exec.LookPath(exe)
		if err == nil && strings.HasSuffix(strings.ToLower(resolved), ".cmd") {
			args = append([]string{"/C", exe}, args...)
			exe = "cmd.exe"
		}
	}

	cmd := exec.Command(exe, args...)
	// Detach: do not wait, do not inherit our stdin/stdout.
	if err := cmd.Start(); err != nil {
		return err
	}
	go func() { _ = cmd.Wait() }()
	return nil
}

// RevealInExplorer opens the OS file manager at the given path.
func RevealInExplorer(path string) error {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		cmd = exec.Command("explorer.exe", path)
	case "darwin":
		cmd = exec.Command("open", path)
	default:
		cmd = exec.Command("xdg-open", path)
	}
	if err := cmd.Start(); err != nil {
		return err
	}
	go func() { _ = cmd.Wait() }()
	return nil
}
