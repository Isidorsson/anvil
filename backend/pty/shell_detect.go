package pty

import (
	"os"
	"os/exec"
	"runtime"
)

// ShellInfo is the IPC-facing description of an available shell. Path is what
// gets executed; Label is what the picker shows.
type ShellInfo struct {
	ID    string   `json:"id"`
	Label string   `json:"label"`
	Path  string   `json:"path"`
	Args  []string `json:"args"`
}

// DetectShells probes PATH for known shells and returns the ones present.
// Ordered: platform-default first, then alternatives. The first entry is what
// Spawn falls back to when the frontend does not specify a shell.
func DetectShells() []ShellInfo {
	var out []ShellInfo

	add := func(id, label, exe string, args ...string) {
		if path, err := exec.LookPath(exe); err == nil {
			out = append(out, ShellInfo{ID: id, Label: label, Path: path, Args: args})
		}
	}

	switch runtime.GOOS {
	case "windows":
		add("pwsh", "PowerShell 7+", "pwsh.exe")
		add("powershell", "Windows PowerShell", "powershell.exe")
		add("cmd", "Command Prompt", "cmd.exe")
		add("bash", "Git Bash", "bash.exe")
		if _, err := exec.LookPath("wsl.exe"); err == nil {
			out = append(out, ShellInfo{
				ID: "wsl", Label: "WSL (default)", Path: "wsl.exe", Args: nil,
			})
		}
	case "darwin":
		add("zsh", "zsh", "zsh")
		add("bash", "bash", "bash")
		add("fish", "fish", "fish")
		add("pwsh", "PowerShell 7+", "pwsh")
	default:
		add("bash", "bash", "bash")
		add("zsh", "zsh", "zsh")
		add("fish", "fish", "fish")
		add("sh", "sh", "sh")
		add("pwsh", "PowerShell 7+", "pwsh")
	}

	return out
}

// DefaultShell returns the first shell from DetectShells, or a hard-coded
// fallback if PATH is empty (rare, but possible inside locked-down containers).
func DefaultShell() ShellInfo {
	shells := DetectShells()
	if len(shells) > 0 {
		return shells[0]
	}
	switch runtime.GOOS {
	case "windows":
		return ShellInfo{ID: "cmd", Label: "Command Prompt", Path: "cmd.exe"}
	default:
		path := os.Getenv("SHELL")
		if path == "" {
			path = "/bin/sh"
		}
		return ShellInfo{ID: "sh", Label: "sh", Path: path}
	}
}
