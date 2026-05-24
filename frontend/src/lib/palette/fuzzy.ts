// Tiny subsequence fuzzy matcher. Returns null when the query can't be
// embedded in the target; otherwise returns a score (higher is better) that
// the palette uses to rank results. Not the strongest matcher on the planet —
// just enough that "ogp" finds "open git project" without pulling in fzf.

export function fuzzyScore(query: string, target: string): number | null {
  if (!query) return 0;
  const q = query.toLowerCase();
  const t = target.toLowerCase();
  let qi = 0;
  let ti = 0;
  let score = 0;
  let consec = 0;
  let firstMatchAt = -1;
  while (qi < q.length && ti < t.length) {
    if (q[qi] === t[ti]) {
      if (firstMatchAt < 0) firstMatchAt = ti;
      score += 1 + consec;
      // Word-boundary bonus: matches at the start of a word are far more
      // intentional than mid-word matches, so weight them heavily.
      const prev = t[ti - 1];
      if (ti === 0 || prev === ' ' || prev === '-' || prev === '_' || prev === '.' || prev === '/') {
        score += 3;
      }
      consec += 1;
      qi++;
    } else {
      consec = 0;
    }
    ti++;
  }
  if (qi < q.length) return null;
  // Penalise late first-match + long targets so "code" prefers "VS Code" over
  // "Some thing with code in the middle and lots of trailing text".
  return score - firstMatchAt * 0.1 - t.length * 0.01;
}

/** Score against the first non-null of several haystacks. Use for items with
 * label + detail + keywords: the highest field wins. */
export function fuzzyScoreMulti(query: string, ...haystacks: string[]): number | null {
  let best: number | null = null;
  for (const h of haystacks) {
    if (!h) continue;
    const s = fuzzyScore(query, h);
    if (s === null) continue;
    if (best === null || s > best) best = s;
  }
  return best;
}
