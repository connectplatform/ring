/**
 * Desktop Admin supermenu column packer.
 *
 * CSS grid stretch makes every card in a row as tall as the tallest section.
 * These weights mirror the rendered rows (section chrome, h-9 leaves, headings,
 * and the gap-3 between stacked cards) so each next group drops into the
 * shortest column instead of opening a new stretched row.
 */

type HeightEntry = { kind: string }

/** Title block + p-3, in px. */
const SECTION_CHROME = 48
/** LeafLink h-9 plus the space-y-0.5 gap. */
const LEAF_ROW = 38
/** In-section heading (mt-2 / pt-1 / 11px line). */
const HEADING_ROW = 28
/** First heading has no extra top margin. */
const HEADING_FIRST = 20
/** gap-3 between cards stacked in one column. */
const COLUMN_GAP = 12

export function estimateSupermenuGroupHeight(entries: readonly HeightEntry[]): number {
  let height = SECTION_CHROME
  for (let index = 0; index < entries.length; index++) {
    const entry = entries[index]
    height += entry?.kind === 'heading' ? (index === 0 ? HEADING_FIRST : HEADING_ROW) : LEAF_ROW
  }
  return height
}

export function packSupermenuColumns<T extends { entries: readonly HeightEntry[] }>(
  groups: readonly T[],
  columnCount: number,
): T[][] {
  const count = Math.max(1, Math.floor(columnCount) || 1)
  const columns = Array.from({ length: count }, () => ({
    items: [] as T[],
    height: 0,
  }))

  for (const group of groups) {
    let target = 0
    for (let i = 1; i < columns.length; i++) {
      if (columns[i].height < columns[target].height) target = i
    }
    const column = columns[target]
    if (column.items.length > 0) column.height += COLUMN_GAP
    column.items.push(group)
    column.height += estimateSupermenuGroupHeight(group.entries)
  }

  return columns.map((column) => column.items)
}
