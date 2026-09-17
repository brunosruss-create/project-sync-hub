export function visibleRecipientIds(rows: Array<{ id: string }>): string[] {
  return rows.map((r) => r.id);
}

export function allVisibleSelected(selected: Iterable<string>, visibleIds: string[]): boolean {
  if (visibleIds.length === 0) return false;
  const set = selected instanceof Set ? selected : new Set(selected);
  return visibleIds.every((id) => set.has(id));
}

export function selectAllVisible(selected: Iterable<string>, visibleIds: string[]): Set<string> {
  const next = new Set(selected);
  for (const id of visibleIds) next.add(id);
  return next;
}

export function deselectAllVisible(selected: Iterable<string>, visibleIds: string[]): Set<string> {
  const drop = new Set(visibleIds);
  return new Set([...selected].filter((id) => !drop.has(id)));
}

export function pruneSelectionToVisible(selected: Iterable<string>, visibleIds: string[]): Set<string> {
  const keep = new Set(visibleIds);
  return new Set([...selected].filter((id) => keep.has(id)));
}

export function toggleRecipientId(selected: Iterable<string>, id: string): Set<string> {
  const next = new Set(selected);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}
