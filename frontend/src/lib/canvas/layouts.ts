// Pure layout functions for the terminal canvas. Each takes a snapshot of the
// current tiles and returns the new (x, y, width, height) per tile. No state
// is mutated here; `canvasState.applyLayout` is the only writer. Keeping
// these pure makes each strategy trivial to test and swap.

import type { TerminalTileState } from '../state/canvasState.svelte';

export type LayoutId = 'grid' | 'rows' | 'columns' | 'masonry' | 'cascade';

export interface LayoutOption {
  id: LayoutId;
  label: string;
  description: string;
}

export const LAYOUT_OPTIONS: LayoutOption[] = [
  { id: 'grid', label: 'Grid', description: 'Equal cells in a square-ish grid' },
  { id: 'rows', label: 'Rows', description: 'Single horizontal strip' },
  { id: 'columns', label: 'Columns', description: 'Single vertical stack' },
  { id: 'masonry', label: 'Masonry', description: 'Pack uneven heights into shortest column' },
  { id: 'cascade', label: 'Cascade', description: 'Staircase offset, keeps current sizes' }
];

export interface LayoutResult {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LayoutOpts {
  /** Gap between tiles in world-space pixels. */
  gap?: number;
  /** Default cell width when layouts re-size to a uniform cell (grid/rows). */
  cellWidth?: number;
  /** Default cell height when layouts re-size to a uniform cell. */
  cellHeight?: number;
  /** Cascade step in pixels. */
  cascadeStep?: number;
}

const DEFAULTS: Required<LayoutOpts> = {
  gap: 32,
  cellWidth: 640,
  cellHeight: 400,
  cascadeStep: 40
};

function resolve(opts: LayoutOpts): Required<LayoutOpts> {
  return { ...DEFAULTS, ...opts };
}

/** Apply the named layout to a tile list. Returns positions only — caller
 * mutates state. Tile order is preserved (creation order). */
export function computeLayout(
  layout: LayoutId,
  tiles: TerminalTileState[],
  opts: LayoutOpts = {}
): LayoutResult[] {
  if (tiles.length === 0) return [];
  const o = resolve(opts);
  switch (layout) {
    case 'grid':
      return gridLayout(tiles, o);
    case 'rows':
      return rowsLayout(tiles, o);
    case 'columns':
      return columnsLayout(tiles, o);
    case 'masonry':
      return masonryLayout(tiles, o);
    case 'cascade':
      return cascadeLayout(tiles, o);
  }
}

/** Square-ish grid. cols = ceil(sqrt(n)). All tiles take cellWidth × cellHeight. */
function gridLayout(tiles: TerminalTileState[], o: Required<LayoutOpts>): LayoutResult[] {
  const cols = Math.ceil(Math.sqrt(tiles.length));
  return tiles.map((t, i) => ({
    id: t.id,
    x: (i % cols) * (o.cellWidth + o.gap),
    y: Math.floor(i / cols) * (o.cellHeight + o.gap),
    width: o.cellWidth,
    height: o.cellHeight
  }));
}

/** Single horizontal row. Useful for comparing logs side-by-side. */
function rowsLayout(tiles: TerminalTileState[], o: Required<LayoutOpts>): LayoutResult[] {
  return tiles.map((t, i) => ({
    id: t.id,
    x: i * (o.cellWidth + o.gap),
    y: 0,
    width: o.cellWidth,
    height: o.cellHeight
  }));
}

/** Single vertical column. Mirror of rows. */
function columnsLayout(tiles: TerminalTileState[], o: Required<LayoutOpts>): LayoutResult[] {
  return tiles.map((t, i) => ({
    id: t.id,
    x: 0,
    y: i * (o.cellHeight + o.gap),
    width: o.cellWidth,
    height: o.cellHeight
  }));
}

/**
 * Greedy shelf masonry: cols of fixed width, each tile preserves its current
 * height, every new tile lands at the bottom of the shortest column. O(n*cols).
 * Indistinguishable from optimal bin-packing for small n typical here.
 */
function masonryLayout(tiles: TerminalTileState[], o: Required<LayoutOpts>): LayoutResult[] {
  const cols = Math.max(1, Math.ceil(Math.sqrt(tiles.length)));
  const colHeights = new Array<number>(cols).fill(0);
  const out: LayoutResult[] = [];
  for (const t of tiles) {
    let target = 0;
    for (let i = 1; i < cols; i++) {
      if (colHeights[i] < colHeights[target]) target = i;
    }
    out.push({
      id: t.id,
      x: target * (o.cellWidth + o.gap),
      y: colHeights[target],
      width: o.cellWidth,
      height: t.height
    });
    colHeights[target] += t.height + o.gap;
  }
  return out;
}

/** Staircase. Preserves each tile's current size. Good when the user has
 * resized individual tiles and just wants a tidy stack-up. */
function cascadeLayout(tiles: TerminalTileState[], o: Required<LayoutOpts>): LayoutResult[] {
  return tiles.map((t, i) => ({
    id: t.id,
    x: i * o.cascadeStep,
    y: i * o.cascadeStep,
    width: t.width,
    height: t.height
  }));
}
