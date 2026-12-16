'use client'

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from 'react'
import { useInView } from '@/hooks/use-intersection-observer'
import {
  mergeUniqueById,
  resolveNextClientCursor,
  shouldTriggerInfiniteScroll,
} from '@/lib/pagination/cursor-pagination'
import { clearFeedSession, readFeedSession, writeFeedSession } from '@/lib/pagination/feed-session'
import { FEED_SESSION_VERSION } from '@/lib/pagination/types'
import type { CursorFeedModuleId, PaginatedListResponse } from '@/lib/pagination/types'

export interface UseCursorFeedOptions<T extends { id: string }> {
  moduleId: CursorFeedModuleId
  locale: string
  limit: number
  filterFingerprint: string
  initialItems: T[]
  initialCursor: string | null
  enabled?: boolean
  fetchPage: (cursor: string | null) => Promise<PaginatedListResponse<T>>
  maxCachedItems?: number
  /** Called after each successful page with newly added rows */
  onItemsAdded?: (added: T[]) => void
  /** Restore window scrollY from session (default true) */
  restoreScroll?: boolean
  scrollContainerRef?: RefObject<HTMLElement | null>
}

export interface UseCursorFeedResult<T extends { id: string }> {
  items: T[]
  setItems: React.Dispatch<React.SetStateAction<T[]>>
  loading: boolean
  hasMore: boolean
  error: string | null
  sentinelRef: (node: Element | null) => void
  reload: () => Promise<void>
  reset: () => void
}

const SCROLL_SAVE_DEBOUNCE_MS = 200

export function useCursorFeed<T extends { id: string }>({
  moduleId,
  locale,
  limit,
  filterFingerprint,
  initialItems,
  initialCursor,
  enabled = true,
  fetchPage,
  maxCachedItems = 120,
  onItemsAdded,
  restoreScroll = true,
  scrollContainerRef,
}: UseCursorFeedOptions<T>): UseCursorFeedResult<T> {
  const hydratedRef = useRef(false)
  const inFlightRef = useRef(false)
  const flightTokenRef = useRef(0)
  const lastFingerprintRef = useRef(filterFingerprint)
  const needsInitialFetchRef = useRef(false)
  const scrollSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastScrollYRef = useRef<number | null>(null)

  const [items, setItems] = useState<T[]>(initialItems)
  const [cursor, setCursor] = useState<string | null>(initialCursor)
  const [hasMore, setHasMore] = useState(Boolean(initialCursor))
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const { ref: sentinelRef, inView } = useInView({
    rootMargin: '200px',
    skip: !hasMore || !enabled,
  })

  const persistSession = useCallback(
    (nextItems: T[], nextCursor: string | null, nextHasMore: boolean, scrollY: number) => {
      const capped = nextItems.slice(0, maxCachedItems)
      writeFeedSession(moduleId, locale, {
        version: FEED_SESSION_VERSION,
        filterFingerprint,
        cursor: nextCursor,
        hasMore: nextHasMore,
        items: capped,
        scrollY,
        timestamp: Date.now(),
      })
    },
    [filterFingerprint, locale, maxCachedItems, moduleId],
  )

  const getScrollY = useCallback(() => {
    if (scrollContainerRef?.current) {
      return scrollContainerRef.current.scrollTop
    }
    return typeof window !== 'undefined' ? window.scrollY : 0
  }, [scrollContainerRef])

  const restoreScrollPosition = useCallback(
    (scrollY: number) => {
      if (!restoreScroll || scrollY <= 0) return
      const apply = () => {
        if (scrollContainerRef?.current) {
          scrollContainerRef.current.scrollTop = scrollY
        } else {
          window.scrollTo({ top: scrollY, behavior: 'auto' })
        }
      }
      // The App Router scrolls to the top after this effect. Apply once after
      // commit and again on the following frame so the saved cursor wins.
      apply()
      requestAnimationFrame(() => {
        apply()
        requestAnimationFrame(apply)
      })
    },
    [restoreScroll, scrollContainerRef],
  )

  // Hydrate from localStorage once per mount / matching fingerprint
  useEffect(() => {
    if (!enabled || hydratedRef.current) return
    hydratedRef.current = true

    const saved = readFeedSession<T>(moduleId, locale, filterFingerprint)
    if (saved && saved.items.length > 0) {
      // Server-fresh rows (page 1) win over cached copies so per-viewer fields
      // (likes, saved flags, counts) do not go stale across reloads.
      const fresh = new Map(initialItems.map((item) => [item.id, item]))
      setItems(
        fresh.size > 0 ? saved.items.map((item) => fresh.get(item.id) ?? item) : saved.items,
      )
      setCursor(saved.cursor)
      setHasMore(saved.hasMore)
      restoreScrollPosition(saved.scrollY)
      return
    }

    setItems(initialItems)
    setCursor(initialCursor)
    setHasMore(initialItems.length > 0 ? Boolean(initialCursor) : true)
    needsInitialFetchRef.current = initialItems.length === 0
  }, [
    enabled,
    filterFingerprint,
    initialCursor,
    initialItems,
    locale,
    moduleId,
    restoreScrollPosition,
  ])

  // Refs keep loadPage/reload identities stable across item/cursor updates so
  // consumers (e.g. CreditHistoryProvider syncing on balance refresh) do not loop.
  const itemsRef = useRef(items)
  const cursorRef = useRef(cursor)
  const hasMoreRef = useRef(hasMore)
  const enabledRef = useRef(enabled)
  const fetchPageRef = useRef(fetchPage)
  const onItemsAddedRef = useRef(onItemsAdded)
  itemsRef.current = items
  cursorRef.current = cursor
  hasMoreRef.current = hasMore
  enabledRef.current = enabled
  fetchPageRef.current = fetchPage
  onItemsAddedRef.current = onItemsAdded

  const loadPage = useCallback(
    async (reset: boolean) => {
      if (!enabledRef.current || inFlightRef.current) return
      if (!reset && (!hasMoreRef.current || !cursorRef.current)) return

      const token = ++flightTokenRef.current
      inFlightRef.current = true
      setLoading(true)
      setError(null)

      const requestCursor = reset ? null : cursorRef.current
      const fingerprintAtStart = lastFingerprintRef.current
      const stillCurrent = () =>
        token === flightTokenRef.current && fingerprintAtStart === lastFingerprintRef.current

      try {
        const page = await fetchPageRef.current(requestCursor)
        // A Clear-all (or any filter change) can resolve after a newer request.
        // Drop that payload so it cannot replace the visible list with 0 rows.
        if (!stillCurrent()) return
        const fetched = page.items ?? []

        const base = reset ? [] : itemsRef.current
        const { merged, added } = mergeUniqueById(base, fetched)

        const nextCursor = reset
          ? page.hasMore
            ? page.cursor
            : null
          : resolveNextClientCursor({
              previousCursor: requestCursor,
              apiCursor: page.cursor,
              addedCount: added.length,
              fetchedCount: fetched.length,
            })

        const nextHasMore = nextCursor !== null && (page.hasMore ?? Boolean(nextCursor))

        setItems(merged)
        setCursor(nextCursor)
        setHasMore(nextHasMore)

        if (added.length > 0) {
          onItemsAddedRef.current?.(added)
        }

        persistSession(merged, nextCursor, nextHasMore, getScrollY())
      } catch (err) {
        if (!stillCurrent()) return
        console.error(`[useCursorFeed:${moduleId}] load error`, err)
        setError(err instanceof Error ? err.message : 'Failed to load feed')
        setHasMore(false)
        setCursor(null)
      } finally {
        if (token === flightTokenRef.current) {
          setLoading(false)
          inFlightRef.current = false
        }
      }
    },
    [getScrollY, moduleId, persistSession],
  )

  // Filter change → drop the previous page and start a new first page.
  // An already-empty list does not change `items.length`, so a follow-up
  // effect keyed on length never ran. A superseded request also skips
  // setLoading(false), which left "Loading…" up forever.
  useEffect(() => {
    if (lastFingerprintRef.current === filterFingerprint) return
    lastFingerprintRef.current = filterFingerprint
    clearFeedSession(moduleId, locale)
    setItems([])
    setCursor(null)
    setHasMore(true)
    setError(null)
    hydratedRef.current = true
    needsInitialFetchRef.current = false
    inFlightRef.current = false
    if (!enabled) {
      setLoading(false)
      return
    }
    void loadPage(true)
  }, [enabled, filterFingerprint, loadPage, locale, moduleId])

  const reload = useCallback(async () => {
    clearFeedSession(moduleId, locale)
    setHasMore(true)
    setCursor(null)
    await loadPage(true)
  }, [loadPage, locale, moduleId])

  const initialItemsRef = useRef(initialItems)
  const initialCursorRef = useRef(initialCursor)
  initialItemsRef.current = initialItems
  initialCursorRef.current = initialCursor

  const reset = useCallback(() => {
    clearFeedSession(moduleId, locale)
    setItems(initialItemsRef.current)
    setCursor(initialCursorRef.current)
    setHasMore(Boolean(initialCursorRef.current))
    setError(null)
  }, [locale, moduleId])

  // First page when feed is empty (store, filter reset, no saved session)
  useEffect(() => {
    if (!enabled || !hydratedRef.current || !needsInitialFetchRef.current) return
    if (items.length > 0 || loading || inFlightRef.current) return
    needsInitialFetchRef.current = false
    void loadPage(true)
  }, [enabled, items.length, loadPage, loading])

  // Infinite scroll trigger
  useEffect(() => {
    if (shouldTriggerInfiniteScroll({ inView, loading, hasMore: hasMore && enabled })) {
      void loadPage(false)
    }
  }, [enabled, hasMore, inView, loadPage, loading])

  // Persist scroll position
  useEffect(() => {
    if (!enabled) return

    const saveScroll = () => {
      // Read Y now. A later route change resets window scroll to 0 before a
      // deferred read would run, which would store the top of the list.
      const scrollY = getScrollY()
      lastScrollYRef.current = scrollY
      if (scrollSaveTimerRef.current) clearTimeout(scrollSaveTimerRef.current)
      scrollSaveTimerRef.current = setTimeout(() => {
        persistSession(items, cursor, hasMore, scrollY)
      }, SCROLL_SAVE_DEBOUNCE_MS)
    }

    const target = scrollContainerRef?.current ?? window
    target.addEventListener('scroll', saveScroll, { passive: true })
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') saveScroll()
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('beforeunload', saveScroll)

    return () => {
      target.removeEventListener('scroll', saveScroll)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('beforeunload', saveScroll)
      if (scrollSaveTimerRef.current) clearTimeout(scrollSaveTimerRef.current)
      if (lastScrollYRef.current !== null) {
        persistSession(items, cursor, hasMore, lastScrollYRef.current)
      }
    }
  }, [cursor, enabled, getScrollY, hasMore, items, persistSession, scrollContainerRef])

  return {
    items,
    setItems,
    loading,
    hasMore,
    error,
    sentinelRef,
    reload,
    reset,
  }
}
