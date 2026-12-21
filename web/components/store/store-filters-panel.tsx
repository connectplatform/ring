'use client'

// Core React/Next imports: using React 19+ API features (useTransition, use, etc.)
import { useState, useEffect, useCallback, useRef, useMemo, useTransition } from 'react'
import { useMessages, useTranslations } from 'next-intl'
import { localizeStoreCategory } from '@/lib/store-category-display'
// ... other imports
import Link from 'next/link'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Slider } from '@/components/ui/slider'
import { ROUTES } from '@/constants/routes'
import {
  STORE_VENDOR_CATEGORY_META,
  type StoreVendorCategoryId,
} from '@/constants/store-vendor-categories'
import type { Locale } from '@/i18n/shared'
import { useOptionalStore } from '@/features/store/context'
import { useStoreCategories } from '@/hooks/use-store-categories'
import {
  MAIN_CURRENCY,
  NATIVE_TOKEN,
  useOptionalStorePaymentMethods,
} from '@/features/store/currency-context'
import { getDefaultStorePriceBounds, PRICE_MIN, type StoreFilterState } from '@/lib/store-constants'
import NicheFiltersPanel from '@/components/store/niche-filters-panel'
import type { CatalogPriceBounds } from '@/lib/store-price-range'
import type { NicheFacet } from '@/features/store/niche/niche-facets'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import {
  Search,
  X,
  ChevronDown,
  Package,
  Store,
} from 'lucide-react'

// Props interface for component
interface StoreFiltersPanelProps {
  locale: Locale
  initialFilters?: Partial<StoreFilterState>
  totalRecords?: number
  filteredRecords?: number
  onFiltersApplied?: (filters: StoreFilterState) => void
}

// Categories: store_categories (admin editor, 059), else ring-config `store.storeCategories`,
// else the L1 platform list. See useStoreCategories.

// SSOT: display currencies from StorePaymentMethodsProvider (ring-config), not clone hardcodes.
const allowedCurrenciesFallback = [MAIN_CURRENCY, 'UAH', NATIVE_TOKEN] as string[]

// Props extended with persisted and catalog bounds state
interface StoreFiltersPanelPropsWithPersisted extends StoreFiltersPanelProps {
  persistedFilters?: StoreFilterState
  /** Catalog slice bounds from getStoreProducts (updated when search/category/stock changes). */
  catalogPriceBounds?: CatalogPriceBounds | null
  /** Full-catalog facets from getStoreProducts. Null until the pack publishes them. */
  nicheFacets?: NicheFacet[] | null
  /** `sheet` splits categories and the other filters into two full-height columns. */
  presentation?: 'stack' | 'sheet'
}

// Main component for store filter panel, managing all local state and notification of filter changes
export default function StoreFiltersPanel({
  locale,
  initialFilters,
  totalRecords = 0,
  filteredRecords,
  onFiltersApplied,
  persistedFilters,
  catalogPriceBounds,
  nicheFacets,
  presentation = 'stack',
}: StoreFiltersPanelPropsWithPersisted) {
  // Next-intl translation object
  const t = useTranslations('modules.store')
  // Quiet lookup: clone store.storeCategories may add slugs with no locale key yet.
  const messages = useMessages()
  const storeCategories = useStoreCategories()
  const productCategories = storeCategories.map((category) => category.slug)

  // Get context for store data and total items
  const store = useOptionalStore()
  const totalItems = store?.totalItems || 0

  // Get currency from SSOT context
  const storeCurrencyContext = useOptionalStorePaymentMethods()
  const displayCurrency = storeCurrencyContext?.currency || MAIN_CURRENCY
  /** Price slider/API compare catalog amounts (main currency), not display-token units. */
  const catalogFilterCurrency =
    displayCurrency === NATIVE_TOKEN ? MAIN_CURRENCY : displayCurrency
  const allowedCurrencies =
    storeCurrencyContext?.displayCurrencies?.length
      ? storeCurrencyContext.displayCurrencies
      : allowedCurrenciesFallback

  // Default price bounds from env/store config
  const envDefaults = getDefaultStorePriceBounds()

  // Track which filter sections are open (collapsible panels)
  const [openSections, setOpenSections] = useState<Set<string>>(new Set(['categories']))
  // Upper bound for price slider (syncs to category selection)
  const [sliderMax, setSliderMax] = useState(envDefaults.maxPrice)
  // Whether the price filter is currently enabled (products available)
  const priceFilterEnabled = catalogPriceBounds?.enabled ?? false

  // Ref for tracking if filters are being applied, prevents effect loops
  const isApplyingFilters = useRef(false)
  // Tracks timeout for debounced slider input
  const priceChangeTimeoutRef = useRef<NodeJS.Timeout | null>(null)

  // React 19: useTransition for non-blocking updates
  const [isPending, startTransition] = useTransition()

  // State for active filters, initialized from props (persisted or initial)
  // TODO: Use React 19 use() hook for server-initialized state if possible.
  const [filters, setFilters] = useState<StoreFilterState>(() =>
    persistedFilters || {
      search: '',
      categories: [],
      priceMin: PRICE_MIN,
      priceMax: null,
      currency: catalogFilterCurrency,
      vendor: '',
      inStock: null,
      sortBy: 'name-asc',
      ...initialFilters
    }
  )

  // Utility to update filter state with transition (React 19 pattern)
  const updateFilters = useCallback((updates: Partial<StoreFilterState>) => {
    startTransition(() => {
      setFilters(currentFilters => {
        const newFilters = { ...currentFilters, ...updates }
        // Mark for notification in useEffect (React 19 pattern)
        isApplyingFilters.current = true
        return newFilters
      })
    })
  }, [startTransition])

  // Notify parent when filters actually change (React 19 pattern: trigger via useEffect, not inside setState)
  useEffect(() => {
    if (isApplyingFilters.current && onFiltersApplied) {
      onFiltersApplied(filters)
      isApplyingFilters.current = false
    }
  }, [filters, onFiltersApplied])

  // Catalog bounds drive the slider track only. Copying them into priceMin/priceMax
  // marks a cleared filter as active and refetches, which is how "0 of N" comes back
  // after Clear all. Clamp an explicit user range that fell outside the new catalog.
  useEffect(() => {
    if (!catalogPriceBounds) return

    setSliderMax(catalogPriceBounds.maxPrice)
    if (!catalogPriceBounds.enabled) return

    const minBound = catalogPriceBounds.minPrice
    const maxBound = catalogPriceBounds.maxPrice
    setFilters((current) => {
      let priceMin = current.priceMin
      let priceMax = current.priceMax
      let changed = false
      if (priceMin > maxBound) {
        priceMin = PRICE_MIN
        changed = true
      }
      if (priceMax != null && (priceMax > maxBound || priceMax < minBound)) {
        priceMax = null
        changed = true
      }
      if (!changed) return current
      isApplyingFilters.current = true
      return { ...current, priceMin, priceMax }
    })
  }, [catalogPriceBounds])

  // Handler for moving price slider, updates state immediately and debounces API/filter notification
  const handlePriceChange = useCallback((values: number[]) => {
    // Clear previous debounce if still active
    if (priceChangeTimeoutRef.current) {
      clearTimeout(priceChangeTimeoutRef.current)
    }

    // Optimistically update slider UI (local state)
    setFilters(current => ({
      ...current,
      priceMin: values[0],
      priceMax: values[1]
    }))

    // Debounce filter notification (avoid sending every minor slider move)
    priceChangeTimeoutRef.current = setTimeout(() => {
      updateFilters({ priceMin: values[0], priceMax: values[1] })
    }, 300) // 300ms debounce
  }, [updateFilters])

  // Update currency in filter state if displayCurrency from context changes (e.g. user switches)
  useEffect(() => {
    if (catalogFilterCurrency !== filters.currency) {
      updateFilters({ currency: catalogFilterCurrency })
    }
  }, [catalogFilterCurrency, filters.currency, updateFilters])

  // Cleanup price slider debounce on component unmount
  useEffect(() => {
    return () => {
      if (priceChangeTimeoutRef.current) {
        clearTimeout(priceChangeTimeoutRef.current)
      }
    }
  }, [])

  // Reset all filters and immediately push to parent
  const handleClearFilters = useCallback(() => {
    if (priceChangeTimeoutRef.current) {
      clearTimeout(priceChangeTimeoutRef.current)
      priceChangeTimeoutRef.current = null
    }
    const clearedFilters: StoreFilterState = {
      search: '',
      categories: [],
      priceMin: PRICE_MIN,
      priceMax: null,
      currency: catalogFilterCurrency,
      vendor: '',
      inStock: null,
      sortBy: 'name-asc',
      niche: {},
    }
    setFilters(clearedFilters)
    onFiltersApplied?.(clearedFilters)
  }, [catalogFilterCurrency, onFiltersApplied])

  // Toggle selection of a category chip (add/remove to filters.categories)
  // TODO: If category list is large, replace with controlled virtual list component for efficiency
  const toggleCategory = useCallback((categoryId: string) => {
    updateFilters({
      categories: filters.categories.includes(categoryId)
        ? filters.categories.filter(c => c !== categoryId)
        : [...filters.categories, categoryId]
    })
  }, [filters.categories, updateFilters])

  // Memoized flag to quickly check if ANY filter is active (for UI bages/buttons)
  const hasActiveFilters = useMemo(() => {
    const catalogMax = catalogPriceBounds?.maxPrice ?? sliderMax
    const priceMaxActive =
      filters.priceMax != null &&
      (!priceFilterEnabled || filters.priceMax < catalogMax)
    return Boolean(filters.search) ||
      filters.categories.length > 0 ||
      filters.priceMin > PRICE_MIN ||
      priceMaxActive ||
      Boolean(filters.vendor) ||
      filters.inStock !== null ||
      Boolean(filters.niche && Object.keys(filters.niche).length > 0)
  }, [filters, priceFilterEnabled, catalogPriceBounds, sliderMax])

  // Which record count to show. A cleared filter must not keep the previous "0 found".
  const displayRecords =
    hasActiveFilters && filteredRecords !== undefined ? filteredRecords : totalRecords

  function getCategoryIcon(category: string) {
    const meta = STORE_VENDOR_CATEGORY_META[category as StoreVendorCategoryId]
    if (meta) {
      const Icon = meta.LucideIcon
      return <Icon className="w-4 h-4" />
    }
    return <Store className="w-4 h-4" />
  }

  // Section (collapsible) open/close handler for multi-section support
  const toggleSection = useCallback((section: string) => {
    setOpenSections(prev => {
      const next = new Set(prev)
      if (next.has(section)) {
        next.delete(section)
      } else {
        next.add(section)
      }
      return next
    })
  }, [])

  const categoryList = (
    <div className="grid grid-cols-1 gap-2 pb-4">
      {productCategories.map((category) => {
        const isSelected = filters.categories.includes(category)
        return (
          <Button
            key={category}
            variant={isSelected ? 'default' : 'outline'}
            size="sm"
            className="h-auto w-full justify-start p-2"
            onClick={() => toggleCategory(category)}
          >
            {getCategoryIcon(category)}
            <span className="ml-2 text-xs">{localizeStoreCategory(messages, category)}</span>
          </Button>
        )
      })}
    </div>
  )

  return (
    <div className="relative flex min-h-0 flex-col text-foreground">
      {presentation !== 'sheet' ? (
      <div className="sticky top-0 z-10 -mx-1 flex-shrink-0 bg-background/95 px-1 pb-4 backdrop-blur-sm">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <Store className="w-5 h-5" />
            {t('filters.searchLabel')}
          </h2>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="lg:hidden -mr-1 h-8 shrink-0 px-2 text-sm"
            onClick={() => window.dispatchEvent(new Event('ring:close-floating-sidebar'))}
          >
            {t('product.close')}
          </Button>
        </div>
        {/* Display filtered/total result counts */}
        <p className="text-xs text-muted-foreground mt-1">
          {hasActiveFilters && filteredRecords !== undefined ? (
            <>
              {filteredRecords} {t('filters.filteredOf')} {totalRecords} {t('filters.records')}
            </>
          ) : (
            <>
              {displayRecords} {t('filters.records')}
            </>
          )}
        </p>
      </div>
      ) : null}

      <div
        className={cn(
          'min-h-0 flex-1',
          presentation === 'sheet' ? 'grid h-full grid-cols-2' : 'overflow-y-auto',
        )}
      >
        {presentation === 'sheet' ? (
          <div className="min-h-0 overflow-y-auto border-r p-3">
            <p className="mb-2 text-sm font-medium">{t('filters.categories')}</p>
            {categoryList}
          </div>
        ) : null}
        <div className={cn(presentation === 'sheet' && 'min-h-0 overflow-y-auto p-3')}>
        <div className="space-y-4">
          <NicheFiltersPanel
            niche={filters.niche}
            facets={nicheFacets}
            onChange={(niche) => updateFilters({ niche })}
          />

          {/* Search Input (always visible) */}
          <div className="space-y-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                id="search"
                placeholder={t('filters.searchPlaceholder')}
                value={filters.search}
                onChange={(e) => updateFilters({ search: e.target.value })}
                className="pl-9"
              />
            </div>
          </div>

          {/* Display active filter chips & clear all button */}
          {hasActiveFilters && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-sm font-medium">{t('filters.activeFilters')}</Label>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleClearFilters}
                  className="h-auto p-1 text-xs text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3 w-3 mr-1" />
                  {t('filters.clearAll')}
                </Button>
              </div>
              {/* Filter chips: categories and price, with remove buttons */}
              <div className="flex flex-wrap gap-1">
                {filters.categories.map(category => (
                  <Badge key={category} variant="secondary" className="text-xs">
                    {localizeStoreCategory(messages, category)}
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-auto w-auto p-0 ml-1 hover:bg-transparent"
                      onClick={() => toggleCategory(category)}
                    >
                      <X className="h-2 w-2" />
                    </Button>
                  </Badge>
                ))}
                {priceFilterEnabled &&
                  (filters.priceMin !== (catalogPriceBounds?.minPrice ?? PRICE_MIN) ||
                    filters.priceMax !== (catalogPriceBounds?.maxPrice ?? sliderMax)) && (
                  <Badge variant="secondary" className="text-xs">
                    {/* TODO: Intl.NumberFormat using displayCurrency for proper formatting */}
                    💰 {filters.priceMin} - {filters.priceMax} {filters.currency}
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-auto w-auto p-0 ml-1 hover:bg-transparent"
                      onClick={() =>
                        updateFilters({
                          priceMin: catalogPriceBounds?.minPrice ?? PRICE_MIN,
                          priceMax: catalogPriceBounds?.maxPrice ?? sliderMax,
                        })
                      }
                    >
                      <X className="h-2 w-2" />
                    </Button>
                  </Badge>
                )}
              </div>
            </div>
          )}

          <Separator />

          {/* Price filtering, with slider input and min/max display */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label
                className={cn(
                  'text-sm font-medium',
                  !priceFilterEnabled && 'text-muted-foreground',
                )}
              >
                {t('filters.priceRange')}
              </Label>
              {priceFilterEnabled && (
                <span className="text-xs text-muted-foreground">
                  {filters.priceMin} - {filters.priceMax} {displayCurrency}
                </span>
              )}
            </div>
            {/* Show price slider only if enabled; else, explain why unavailable */}
            {!priceFilterEnabled ? (
              <p className="text-xs text-muted-foreground">{t('filters.priceRangeUnavailable')}</p>
            ) : (
              <Slider
                min={catalogPriceBounds?.minPrice ?? PRICE_MIN}
                max={catalogPriceBounds?.maxPrice ?? sliderMax}
                step={10}
                disabled={!priceFilterEnabled}
                value={[
                  // Bound to filter state with min/max enforced
                  Math.max(
                    catalogPriceBounds?.minPrice ?? PRICE_MIN,
                    filters.priceMin ?? PRICE_MIN,
                  ),
                  Math.min(
                    filters.priceMax ?? catalogPriceBounds?.maxPrice ?? sliderMax,
                    catalogPriceBounds?.maxPrice ?? sliderMax,
                  ),
                ]}
                onValueChange={handlePriceChange}
                className="w-full"
              />
            )}
          </div>

          <Separator />

          {/* Toggle for product availability (all/in-stock only) */}
          <div className="space-y-2">
            <Label className="text-sm font-medium">{t('filters.availability')}</Label>
            <div className="flex gap-2">
              <Button
                variant={filters.inStock === null ? "default" : "outline"}
                size="sm"
                className="flex-1"
                onClick={() => updateFilters({ inStock: null })}
              >
                {t('filters.all')}
              </Button>
              <Button
                variant={filters.inStock === true ? "default" : "outline"}
                size="sm"
                className="flex-1"
                onClick={() => updateFilters({ inStock: true })}
              >
                <Package className="w-4 h-4 mr-1" />
                {t('filters.inStock')}
              </Button>
            </div>
          </div>

          <Separator />

          {presentation !== 'sheet' ? (
          <div className="flex min-h-0 flex-1 flex-col">
            <Collapsible
              open={openSections.has('categories')}
              onOpenChange={() => toggleSection('categories')}
              className="flex min-h-0 flex-1 flex-col"
            >
              <CollapsibleTrigger asChild>
                <Button variant="ghost" className="h-auto w-full flex-shrink-0 justify-between p-3">
                  <span className="text-sm font-medium">{t('filters.categories')}</span>
                  <ChevronDown className={cn(
                    'h-4 w-4 transition-transform',
                    openSections.has('categories') && 'rotate-180',
                  )} />
                </Button>
              </CollapsibleTrigger>
              <CollapsibleContent className="flex min-h-0 flex-1 flex-col">
                <div className="flex-1 overflow-y-auto">{categoryList}</div>
              </CollapsibleContent>
            </Collapsible>
          </div>
          ) : null}
        </div>
        </div>
      </div>
    </div>
  )
}
