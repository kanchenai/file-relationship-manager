import type { NodeRecord } from './types';

export function normalizeQuery(query: string): string {
  return query.trim().toLowerCase();
}

export function textMatchesQuery(text: string, query: string): boolean {
  const normalized = normalizeQuery(query);
  if (!normalized) return false;
  return text.toLowerCase().includes(normalized);
}

/** A node matches when its name, short description, or text content contains the query. */
export function nodeMatchesQuery(
  node: Pick<NodeRecord, 'name' | 'description' | 'content'>,
  query: string,
): boolean {
  const normalized = normalizeQuery(query);
  if (!normalized) return false;
  return (
    node.name.toLowerCase().includes(normalized) ||
    node.description.toLowerCase().includes(normalized) ||
    node.content.toLowerCase().includes(normalized)
  );
}
