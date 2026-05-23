<script lang="ts">
  import { Tooltip as T } from 'bits-ui';
  import type { Snippet } from 'svelte';

  type Side = 'top' | 'right' | 'bottom' | 'left';

  interface Props {
    label: string;
    side?: Side;
    /** Optional override of the global Provider delay (ms). */
    delayMs?: number;
    /**
     * Snippet that receives the trigger props (event handlers + aria attrs).
     * Spread them onto your existing button/element to avoid nested buttons.
     */
    trigger: Snippet<[Record<string, unknown>]>;
  }

  let { label, side = 'top', delayMs, trigger }: Props = $props();
</script>

<T.Root delayDuration={delayMs}>
  <T.Trigger>
    {#snippet child({ props })}
      {@render trigger(props)}
    {/snippet}
  </T.Trigger>
  <T.Portal>
    <T.Content
      {side}
      sideOffset={6}
      class="z-[300] select-none rounded border border-slate-700 bg-[#0d1117]/95 px-2 py-1 text-[11px] text-slate-100 shadow-lg backdrop-blur-sm"
    >
      {label}
      <T.Arrow class="text-slate-700" />
    </T.Content>
  </T.Portal>
</T.Root>
