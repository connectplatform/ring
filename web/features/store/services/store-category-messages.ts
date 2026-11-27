import 'server-only'

/**
 * Merge admin-edited category names (store_categories, 059) into next-intl
 * messages so every existing label path (`modules.store.categories.<slug>`,
 * `vendor.onboarding.categories.<slug>`) shows them without per-component work.
 *
 * Never blocks a render: skipped at build time, capped by a short timeout, and
 * any failure returns the messages unchanged.
 */
type Tree = Record<string, unknown>

const OVERLAY_TIMEOUT_MS = 800

function child(root: Tree, path: string[]): Tree | null {
  let node: unknown = root
  for (const key of path) {
    if (!node || typeof node !== 'object') return null
    node = (node as Tree)[key]
  }
  return node && typeof node === 'object' && !Array.isArray(node) ? (node as Tree) : null
}

const TARGETS: string[][] = [
  ['modules', 'store', 'categories'],
  ['vendor', 'onboarding', 'categories'],
]

export async function withStoreCategoryLabels<T>(messages: T, locale: string): Promise<T> {
  if (process.env.NEXT_PHASE === 'phase-production-build') return messages
  if (!messages || typeof messages !== 'object') return messages
  const root = messages as unknown as Tree
  const present = TARGETS.filter((path) => child(root, path))
  if (present.length === 0) return messages
  try {
    // Lazy: keeps the DB client out of the i18n config graph until a store page needs it.
    const { storeCategoryLabelOverlay } = await import('@/features/store/services/store-categories-service')
    const overlay = await Promise.race([
      storeCategoryLabelOverlay(locale),
      new Promise<Record<string, string>>((resolve) => setTimeout(() => resolve({}), OVERLAY_TIMEOUT_MS)),
    ])
    if (Object.keys(overlay).length === 0) return messages
    const next: Tree = { ...root }
    for (const path of present) {
      // Copy along the path so the shared, cached locale tree is never mutated.
      let src: Tree = root
      let dst: Tree = next
      for (let i = 0; i < path.length; i += 1) {
        const key = path[i]
        const srcChild = (src[key] as Tree) ?? {}
        const copy: Tree = i === path.length - 1 ? { ...srcChild, ...overlay } : { ...srcChild }
        dst[key] = copy
        src = srcChild
        dst = copy
      }
    }
    return next as unknown as T
  } catch {
    return messages
  }
}
