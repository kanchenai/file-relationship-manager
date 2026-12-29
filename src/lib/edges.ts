/** Order a node pair so the edge is stored the same way in both directions. */
export function canonicalPair(a: number, b: number): [number, number] {
  return a <= b ? [a, b] : [b, a];
}

export function isSelfLoop(a: number, b: number): boolean {
  return a === b;
}

export function edgePairKey(a: number, b: number): string {
  const [low, high] = canonicalPair(a, b);
  return `${low}:${high}`;
}
