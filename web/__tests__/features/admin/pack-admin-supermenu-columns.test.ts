import {
  estimateSupermenuGroupHeight,
  packSupermenuColumns,
} from '@/features/admin/pack-admin-supermenu-columns'

function group(id: string, leaves: number, headings = 0) {
  const entries = [
    ...Array.from({ length: headings }, () => ({ kind: 'heading' as const })),
    ...Array.from({ length: leaves }, () => ({ kind: 'link' as const })),
  ]
  return { id, entries }
}

describe('estimateSupermenuGroupHeight', () => {
  it('grows with leaves and counts a heading as shorter than a leaf', () => {
    const empty = estimateSupermenuGroupHeight([])
    const oneLeaf = estimateSupermenuGroupHeight([{ kind: 'link' }])
    const oneHeading = estimateSupermenuGroupHeight([{ kind: 'heading' }])
    expect(oneLeaf).toBeGreaterThan(empty)
    expect(oneHeading).toBeGreaterThan(empty)
    expect(oneHeading).toBeLessThan(oneLeaf)
  })
})

describe('packSupermenuColumns', () => {
  it('seeds columns left to right, then stacks the next group under the shortest', () => {
    const columns = packSupermenuColumns(
      [group('content', 7, 1), group('community', 16), group('email', 7), group('platform', 4)],
      3,
    )

    expect(columns.map((column) => column.map((item) => item.id))).toEqual([
      ['content'],
      ['community'],
      ['email', 'platform'],
    ])
  })

  it('breaks ties toward the leftmost column', () => {
    const columns = packSupermenuColumns(
      [group('a', 5), group('b', 5), group('c', 2)],
      2,
    )

    expect(columns.map((column) => column.map((item) => item.id))).toEqual([
      ['a', 'c'],
      ['b'],
    ])
  })

  it('keeps empty trailing columns when there are fewer groups than columns', () => {
    const columns = packSupermenuColumns([group('only', 2)], 5)
    expect(columns.map((column) => column.map((item) => item.id))).toEqual([
      ['only'],
      [],
      [],
      [],
      [],
    ])
  })

  it('treats a non-positive column count as a single stack', () => {
    const columns = packSupermenuColumns([group('a', 1), group('b', 3)], 0)
    expect(columns).toHaveLength(1)
    expect(columns[0]?.map((item) => item.id)).toEqual(['a', 'b'])
  })
})
