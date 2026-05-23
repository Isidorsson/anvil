// Single source of truth for the registered project list and global settings.
// Loaded lazily on first access — the Wails bindings may not exist on the very
// first dev run, so we swallow that and surface an empty list to the UI.

import {
  listProjects,
  addProject,
  removeProject,
  renameProject,
  getSettings,
  updateSettings,
  type Project,
  type Settings
} from '../ipc/wails';

class ProjectsStore {
  projects = $state<Project[]>([]);
  settings = $state<Settings>({ editorCommand: 'code' });
  loaded = $state(false);
  /** Last load/save error, surfaced inline in the Projects/Settings UI. */
  error = $state<string | null>(null);

  async load(): Promise<void> {
    try {
      const [p, s] = await Promise.all([listProjects(), getSettings()]);
      this.projects = p ?? [];
      this.settings = s ?? { editorCommand: 'code' };
      this.error = null;
    } catch (err) {
      // Bindings missing on cold start — surface a friendly note and let the
      // user retry once `wails dev` has regenerated wailsjs.
      this.error = err instanceof Error ? err.message : String(err);
    } finally {
      this.loaded = true;
    }
  }

  async add(name: string, path: string): Promise<Project | null> {
    try {
      const p = await addProject(name, path);
      this.projects = [...this.projects, p];
      this.error = null;
      return p;
    } catch (err) {
      this.error = err instanceof Error ? err.message : String(err);
      return null;
    }
  }

  async remove(id: string): Promise<void> {
    try {
      await removeProject(id);
      this.projects = this.projects.filter((p) => p.id !== id);
    } catch (err) {
      this.error = err instanceof Error ? err.message : String(err);
    }
  }

  async rename(id: string, name: string): Promise<void> {
    try {
      await renameProject(id, name);
      const p = this.projects.find((x) => x.id === id);
      if (p) p.name = name;
    } catch (err) {
      this.error = err instanceof Error ? err.message : String(err);
    }
  }

  async saveSettings(next: Settings): Promise<void> {
    try {
      await updateSettings(next);
      this.settings = next;
      this.error = null;
    } catch (err) {
      this.error = err instanceof Error ? err.message : String(err);
    }
  }
}

export const projectsStore = new ProjectsStore();
