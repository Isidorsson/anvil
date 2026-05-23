<script lang="ts">
  import { canvas } from '../state/canvasState.svelte';
  import { Plus, TerminalSquare, Anvil, X, Trash2 } from '@lucide/svelte';

  interface Props {
    onFocus: (id: string) => void;
    onSpawn: () => void;
  }

  let { onFocus, onSpawn }: Props = $props();

  function closeOne(id: string, e: MouseEvent) {
    // Prevent the row's focus click from firing on the dying tile.
    e.stopPropagation();
    canvas.removeTerminal(id);
  }

  function closeAll() {
    canvas.removeAll();
  }
</script>

<aside class="flex h-full w-60 shrink-0 flex-col border-r border-slate-800 bg-[#0a0e16]">
  <header class="flex items-center justify-between px-3 py-2.5 text-slate-400">
    <div class="flex items-center gap-2 text-sm font-semibold tracking-wide text-slate-200">
      <Anvil size={16} class="text-amber-400" />
      Anvil
    </div>
    <div class="flex items-center gap-1">
      <button
        class="flex items-center rounded p-1 text-slate-400 hover:bg-red-500/20 hover:text-red-300 disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-slate-400"
        title="Close all terminals"
        disabled={canvas.list.length === 0}
        onclick={closeAll}
      >
        <Trash2 size={13} />
      </button>
      <button
        class="flex items-center gap-1 rounded bg-slate-700/60 px-2 py-0.5 text-xs text-slate-200 hover:bg-slate-600"
        title="Spawn terminal at viewport center"
        onclick={onSpawn}
      >
        <Plus size={12} />
        new
      </button>
    </div>
  </header>

  <ul class="flex-1 overflow-y-auto border-t border-slate-800/80">
    {#each canvas.list as tile (tile.id)}
      <li
        class="group flex w-full items-center border-l-2 hover:bg-slate-800/60"
        class:border-blue-400={canvas.selectedId === tile.id}
        class:border-transparent={canvas.selectedId !== tile.id}
      >
        <button
          class="flex flex-1 items-center gap-2 px-3 py-1.5 text-left text-sm text-slate-300"
          onclick={() => onFocus(tile.id)}
        >
          <TerminalSquare size={14} class="shrink-0 text-slate-500" />
          <span class="flex-1 truncate">{tile.name}</span>
          <span class="ml-1 truncate text-[10px] text-slate-500">
            {tile.shell.split(/[\\/]/).pop()}
          </span>
        </button>
        <button
          class="mr-1 flex items-center rounded p-1 text-slate-500 opacity-0 hover:bg-red-500/20 hover:text-red-300 group-hover:opacity-100"
          title="Close terminal"
          onclick={(e) => closeOne(tile.id, e)}
        >
          <X size={12} />
        </button>
      </li>
    {/each}
    {#if canvas.list.length === 0}
      <li class="px-3 py-4 text-xs text-slate-600">
        Right-click the canvas to spawn a terminal.
      </li>
    {/if}
  </ul>

  <footer class="border-t border-slate-800 px-3 py-2 text-[10px] uppercase tracking-wider text-slate-600">
    v0.1 · {canvas.list.length} live
  </footer>
</aside>
