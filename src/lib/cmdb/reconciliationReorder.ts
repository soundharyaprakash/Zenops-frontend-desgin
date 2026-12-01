export interface SortableChipMeta {
  status?: "Healthy" | "Failed" | "Late" | "Paused" | "Unknown";
  description?: string;
}

export interface SortableChipItem {
  id: string;
  label: string;
  meta?: SortableChipMeta;
}

/**
 * Pure reorder helper compatible with @dnd-kit/sortable arrayMove semantics.
 * Returns a new array with items reordered from activeId position to overId position.
 */
export function reorderChipItems(
  items: SortableChipItem[],
  activeId: string,
  overId: string
): SortableChipItem[] {
  if (activeId === overId) return items;
  const oldIndex = items.findIndex((item) => item.id === activeId);
  const newIndex = items.findIndex((item) => item.id === overId);
  if (oldIndex === -1 || newIndex === -1) return items;

  const next = [...items];
  const [moved] = next.splice(oldIndex, 1);
  next.splice(newIndex, 0, moved);
  return next;
}

/**
 * Moves a chip by a relative index delta (used by keyboard arrow navigation / unit tests).
 * Respects disabled state (returns original items unchanged when disabled is true).
 */
export function moveChipByOffset(
  items: SortableChipItem[],
  index: number,
  delta: number,
  disabled = false
): SortableChipItem[] {
  if (disabled) return items;
  if (index < 0 || index >= items.length) return items;
  const targetIndex = index + delta;
  if (targetIndex < 0 || targetIndex >= items.length || targetIndex === index) {
    return items;
  }

  const next = [...items];
  const [moved] = next.splice(index, 1);
  next.splice(targetIndex, 0, moved);
  return next;
}

/**
 * Computes 1-based rank metadata for display & screen-reader announcements.
 */
export function getRankedChipItems(
  items: SortableChipItem[]
): Array<SortableChipItem & { rank: number }> {
  return items.map((item, idx) => ({
    ...item,
    rank: idx + 1,
  }));
}

/**
 * Formats an identification key or source priority array for immutable audit trail diffs.
 */
export function formatRuleOrderSummary(
  values: string[],
  variant: "key" | "source"
): string {
  if (!values || values.length === 0) return "(none)";
  const separator = variant === "key" ? " -> " : " > ";
  return values.map((v, i) => `${i + 1}. ${v}`).join(separator);
}

/**
 * Checks whether draft identification keys or source priority differ from saved rule state.
 */
export function isRuleOrderDirty(
  saved: { identifierAttributes: string[]; sourcePriority: string[] },
  draft?: { identifierAttributes: string[]; sourcePriority: string[] }
): boolean {
  if (!draft) return false;
  if (saved.identifierAttributes.length !== draft.identifierAttributes.length) return true;
  if (saved.sourcePriority.length !== draft.sourcePriority.length) return true;

  for (let i = 0; i < saved.identifierAttributes.length; i++) {
    if (saved.identifierAttributes[i] !== draft.identifierAttributes[i]) return true;
  }
  for (let i = 0; i < saved.sourcePriority.length; i++) {
    if (saved.sourcePriority[i] !== draft.sourcePriority[i]) return true;
  }
  return false;
}
