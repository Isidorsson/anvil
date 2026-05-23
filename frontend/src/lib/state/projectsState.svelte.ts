// Single source of truth for the registered project list and global settings.
// Loaded lazily on first access — the Wails bindings may not exist on the very
// first dev run, so we swallow that and surface an empty list to the UI.

import {
  listProjects,
  addProject,
  removeProject,
  renameProject,
  reorderProjects,
  getSettings,
  updateSettings,
  setProjectURL,
  setProjectCommands,
  type Project,
  type ProjectCommand,
  type Settings
} from '../ipc/wails';
import { tabs } from './tabsState.svelte';
import { projectCanvasId } from './canvasState.svelte';

class ProjectsStore {
  projects = $state<Project[]>([]);
  settings = $state<Settings>({ editorCommand: 'code', defaultShell: '' });
  loaded = $state(false);
  /** Last load/save error, surfaced inline in the Projects/Settings UI. */
  error = $state<string | null>(null);

  async load(): Promise<void> {
    try {
      const [p, s] = await Promise.all([listProjects(), getSettings()]);
      this.projects = p ?? [];
      this.settings = s ?? { editorCommand: 'code', defaultShell: '' };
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

  /** Add many paths sequentially (drag-drop). Returns counts so the UI can
   * surface "added N, skipped M". Errors are collapsed into a single banner
   * with the first failure message + total skip count. */
  async addMany(
    paths: string[]
  ): Promise<{ added: number; skipped: number; firstError: string | null }> {
    let added = 0;
    let skipped = 0;
    let firstError: string | null = null;
    for (const path of paths) {
      try {
        const p = await addProject('', path);
        this.projects = [...this.projects, p];
        added++;
      } catch (err) {
        skipped++;
        if (!firstError) firstError = err instanceof Error ? err.message : String(err);
      }
    }
    if (firstError && skipped > 0) {
      this.error =
        skipped === 1
          ? firstError
          : `${firstError} (and ${skipped - 1} more skipped)`;
    } else if (added > 0) {
      this.error = null;
    }
    return { added, skipped, firstError };
  }

  async remove(id: string): Promise<void> {
    try {
      await removeProject(id);
      this.projects = this.projects.filter((p) => p.id !== id);
      // Backend clears the activeProjectId on remove; mirror that locally so
      // the UI doesn't keep showing a pin on a now-deleted project.
      if (this.settings.activeProjectId === id) {
        this.settings = { ...this.settings, activeProjectId: '' };
      }
      // Tear down the project's canvas tab if open — its terminals belong to
      // a project that no longer exists, so the workspace would be orphaned.
      const canvasId = projectCanvasId(id);
      tabs.close(canvasId);
      // Also forget any reopen-history entry so Ctrl+Shift+T cannot bring back
      // a tab whose project no longer exists.
      tabs.forgetClosed(canvasId);
    } catch (err) {
      this.error = err instanceof Error ? err.message : String(err);
    }
  }

  async rename(id: string, name: string): Promise<void> {
    try {
      await renameProject(id, name);
      const p = this.projects.find((x) => x.id === id);
      if (p) p.name = name;
      // Keep the project's canvas tab title in sync. No-op if the tab is not
      // open. Mutating the tab object in place fires Svelte reactivity via
      // the deep $state proxy.
      const tab = tabs.tabs.find((t) => t.id === projectCanvasId(id));
      if (tab) tab.title = name;
    } catch (err) {
      this.error = err instanceof Error ? err.message : String(err);
    }
  }

  /** Reorder the project list. Optimistic: applies locally first, then
   * persists. On failure, the snapshot is restored and the error surfaced. */
  async reorder(ids: string[]): Promise<void> {
    const prev = this.projects;
    const byID = new Map(prev.map((p) => [p.id, p] as const));
    const next: Project[] = [];
    const seen = new Set<string>();
    for (const id of ids) {
      const p = byID.get(id);
      if (p && !seen.has(id)) {
        next.push(p);
        seen.add(id);
      }
    }
    for (const p of prev) if (!seen.has(p.id)) next.push(p);
    this.projects = next;
    try {
      await reorderProjects(next.map((p) => p.id));
      this.error = null;
    } catch (err) {
      this.projects = prev;
      this.error = err instanceof Error ? err.message : String(err);
    }
  }

  async setURL(id: string, url: string): Promise<void> {
    try {
      await setProjectURL(id, url);
      const p = this.projects.find((x) => x.id === id);
      if (p) p.url = url;
      this.error = null;
    } catch (err) {
      this.error = err instanceof Error ? err.message : String(err);
    }
  }

  async setCommands(id: string, cmds: ProjectCommand[]): Promise<void> {
    try {
      await setProjectCommands(id, cmds);
      const p = this.projects.find((x) => x.id === id);
      if (p) p.commands = cmds;
      this.error = null;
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

  /** The project currently flagged as the new-terminal cwd target, or null. */
  get activeProject(): Project | null {
    const id = this.settings.activeProjectId;
    if (!id) return null;
    return this.projects.find((p) => p.id === id) ?? null;
  }

  /** Pin a project as the spawn target. Pass null to clear. Optimistic write —
   * UI updates immediately, persists in the background. */
  async setActiveProject(id: string | null): Promise<void> {
    const next: Settings = { ...this.settings, activeProjectId: id ?? '' };
    const prev = this.settings;
    this.settings = next;
    try {
      await updateSettings(next);
      this.error = null;
    } catch (err) {
      this.settings = prev;
      this.error = err instanceof Error ? err.message : String(err);
    }
  }
}

export const projectsStore = new ProjectsStore();
