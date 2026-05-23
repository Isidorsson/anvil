<script lang="ts">
  import {
    Code2,
    FolderOpen,
    TerminalSquare,
    Trash2,
    Pencil,
    Check,
    X,
    Copy,
    Globe,
    SlidersHorizontal,
    Play,
    GripVertical,
    Terminal,
    Pin,
    PinOff
  } from '@lucide/svelte';
  import { openInEditor, revealInExplorer, openProjectURL, type Project } from '../ipc/wails';
  import { projectsStore } from '../state/projectsState.svelte';
  import { openTerminalForProject, runCommandForProject } from '../canvas/canvasOps.svelte';
  import Tooltip from '../ui/Tooltip.svelte';
  import { toast } from '../ui/toast';
  import EditProjectDialog from './EditProjectDialog.svelte';

  interface Props {
    project: Project;
    dragging?: boolean;
    dropEdge?: 'before' | 'after' | null;
    onDragStart?: (e: DragEvent) => void;
    onDragOver?: (e: DragEvent) => void;
    onDragLeave?: (e: DragEvent) => void;
    onDrop?: (e: DragEvent) => void;
    onDragEnd?: (e: DragEvent) => void;
  }

  let {
    project,
    dragging = false,
    dropEdge = null,
    onDragStart,
    onDragOver,
    onDragLeave,
    onDrop,
    onDragEnd
  }: Props = $props();

  // Treat absence of an onDragStart callback as "reorder disabled" (set by
  // ProjectsView while a filter is active — the partial view makes the drop
  // position ambiguous). When disabled, hide the grip + refuse to arm a drag.
  const reorderable = $derived(onDragStart !== undefined);

  let editingName = $state(false);
  let draftName = $state('');
  let editDialogOpen = $state(false);
  let copied = $state(false);
  let busy = $state<string | null>(null);
  let dragArmed = $state(false);

  // The first saved command is treated as the "primary" — surfaced in the
  // featured bar with one-tap run. Falls back to a hint when none is set.
  const primaryCommand = $derived(project.commands?.[0] ?? null);

  // True when this card is the pinned cwd target for sidebar-spawned terminals.
  const isActive = $derived(projectsStore.settings.activeProjectId === project.id);

  function togglePin() {
    void projectsStore.setActiveProject(isActive ? null : project.id);
    toast.success(isActive ? 'Unpinned' : 'Pinned', project.name);
  }

  function startRename() {
    draftName = project.name;
    editingName = true;
  }

  async function saveRename() {
    const next = draftName.trim();
    editingName = false;
    if (!next || next === project.name) return;
    await projectsStore.rename(project.id, next);
    if (!projectsStore.error) toast.success('Renamed', next);
  }

  async function runAction(key: string, fn: () => Promise<void>, errLabel: string) {
    busy = key;
    try {
      await fn();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      projectsStore.error = msg;
      toast.error(errLabel, msg);
    } finally {
      busy = null;
    }
  }

  function doOpenEditor() {
    return runAction('editor', () => openInEditor(project.id), 'Could not open editor');
  }
  function doOpenTerminal() {
    void projectsStore.setActiveProject(project.id);
    return runAction(
      'terminal',
      () => openTerminalForProject(project),
      'Could not open terminal'
    );
  }
  function doReveal() {
    return runAction('reveal', () => revealInExplorer(project.id), 'Could not reveal folder');
  }
  function doOpenURL() {
    return runAction('url', () => openProjectURL(project.id), 'Could not open URL');
  }
  async function doCopy() {
    try {
      await navigator.clipboard.writeText(project.path);
      copied = true;
      toast.success('Path copied');
      setTimeout(() => (copied = false), 1200);
    } catch (err) {
      toast.error('Copy failed', err instanceof Error ? err.message : String(err));
    }
  }
  function runCommand(label: string, cmd: string) {
    void projectsStore.setActiveProject(project.id);
    toast.info(`Running ${label}`, cmd);
    return runAction(
      `cmd:${cmd}`,
      () => runCommandForProject(project, cmd),
      `Could not run ${label}`
    );
  }
  async function doRemove() {
    const name = project.name;
    await projectsStore.remove(project.id);
    if (!projectsStore.error) toast.success('Removed', name);
  }

  function handleDragStart(e: DragEvent) {
    if (!dragArmed) {
      e.preventDefault();
      return;
    }
    onDragStart?.(e);
  }
  function handleDragEnd(e: DragEvent) {
    dragArmed = false;
    onDragEnd?.(e);
  }
</script>

<div
  role="listitem"
  aria-label={project.name}
  class="group relative flex flex-col gap-2 rounded-xl border bg-[#0d1117] p-3 transition {isActive
    ? 'border-emerald-500/60 shadow-lg shadow-emerald-500/10'
    : 'border-slate-700/60 hover:border-slate-600'}"
  class:opacity-40={dragging}
  class:before:absolute={dropEdge}
  class:before:-left-1.5={dropEdge === 'before'}
  class:before:-right-1.5={dropEdge === 'after'}
  class:before:top-0={dropEdge}
  class:before:bottom-0={dropEdge}
  class:before:w-0.5={dropEdge}
  class:before:rounded={dropEdge}
  class:before:bg-blue-500={dropEdge}
  draggable={dragArmed}
  ondragstart={handleDragStart}
  ondragover={(e) => onDragOver?.(e)}
  ondragleave={(e) => onDragLeave?.(e)}
  ondrop={(e) => onDrop?.(e)}
  ondragend={handleDragEnd}
>
  <!-- title row: grip + name + 3 header actions -->
  <div class="flex items-center gap-1.5">
    {#if reorderable}
      <Tooltip label="Drag to reorder">
        {#snippet trigger(props)}
          <button
            {...props}
            type="button"
            aria-label="Drag to reorder"
            class="-ml-1 cursor-grab touch-none rounded p-0.5 text-slate-600 opacity-0 transition hover:bg-slate-800 hover:text-slate-300 group-hover:opacity-100 active:cursor-grabbing"
            onmousedown={() => (dragArmed = true)}
            onmouseup={() => (dragArmed = false)}
            onmouseleave={() => (dragArmed = false)}
          >
            <GripVertical size={12} />
          </button>
        {/snippet}
      </Tooltip>
    {/if}

    {#if editingName}
      <input
        type="text"
        bind:value={draftName}
        class="flex-1 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
        onkeydown={(e) => {
          if (e.key === 'Enter') saveRename();
          if (e.key === 'Escape') (editingName = false);
        }}
      />
      <button class="rounded p-0.5 text-emerald-400 hover:bg-slate-800" onclick={saveRename}>
        <Check size={12} />
      </button>
      <button class="rounded p-0.5 text-slate-500 hover:bg-slate-800" onclick={() => (editingName = false)}>
        <X size={12} />
      </button>
    {:else}
      <h3 class="flex-1 truncate text-sm font-semibold text-slate-100" title={project.path}>
        {project.name}
        {#if isActive}
          <span class="ml-1 align-middle text-[10px] font-normal text-emerald-400">● active</span>
        {/if}
      </h3>
      <div class="flex shrink-0 items-center gap-0.5 opacity-60 transition group-hover:opacity-100">
        <Tooltip label={isActive ? 'Unpin as new-terminal target' : 'Pin as new-terminal target'}>
          {#snippet trigger(props)}
            <button
              {...props}
              class="rounded p-1 hover:bg-slate-800"
              class:text-emerald-400={isActive}
              class:hover:text-emerald-300={isActive}
              class:text-slate-400={!isActive}
              class:hover:text-slate-100={!isActive}
              onclick={togglePin}
              aria-label={isActive ? 'Unpin' : 'Pin'}
              aria-pressed={isActive}
            >
              {#if isActive}
                <PinOff size={12} />
              {:else}
                <Pin size={12} />
              {/if}
            </button>
          {/snippet}
        </Tooltip>
        <Tooltip label="URL + commands">
          {#snippet trigger(props)}
            <button
              {...props}
              class="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              onclick={() => (editDialogOpen = true)}
            >
              <SlidersHorizontal size={12} />
            </button>
          {/snippet}
        </Tooltip>
        <Tooltip label="Rename">
          {#snippet trigger(props)}
            <button
              {...props}
              class="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              onclick={startRename}
            >
              <Pencil size={12} />
            </button>
          {/snippet}
        </Tooltip>
        <Tooltip label="Remove from list">
          {#snippet trigger(props)}
            <button
              {...props}
              class="rounded p-1 text-slate-400 hover:bg-red-500/20 hover:text-red-300"
              onclick={doRemove}
            >
              <Trash2 size={12} />
            </button>
          {/snippet}
        </Tooltip>
      </div>
    {/if}
  </div>

  <!-- featured command bar -->
  <div
    class="flex items-center gap-2 rounded-lg border border-slate-700/70 bg-[#070a10] px-2.5 py-1.5"
  >
    {#if primaryCommand}
      <Terminal size={11} class="shrink-0 text-emerald-400/70" />
      <button
        class="flex-1 truncate text-left font-mono text-[11px] text-slate-300 hover:text-emerald-200 disabled:opacity-40"
        title={primaryCommand.cmd}
        onclick={() => runCommand(primaryCommand.label, primaryCommand.cmd)}
        disabled={busy === `cmd:${primaryCommand.cmd}`}
      >
        <span class="text-slate-600">$</span>
        {primaryCommand.label}
      </button>
      <Tooltip label="Run">
        {#snippet trigger(props)}
          <button
            {...props}
            class="rounded p-1 text-emerald-400 hover:bg-emerald-500/10 disabled:opacity-40"
            onclick={() => runCommand(primaryCommand.label, primaryCommand.cmd)}
            disabled={busy === `cmd:${primaryCommand.cmd}`}
          >
            <Play size={11} />
          </button>
        {/snippet}
      </Tooltip>
      <Tooltip label="Edit commands">
        {#snippet trigger(props)}
          <button
            {...props}
            class="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            onclick={() => (editDialogOpen = true)}
          >
            <Pencil size={11} />
          </button>
        {/snippet}
      </Tooltip>
    {:else}
      <Terminal size={11} class="shrink-0 text-slate-600" />
      <button
        class="flex-1 truncate text-left font-mono text-[11px] text-slate-600 hover:text-slate-400"
        onclick={() => (editDialogOpen = true)}
      >
        <span class="text-slate-700">$</span> add a command…
      </button>
      <button
        class="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-slate-200"
        onclick={() => (editDialogOpen = true)}
        aria-label="Add command"
      >
        <Pencil size={11} />
      </button>
    {/if}
  </div>

  <!-- icon action row -->
  <div class="flex items-center gap-1.5">
    <Tooltip label="Open in editor">
      {#snippet trigger(props)}
        <button
          {...props}
          class="flex h-7 w-7 items-center justify-center rounded-md border border-slate-700/70 bg-slate-800/40 text-slate-300 hover:border-blue-500/50 hover:bg-blue-500/10 hover:text-blue-200 disabled:opacity-40"
          onclick={doOpenEditor}
          disabled={busy === 'editor'}
        >
          <Code2 size={13} />
        </button>
      {/snippet}
    </Tooltip>
    <Tooltip label="Terminal in this folder">
      {#snippet trigger(props)}
        <button
          {...props}
          class="flex h-7 w-7 items-center justify-center rounded-md border border-slate-700/70 bg-slate-800/40 text-slate-300 hover:border-emerald-500/50 hover:bg-emerald-500/10 hover:text-emerald-200 disabled:opacity-40"
          onclick={doOpenTerminal}
          disabled={busy === 'terminal'}
        >
          <TerminalSquare size={13} />
        </button>
      {/snippet}
    </Tooltip>
    <Tooltip label="Reveal in file manager">
      {#snippet trigger(props)}
        <button
          {...props}
          class="flex h-7 w-7 items-center justify-center rounded-md border border-slate-700/70 bg-slate-800/40 text-slate-300 hover:border-amber-500/50 hover:bg-amber-500/10 hover:text-amber-200"
          onclick={doReveal}
        >
          <FolderOpen size={13} />
        </button>
      {/snippet}
    </Tooltip>
    <Tooltip label={copied ? 'Copied' : 'Copy path'}>
      {#snippet trigger(props)}
        <button
          {...props}
          class="flex h-7 w-7 items-center justify-center rounded-md border border-slate-700/70 bg-slate-800/40 text-slate-300 hover:border-slate-500 hover:bg-slate-700 hover:text-slate-100"
          onclick={doCopy}
        >
          {#if copied}
            <Check size={13} class="text-emerald-400" />
          {:else}
            <Copy size={13} />
          {/if}
        </button>
      {/snippet}
    </Tooltip>
    {#if project.url}
      <Tooltip label="Open {project.url}">
        {#snippet trigger(props)}
          <button
            {...props}
            class="flex h-7 w-7 items-center justify-center rounded-md border border-slate-700/70 bg-slate-800/40 text-slate-300 hover:border-sky-500/50 hover:bg-sky-500/10 hover:text-sky-200 disabled:opacity-40"
            onclick={doOpenURL}
            disabled={busy === 'url'}
          >
            <Globe size={13} />
          </button>
        {/snippet}
      </Tooltip>
    {/if}

    <!-- secondary saved-command chips (skip the primary, already in featured bar) -->
    {#if project.commands && project.commands.length > 1}
      <div class="ml-auto flex items-center gap-1">
        {#each project.commands.slice(1) as cmd (cmd.id)}
          <Tooltip label="{cmd.label} — {cmd.cmd}">
            {#snippet trigger(props)}
              <button
                {...props}
                class="flex h-7 items-center gap-1 rounded-md border border-slate-700/70 bg-slate-800/40 px-1.5 text-[10px] text-slate-300 hover:border-emerald-500/50 hover:bg-emerald-500/10 hover:text-emerald-200 disabled:opacity-40"
                onclick={() => runCommand(cmd.label, cmd.cmd)}
                disabled={busy === `cmd:${cmd.cmd}`}
              >
                <Play size={9} />
                {cmd.label}
              </button>
            {/snippet}
          </Tooltip>
        {/each}
      </div>
    {/if}
  </div>
</div>

{#if editDialogOpen}
  <EditProjectDialog {project} onClose={() => (editDialogOpen = false)} />
{/if}
