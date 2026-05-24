<script lang="ts">
  // Single-row keybinding editor. Renders the current binding as a button; on
  // click, enters capture mode where the next non-modifier keydown is recorded.
  // Escape during capture cancels (returns to whatever was set before). The
  // "reset" / "clear" affordances let the user roll back to the registry
  // default or explicitly unbind.

  import { RotateCcw, X, Keyboard } from '@lucide/svelte';
  import Tooltip from '../ui/Tooltip.svelte';
  import { displaySpec, formatSpec, parseSpec, specFromEvent, type KeySpec } from './specs';
  import { keybindings } from './store.svelte';
  import { getAction } from './registry';

  interface Props {
    actionId: string;
  }

  let { actionId }: Props = $props();

  const action = $derived(getAction(actionId));
  const currentString = $derived(keybindings.effectiveString(actionId));
  const currentSpec = $derived(currentString ? parseSpec(currentString) : null);
  const isDefault = $derived(currentString === (action?.defaultBinding ?? ''));

  let capturing = $state(false);
  let conflict = $state<string | null>(null);

  function startCapture() {
    capturing = true;
    conflict = null;
  }

  function onKeydown(e: KeyboardEvent) {
    if (!capturing) return;
    // Allow Escape to abort capture without rebinding. The Escape *action*
    // itself can still be assigned via the next keydown if the user really
    // wants it — they just have to enter capture again and chord Shift+Esc or
    // accept that capture has no abort affordance for that one.
    if (e.key === 'Escape' && !e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      capturing = false;
      return;
    }
    const spec = specFromEvent(e);
    if (!spec) return;
    e.preventDefault();
    e.stopPropagation();
    const c = keybindings.conflictingAction(actionId, spec);
    if (c) {
      conflict = c.label;
      // Still accept the rebind; persist it and let the user resolve the
      // conflict by editing the other action. Hard-blocking would be more
      // annoying than the warning.
    }
    void keybindings.setOverride(actionId, formatSpec(spec));
    capturing = false;
  }

  function clear() {
    void keybindings.setOverride(actionId, '');
    conflict = null;
  }

  function reset() {
    void keybindings.resetOne(actionId);
    conflict = null;
  }
</script>

<div class="flex items-center gap-1.5">
  <Tooltip label={capturing ? 'Press the new shortcut, or Esc to cancel' : 'Click to change'}>
    {#snippet trigger(props)}
      <button
        {...props}
        type="button"
        class={[
          'flex min-w-[10rem] items-center gap-1.5 rounded border px-2 py-1 font-mono text-[11px] transition',
          capturing
            ? 'border-blue-500 bg-blue-500/10 text-blue-200'
            : currentSpec
              ? 'border-slate-700 bg-slate-900 text-slate-100 hover:border-slate-600'
              : 'border-slate-700 bg-slate-900 text-slate-500 hover:border-slate-600'
        ].join(' ')}
        onclick={startCapture}
        onkeydown={onKeydown}
      >
        <Keyboard size={11} class="shrink-0 opacity-70" />
        {#if capturing}
          <span>Press any key…</span>
        {:else if currentSpec}
          <span>{displaySpec(currentSpec)}</span>
        {:else}
          <span class="italic">Unbound</span>
        {/if}
      </button>
    {/snippet}
  </Tooltip>

  {#if !isDefault}
    <Tooltip label="Reset to default">
      {#snippet trigger(props)}
        <button
          {...props}
          type="button"
          class="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-slate-200"
          onclick={reset}
          aria-label="Reset to default"
        >
          <RotateCcw size={11} />
        </button>
      {/snippet}
    </Tooltip>
  {/if}

  {#if currentSpec}
    <Tooltip label="Clear (unbind)">
      {#snippet trigger(props)}
        <button
          {...props}
          type="button"
          class="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-slate-200"
          onclick={clear}
          aria-label="Clear binding"
        >
          <X size={11} />
        </button>
      {/snippet}
    </Tooltip>
  {/if}

  {#if conflict}
    <span class="text-[10px] text-amber-300" title="Also assigned to {conflict}">
      ⚠ shared with {conflict}
    </span>
  {/if}
</div>
