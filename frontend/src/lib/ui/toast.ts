// Thin wrapper over svelte-sonner so the call sites stay simple and the
// styling stays consistent. Sonner's own API is already minimal, but routing
// through here means swapping the toast lib later is a one-file change.

import { toast as sonner } from 'svelte-sonner';

const SHORT = 2500;
const LONG = 5000;

export const toast = {
  success(message: string, description?: string): void {
    sonner.success(message, { description, duration: SHORT });
  },
  error(message: string, description?: string): void {
    sonner.error(message, { description, duration: LONG });
  },
  info(message: string, description?: string): void {
    sonner(message, { description, duration: SHORT });
  },
  loading(message: string): string | number {
    return sonner.loading(message);
  },
  dismiss(id: string | number): void {
    sonner.dismiss(id);
  }
};
