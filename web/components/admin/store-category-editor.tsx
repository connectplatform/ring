'use client'

/**
 * Admin store category editor (/admin/store/products).
 * Create, rename per locale, reorder, hide, and delete with a product guard.
 * Data: store_categories (migration 059). Empty table shows the ring-config list;
 * the first edit copies it into the table.
 */
import { useMemo, useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import { ArrowDown, ArrowUp, ChevronDown, Pencil, Plus, Tags, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { davinciGlassSurface } from '@/lib/ui/davinci'
import { routing } from '@/i18n/routing-config'
import {
  STORE_CATEGORY_SLUG_RE,
  slugifyStoreCategory,
  storeCategoryLabel,
  type AdminStoreCategory,
} from '@/features/store/lib/store-categories'
import {
  createStoreCategoryAction,
  deleteStoreCategoryAction,
  reorderStoreCategoriesAction,
  updateStoreCategoryAction,
} from '@/app/_actions/admin-store-categories'
import { invalidateStoreCategoriesClient } from '@/hooks/use-store-categories'

interface StoreCategoryEditorProps {
  locale: string
  initialCategories: AdminStoreCategory[]
  editable: boolean
  onCategoriesChange?: (categories: AdminStoreCategory[]) => void
}

const LOCALES = routing.locales as readonly string[]

export default function StoreCategoryEditor({
  locale,
  initialCategories,
  editable,
  onCategoriesChange,
}: StoreCategoryEditorProps) {
  const t = useTranslations('modules.admin.storeHub.categories')
  const tCat = useTranslations('vendor.onboarding.categories')
  const [open, setOpen] = useState(false)
  const [categories, setCategories] = useState(initialCategories)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()
  const [editing, setEditing] = useState<string | null>(null)
  const [labelDraft, setLabelDraft] = useState<Record<string, string>>({})
  const [deleting, setDeleting] = useState<{ slug: string; productCount: number } | null>(null)
  const [reassignTo, setReassignTo] = useState('')
  const [newName, setNewName] = useState('')
  const [newSlug, setNewSlug] = useState('')
  const [slugTouched, setSlugTouched] = useState(false)

  const fallbackLabel = (slug: string) => (tCat.has(slug) ? tCat(slug) : slug)
  const labelOf = (category: AdminStoreCategory) => storeCategoryLabel(category, locale, fallbackLabel)

  const totalProducts = useMemo(
    () => categories.reduce((sum, category) => sum + category.productCount, 0),
    [categories],
  )

  const apply = (
    run: () => Promise<
      | { ok: true; categories: AdminStoreCategory[]; moved?: number }
      | { ok: false; error: string; blocked?: { productCount: number } }
    >,
    after?: (result: { ok: true; categories: AdminStoreCategory[]; moved?: number }) => void,
    onBlocked?: (productCount: number) => void,
  ) => {
    setError(null)
    setNotice(null)
    startTransition(async () => {
      const result = await run()
      if ('error' in result) {
        if (result.blocked && onBlocked) {
          onBlocked(result.blocked.productCount)
          return
        }
        setError(result.error)
        return
      }
      setCategories(result.categories)
      onCategoriesChange?.(result.categories)
      invalidateStoreCategoriesClient()
      after?.(result)
    })
  }

  const move = (index: number, delta: number) => {
    const target = index + delta
    if (target < 0 || target >= categories.length) return
    const next = [...categories]
    const [row] = next.splice(index, 1)
    next.splice(target, 0, row)
    setCategories(next)
    apply(() => reorderStoreCategoriesAction(next.map((category) => category.slug)))
  }

  const startEdit = (category: AdminStoreCategory) => {
    setEditing(category.slug)
    setDeleting(null)
    const draft: Record<string, string> = {}
    for (const code of LOCALES) draft[code] = category.labels[code] ?? ''
    setLabelDraft(draft)
  }

  const saveEdit = (slug: string) => {
    apply(
      () => updateStoreCategoryAction({ slug, labels: labelDraft }),
      () => {
        setEditing(null)
        setNotice(t('saved'))
      },
    )
  }

  const toggleActive = (category: AdminStoreCategory, active: boolean) => {
    apply(() => updateStoreCategoryAction({ slug: category.slug, active }))
  }

  const requestDelete = (category: AdminStoreCategory) => {
    setEditing(null)
    if (category.productCount > 0) {
      setDeleting({ slug: category.slug, productCount: category.productCount })
      setReassignTo('')
      return
    }
    if (!window.confirm(t('deleteConfirm', { name: labelOf(category) }))) return
    apply(
      () => deleteStoreCategoryAction({ slug: category.slug }),
      () => setNotice(t('deleted')),
      (productCount) => setDeleting({ slug: category.slug, productCount }),
    )
  }

  const confirmMoveAndDelete = () => {
    if (!deleting || !reassignTo) return
    const { slug } = deleting
    apply(
      () => deleteStoreCategoryAction({ slug, reassignTo }),
      (result) => {
        setDeleting(null)
        setNotice(t('movedAndDeleted', { count: result.moved ?? 0 }))
      },
      (productCount) => setDeleting({ slug, productCount }),
    )
  }

  const slugValue = slugTouched ? newSlug : slugifyStoreCategory(newName)
  const slugValid = STORE_CATEGORY_SLUG_RE.test(slugValue)
  const slugTaken = categories.some((category) => category.slug === slugValue)

  const create = () => {
    if (!newName.trim() || !slugValid || slugTaken) return
    apply(
      () => createStoreCategoryAction({ slug: slugValue, labels: { [locale]: newName.trim() } }),
      () => {
        setNewName('')
        setNewSlug('')
        setSlugTouched(false)
        setNotice(t('created'))
      },
    )
  }

  const disabled = !editable || isPending

  return (
    <section className={cn(davinciGlassSurface, 'overflow-hidden')}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 p-4 text-left"
      >
        <Tags className="size-5 shrink-0 text-muted-foreground" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-foreground">{t('title')}</span>
          <span className="block text-sm text-muted-foreground">
            {t('summary', { count: categories.length, products: totalProducts })}
          </span>
        </span>
        <ChevronDown
          className={cn('size-5 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')}
          aria-hidden
        />
      </button>

      {open ? (
        <div className="space-y-4 border-t border-border/50 p-4">
          <p className="text-sm text-muted-foreground">{t('hint')}</p>
          {!editable ? (
            <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-foreground">
              {t('notMigrated')}
            </div>
          ) : null}
          {categories.some((category) => category.source === 'config') && editable ? (
            <p className="text-xs text-muted-foreground">{t('configSource')}</p>
          ) : null}
          {error ? <div className="text-sm text-destructive">{error}</div> : null}
          {notice ? <div className="text-sm text-emerald-600 dark:text-emerald-400">{notice}</div> : null}

          <ol className="divide-y divide-border/50 rounded-md border border-border/50">
            {categories.map((category, index) => (
              <li key={category.slug} className="p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="w-6 shrink-0 text-xs tabular-nums text-muted-foreground">{index + 1}</span>
                  <div className="min-w-0 flex-1">
                    <div className={cn('truncate font-medium', !category.active && 'text-muted-foreground line-through')}>
                      {labelOf(category)}
                    </div>
                    <div className="truncate font-mono text-xs text-muted-foreground">{category.slug}</div>
                  </div>
                  <Badge variant="secondary" className="shrink-0 tabular-nums">
                    {t('productCount', { count: category.productCount })}
                  </Badge>
                  <div className="flex shrink-0 items-center gap-1">
                    <Switch
                      checked={category.active}
                      disabled={disabled}
                      onCheckedChange={(checked) => toggleActive(category, checked)}
                      aria-label={t('active')}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={disabled || index === 0}
                      onClick={() => move(index, -1)}
                      aria-label={t('moveUp')}
                    >
                      <ArrowUp className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={disabled || index === categories.length - 1}
                      onClick={() => move(index, 1)}
                      aria-label={t('moveDown')}
                    >
                      <ArrowDown className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={disabled}
                      onClick={() => (editing === category.slug ? setEditing(null) : startEdit(category))}
                      aria-label={t('rename')}
                    >
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={disabled}
                      onClick={() => requestDelete(category)}
                      aria-label={t('delete')}
                    >
                      <Trash2 className="size-4 text-destructive" />
                    </Button>
                  </div>
                </div>

                {editing === category.slug ? (
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {LOCALES.map((code) => (
                      <div key={code} className="space-y-1">
                        <Label htmlFor={`cat-${category.slug}-${code}`}>{code.toUpperCase()}</Label>
                        <Input
                          id={`cat-${category.slug}-${code}`}
                          value={labelDraft[code] ?? ''}
                          placeholder={code === locale ? fallbackLabel(category.slug) : ''}
                          maxLength={120}
                          onChange={(event) => setLabelDraft({ ...labelDraft, [code]: event.target.value })}
                        />
                      </div>
                    ))}
                    <div className="flex gap-2 sm:col-span-2">
                      <Button type="button" size="sm" disabled={disabled} onClick={() => saveEdit(category.slug)}>
                        {t('save')}
                      </Button>
                      <Button type="button" size="sm" variant="outline" onClick={() => setEditing(null)}>
                        {t('cancel')}
                      </Button>
                    </div>
                  </div>
                ) : null}

                {deleting?.slug === category.slug ? (
                  <div className="mt-3 space-y-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
                    <p>{t('inUse', { count: deleting.productCount })}</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        className="h-9 min-w-[12rem] rounded-md border border-input bg-background px-2 text-sm"
                        value={reassignTo}
                        onChange={(event) => setReassignTo(event.target.value)}
                        aria-label={t('moveTo')}
                      >
                        <option value="">{t('moveTo')}</option>
                        {categories
                          .filter((option) => option.slug !== category.slug)
                          .map((option) => (
                            <option key={option.slug} value={option.slug}>
                              {labelOf(option)}
                            </option>
                          ))}
                      </select>
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        disabled={disabled || !reassignTo}
                        onClick={confirmMoveAndDelete}
                      >
                        {t('moveAndDelete')}
                      </Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setDeleting(null)}>
                        <X className="size-4" />
                        <span className="sr-only">{t('cancel')}</span>
                      </Button>
                    </div>
                    <p className="text-xs text-muted-foreground">{t('hideInstead')}</p>
                  </div>
                ) : null}
              </li>
            ))}
          </ol>

          <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <div className="space-y-1">
              <Label htmlFor="new-category-name">{t('newName')}</Label>
              <Input
                id="new-category-name"
                value={newName}
                maxLength={120}
                disabled={!editable}
                onChange={(event) => setNewName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    create()
                  }
                }}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="new-category-slug">{t('slug')}</Label>
              <Input
                id="new-category-slug"
                value={slugValue}
                maxLength={64}
                disabled={!editable}
                className="font-mono"
                onChange={(event) => {
                  setSlugTouched(true)
                  setNewSlug(event.target.value.toLowerCase())
                }}
              />
            </div>
            <Button
              type="button"
              disabled={disabled || !newName.trim() || !slugValid || slugTaken}
              onClick={create}
            >
              <Plus className="mr-1 size-4" />
              {t('add')}
            </Button>
          </div>
          {newName.trim() && slugValue && !slugValid ? (
            <p className="text-xs text-destructive">{t('slugInvalid')}</p>
          ) : null}
          {slugTaken ? <p className="text-xs text-destructive">{t('slugTaken')}</p> : null}
        </div>
      ) : null}
    </section>
  )
}
