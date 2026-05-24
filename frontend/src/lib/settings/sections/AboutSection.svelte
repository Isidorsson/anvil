<script lang="ts">
  // Static metadata pane. No interactive controls today; here so users have
  // an obvious place to land when looking for "version" or "where do my
  // projects live on disk".

  import { Anvil, ExternalLink, Info } from '@lucide/svelte';

  // Bumped manually per release. Surfaced on the sidebar footer too — keep
  // both in sync until we wire a build-time constant.
  const VERSION = '0.1';

  const LINKS = [
    {
      href: 'https://github.com/wailsapp/wails',
      label: 'Wails (desktop runtime)'
    },
    {
      href: 'https://github.com/xtermjs/xterm.js',
      label: 'xterm.js (terminal emulator)'
    },
    {
      href: 'https://svelte.dev',
      label: 'Svelte 5 (UI framework)'
    }
  ];

  function open(url: string) {
    // Wails' BrowserOpenURL would be nicer, but window.open works inside the
    // webview and routes to the OS browser for http(s) — good enough for an
    // About panel that doesn't get hit often.
    window.open(url, '_blank', 'noopener,noreferrer');
  }
</script>

<div class="space-y-5">
  <h2 class="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
    <Info size={12} /> About
  </h2>

  <div class="flex items-center gap-3 rounded-lg border border-slate-800 bg-[#0d1117]/60 p-4">
    <div class="flex h-10 w-10 items-center justify-center rounded-md bg-amber-500/10 text-amber-400">
      <Anvil size={20} />
    </div>
    <div class="min-w-0 flex-1">
      <div class="text-sm font-semibold text-slate-100">Anvil</div>
      <div class="text-[11px] text-slate-500">
        Infinite-canvas terminal workspace · v{VERSION}
      </div>
    </div>
  </div>

  <section>
    <h3 class="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
      Built on
    </h3>
    <ul class="space-y-1">
      {#each LINKS as link (link.href)}
        <li>
          <button
            type="button"
            class="flex w-full items-center justify-between rounded border border-slate-800 bg-slate-900/40 px-3 py-1.5 text-xs text-slate-300 hover:border-slate-700 hover:bg-slate-800"
            onclick={() => open(link.href)}
          >
            <span class="min-w-0 flex-1 truncate text-left">{link.label}</span>
            <ExternalLink size={11} class="shrink-0 text-slate-500" />
          </button>
        </li>
      {/each}
    </ul>
  </section>

  <section>
    <h3 class="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
      Storage
    </h3>
    <p class="text-xs text-slate-400">
      Projects and settings live in your OS config directory under
      <span class="rounded bg-slate-900 px-1 font-mono text-slate-300">anvil/</span>
      &mdash; that's
      <span class="rounded bg-slate-900 px-1 font-mono text-slate-300">%APPDATA%\anvil</span>
      on Windows,
      <span class="rounded bg-slate-900 px-1 font-mono text-slate-300">~/Library/Application Support/anvil</span>
      on macOS, and
      <span class="rounded bg-slate-900 px-1 font-mono text-slate-300">~/.config/anvil</span>
      on Linux.
    </p>
  </section>
</div>
