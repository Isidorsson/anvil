<script lang="ts">
  // Settings shell: a left rail of section buttons + a right pane that
  // renders exactly one section. Section bodies live in `./sections/` so
  // this file stays a layout host rather than a kitchen sink.
  //
  // Active section persists in localStorage so reopening Settings drops
  // the user back where they were. A stale value (section since removed)
  // falls back to the first section.

  import { AlertTriangle, Settings as SettingsIcon, SlidersHorizontal, Keyboard, Info } from '@lucide/svelte';
  import type { Component } from 'svelte';
  import { projectsStore } from '../state/projectsState.svelte';
  import GeneralSection from './sections/GeneralSection.svelte';
  import KeybindingsSection from './sections/KeybindingsSection.svelte';
  import AboutSection from './sections/AboutSection.svelte';

  interface Section {
    id: 'general' | 'keybindings' | 'about';
    label: string;
    icon: Component;
    component: Component;
  }

  const SECTIONS: Section[] = [
    { id: 'general', label: 'General', icon: SlidersHorizontal, component: GeneralSection },
    { id: 'keybindings', label: 'Keybindings', icon: Keyboard, component: KeybindingsSection },
    { id: 'about', label: 'About', icon: Info, component: AboutSection }
  ];

  const STORAGE_KEY = 'anvil:settings-section';

  function loadActive(): Section['id'] {
    if (typeof localStorage === 'undefined') return SECTIONS[0].id;
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored && SECTIONS.some((s) => s.id === stored)) return stored as Section['id'];
    return SECTIONS[0].id;
  }

  let activeId = $state<Section['id']>(loadActive());

  // Persist whenever the user switches. Guarded so a server-render or SSR
  // bypass doesn't crash on `localStorage`.
  $effect(() => {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(STORAGE_KEY, activeId);
  });

  const ActiveComponent = $derived(
    SECTIONS.find((s) => s.id === activeId)?.component ?? SECTIONS[0].component
  );
</script>

<div class="flex h-full w-full bg-[#0b0f17]">
  <!--
    Left rail. Fixed width so the active-section pane has a stable layout no
    matter how the section count grows.
  -->
  <aside class="flex w-52 shrink-0 flex-col border-r border-slate-800">
    <header class="flex items-center gap-2 border-b border-slate-800 px-4 py-3 text-slate-200">
      <SettingsIcon size={14} class="text-amber-400" />
      <h1 class="text-sm font-semibold">Settings</h1>
    </header>
    <div role="tablist" aria-orientation="vertical" class="flex flex-1 flex-col gap-0.5 p-2">
      {#each SECTIONS as section (section.id)}
        {@const Icon = section.icon}
        {@const isActive = section.id === activeId}
        <button
          type="button"
          role="tab"
          aria-selected={isActive}
          aria-controls="settings-pane"
          class={[
            'flex items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs transition',
            isActive
              ? 'bg-slate-800 text-slate-100'
              : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
          ].join(' ')}
          onclick={() => (activeId = section.id)}
        >
          <Icon size={13} class={isActive ? 'text-amber-400' : 'text-slate-500'} />
          <span>{section.label}</span>
        </button>
      {/each}
    </div>
  </aside>

  <!--
    Right pane. Scrollable on its own so the left rail stays anchored when
    the keybindings list grows past one viewport.
  -->
  <div id="settings-pane" role="tabpanel" class="flex min-w-0 flex-1 flex-col overflow-hidden">
    {#if projectsStore.error}
      <div class="flex items-center gap-2 border-b border-amber-500/30 bg-amber-500/10 px-5 py-2 text-xs text-amber-200">
        <AlertTriangle size={12} />
        <span>{projectsStore.error}</span>
      </div>
    {/if}

    <div class="flex-1 overflow-y-auto">
      <div class="mx-auto w-full max-w-2xl p-5">
        <ActiveComponent />
      </div>
    </div>
  </div>
</div>
