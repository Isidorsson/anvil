package ipc

import (
	"errors"

	"anvil/backend/projects"

	wailsRuntime "github.com/wailsapp/wails/v2/pkg/runtime"
)

// errStoreUnavailable is returned when the projects store failed to initialise
// at startup. The frontend uses the error text verbatim to inform the user.
var errStoreUnavailable = errors.New("projects store unavailable; check user-config dir permissions")

// ListProjects returns every registered project, oldest first.
func (a *API) ListProjects() ([]projects.Project, error) {
	if a.projects == nil {
		return nil, errStoreUnavailable
	}
	return a.projects.List(), nil
}

// AddProject registers a directory. Name may be empty; the store falls back
// to filepath.Base(path).
func (a *API) AddProject(name, path string) (projects.Project, error) {
	if a.projects == nil {
		return projects.Project{}, errStoreUnavailable
	}
	return a.projects.Add(name, path)
}

// RemoveProject deletes a project entry. Does not touch the directory.
func (a *API) RemoveProject(id string) error {
	if a.projects == nil {
		return errStoreUnavailable
	}
	return a.projects.Remove(id)
}

// RenameProject updates the display name of a project.
func (a *API) RenameProject(id, name string) error {
	if a.projects == nil {
		return errStoreUnavailable
	}
	return a.projects.Rename(id, name)
}

// ReorderProjects rewrites the project order to match the supplied id list.
// Used by the drag-to-reorder UI on the Projects view.
func (a *API) ReorderProjects(ids []string) error {
	if a.projects == nil {
		return errStoreUnavailable
	}
	return a.projects.Reorder(ids)
}

// GetSettings returns the current global settings.
func (a *API) GetSettings() (projects.Settings, error) {
	if a.projects == nil {
		return projects.Settings{}, errStoreUnavailable
	}
	return a.projects.Settings(), nil
}

// UpdateSettings persists new global settings.
func (a *API) UpdateSettings(s projects.Settings) error {
	if a.projects == nil {
		return errStoreUnavailable
	}
	return a.projects.UpdateSettings(s)
}

// OpenInEditor launches the configured editor pointed at the project's path.
// The editor command lives in Settings so the user can switch between code,
// cursor, subl, etc. without touching JSON.
func (a *API) OpenInEditor(id string) error {
	if a.projects == nil {
		return errStoreUnavailable
	}
	p, ok := a.projects.Get(id)
	if !ok {
		return errors.New("project not found")
	}
	cfg := a.projects.Settings()
	return projects.OpenInEditor(cfg.EditorCommand, p.Path)
}

// RevealInExplorer opens the OS file manager rooted at the project directory.
func (a *API) RevealInExplorer(id string) error {
	if a.projects == nil {
		return errStoreUnavailable
	}
	p, ok := a.projects.Get(id)
	if !ok {
		return errors.New("project not found")
	}
	return projects.RevealInExplorer(p.Path)
}

// PickDirectory shows the native folder picker and returns the absolute path.
// Empty string means the user cancelled.
func (a *API) PickDirectory() (string, error) {
	if a.ctx == nil {
		return "", errors.New("ipc: API not started")
	}
	return wailsRuntime.OpenDirectoryDialog(a.ctx, wailsRuntime.OpenDialogOptions{
		Title: "Select project folder",
	})
}

// SetProjectURL stores a per-project URL (dev server, docs, anything).
func (a *API) SetProjectURL(id, url string) error {
	if a.projects == nil {
		return errStoreUnavailable
	}
	return a.projects.SetURL(id, url)
}

// SetProjectCommands replaces the saved-commands list for a project.
func (a *API) SetProjectCommands(id string, cmds []projects.Command) error {
	if a.projects == nil {
		return errStoreUnavailable
	}
	return a.projects.SetCommands(id, cmds)
}

// OpenProjectURL launches the OS default browser at the project's URL.
func (a *API) OpenProjectURL(id string) error {
	if a.projects == nil {
		return errStoreUnavailable
	}
	p, ok := a.projects.Get(id)
	if !ok {
		return errors.New("project not found")
	}
	if p.URL == "" {
		return errors.New("project has no URL set")
	}
	if a.ctx == nil {
		return errors.New("ipc: API not started")
	}
	wailsRuntime.BrowserOpenURL(a.ctx, p.URL)
	return nil
}
