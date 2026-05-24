// Tiny store for the command palette open/close state. Lives outside the
// component so keybinding handlers and other call sites can trigger it
// without a ref-passing dance.

import type { PaletteMode } from './sources';

class PaletteStore {
  isOpen = $state(false);
  mode = $state<PaletteMode>('all');
  /** Pre-seed the input on open. Cleared when the modal closes. */
  initialQuery = $state('');

  open(mode: PaletteMode = 'all', initialQuery = ''): void {
    this.mode = mode;
    this.initialQuery = initialQuery;
    this.isOpen = true;
  }

  close(): void {
    this.isOpen = false;
    this.initialQuery = '';
  }

  toggle(mode: PaletteMode = 'all'): void {
    if (this.isOpen) this.close();
    else this.open(mode);
  }
}

export const palette = new PaletteStore();
