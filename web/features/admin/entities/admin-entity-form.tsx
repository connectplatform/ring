'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { Building2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Checkbox } from '@/components/ui/checkbox'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ROUTES } from '@/constants/routes'
import { cn } from '@/lib/utils'
import { davinciGlassSurface } from '@/lib/ui/davinci'
import {
  DavinciDroplist,
  DavinciDroplistItem,
  DavinciDroplistTrigger,
} from '@/components/ui/davinci-droplist'
import type { Locale } from '@/i18n/shared'
import type { SerializedEntity } from '@/features/entities/types'
import { entityTypeConfigs, useEntityTypeLabel } from '@/components/entities/entity-type-icons'
import { EntityMediaFields } from '@/features/entities/components/entity-media-fields'
import {
  parseEntityGalleryField,
  parseEntityLogoField,
} from '@/features/entities/lib/entity-directory-presentation'
import { loadMoreAdminEntities } from '@/app/_actions/admin-entities'
import {
  ConfirmDialog,
  type AdminUserLite,
  useDebouncedValue,
  useEntitiesAdminT,
} from '@/features/admin/entities/admin-entity-shared'
import { UserPicker } from '@/features/admin/entities/user-picker'
import { RepresentativesEditor, type RepresentativeDraft } from '@/features/admin/entities/representatives-editor'

export type AdminEntityFormInitial = {
  entity: SerializedEntity
  owner: AdminUserLite | null
  /** Stored parent entity name (the picker shows it until a search replaces the list). */
  parentName?: string | null
  representatives: RepresentativeDraft[]
}

const VISIBILITY_LABEL_KEY = {
  public: 'visibilityPublic',
  subscriber: 'visibilitySubscriber',
  member: 'visibilityMember',
  confidential: 'visibilityConfidential',
} as const

const VISIBILITY_VALUES = ['public', 'subscriber', 'member', 'confidential'] as const
type VisibilityValue = (typeof VISIBILITY_VALUES)[number]

function isVisibilityValue(value: unknown): value is VisibilityValue {
  return VISIBILITY_VALUES.includes(value as VisibilityValue)
}

function Section({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn(davinciGlassSurface, 'space-y-4 p-4 sm:p-5', className)}>
      <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{title}</h2>
      {children}
    </section>
  )
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null
  return (
    <p id={`${id}-error`} className="text-sm text-destructive">
      {message}
    </p>
  )
}

/**
 * Admin entity form — shared by `/admin/entities/new` and `/admin/entities/[id]/edit`.
 * Covers every field of the member edit page plus visibility, owner and representatives.
 */
export function AdminEntityForm({
  mode,
  locale,
  initial,
}: {
  mode: 'create' | 'edit'
  locale: Locale
  initial?: AdminEntityFormInitial
}) {
  const t = useEntitiesAdminT()
  const tFields = useTranslations('modules.entities')
  const router = useRouter()
  const typeLabel = useEntityTypeLabel()
  const entity = initial?.entity

  const [type, setType] = useState(entity?.type ?? '')
  const [typeOpen, setTypeOpen] = useState(false)
  const [typeSearch, setTypeSearch] = useState('')

  const [parentId, setParentId] = useState<string | null>(entity?.parentEntityId ?? null)
  const [parentOpen, setParentOpen] = useState(false)
  const [parentSearch, setParentSearch] = useState('')
  const [parentOptions, setParentOptions] = useState<Array<{ id: string; name: string }>>([])
  const debouncedParentSearch = useDebouncedValue(parentSearch, 300)

  const [visibility, setVisibility] = useState<VisibilityValue>(
    isVisibilityValue(entity?.visibility) ? entity.visibility : 'public',
  )
  const [isConfidential, setIsConfidential] = useState(Boolean(entity?.isConfidential))
  const [tags, setTags] = useState<string[]>(entity?.tags ?? [])
  const [newTag, setNewTag] = useState('')

  const [owner, setOwner] = useState<AdminUserLite | null>(
    initial?.owner ?? (entity?.addedBy ? { id: entity.addedBy, name: null, email: null, photoURL: null } : null),
  )
  const [representatives, setRepresentatives] = useState<RepresentativeDraft[]>(initial?.representatives ?? [])

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [confirmTransfer, setConfirmTransfer] = useState(false)
  const [pendingBody, setPendingBody] = useState<Record<string, unknown> | null>(null)

  // Remote parent-entity search over the admin directory.
  useEffect(() => {
    if (!parentOpen) return
    if (debouncedParentSearch.trim().length < 2) {
      setParentOptions([])
      return
    }
    let cancelled = false
    loadMoreAdminEntities({
      offset: 0,
      limit: 20,
      filters: { q: debouncedParentSearch.trim(), lifecycle: 'active' },
    }).then((result) => {
      if (cancelled) return
      setParentOptions(
        result.success
          ? result.items
              .filter((item) => item.id !== entity?.id)
              .map((item) => ({ id: item.id, name: item.name || item.id }))
          : [],
      )
    })
    return () => {
      cancelled = true
    }
  }, [debouncedParentSearch, parentOpen, entity?.id])

  const sortedTypes = [...entityTypeConfigs].sort((a, b) =>
    typeLabel(a.id).localeCompare(typeLabel(b.id)),
  )
  const typeNeedle = typeSearch.trim().toLowerCase()
  const visibleTypes = sortedTypes.filter((config) => typeLabel(config.id).toLowerCase().includes(typeNeedle))
  // Keep a stored vertical type the catalog cannot represent selectable.
  const storedTypeUnknown = Boolean(type) && !sortedTypes.some((config) => config.id === type)

  const addTag = () => {
    const next = newTag.trim()
    if (next && !tags.includes(next)) setTags([...tags, next])
    setNewTag('')
  }

  const buildBody = (formData: FormData): Record<string, unknown> => ({
    name: String(formData.get('name') ?? ''),
    type,
    shortDescription: String(formData.get('shortDescription') ?? ''),
    fullDescription: String(formData.get('fullDescription') ?? ''),
    location: String(formData.get('location') ?? ''),
    website: String(formData.get('website') ?? ''),
    contactEmail: String(formData.get('contactEmail') ?? ''),
    parentEntityId: parentId,
    tags,
    isConfidential,
    visibility: isConfidential ? 'confidential' : visibility,
    ...(() => {
      // Same media parsing as the member edit action: undefined leaves the stored value alone.
      const logo = parseEntityLogoField(formData.get('entityLogoUrl'))
      const gallery = parseEntityGalleryField(
        formData.get('entityImages'),
        formData.get('entityImagesGallery'),
        entity?.gallery ?? [],
      )
      return {
        ...(logo !== undefined ? { logo } : {}),
        ...(gallery !== undefined ? { gallery } : {}),
      }
    })(),
  })

  const request = async (url: string, method: string, body?: unknown) => {
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      const err = new Error(data.error || t('saveFailed')) as Error & { fields?: Record<string, string> }
      err.fields = data.fields
      throw err
    }
    return data
  }

  const persist = async (body: Record<string, unknown>) => {
    setBusy(true)
    setError(null)
    setFieldErrors({})
    try {
      if (mode === 'create') {
        const data = await request('/api/admin/entities', 'POST', {
          ...body,
          ownerId: owner?.id,
          representatives: representatives.map((entry) => ({ userId: entry.userId, role: entry.role })),
          locale,
        })
        router.push(ROUTES.ADMIN_ENTITY(String(data.entity.id), locale))
        return
      }
      const id = entity!.id
      await request(`/api/admin/entities/${id}`, 'PATCH', body)
      if (JSON.stringify(representatives.map((e) => [e.userId, e.role])) !== JSON.stringify((initial?.representatives ?? []).map((e) => [e.userId, e.role]))) {
        await request(`/api/admin/entities/${id}/representatives`, 'PUT', {
          representatives: representatives.map((entry) => ({ userId: entry.userId, role: entry.role })),
        })
      }
      if (owner && owner.id !== entity!.addedBy) {
        await request(`/api/admin/entities/${id}/transfer-owner`, 'POST', { userId: owner.id })
      }
      router.push(ROUTES.ADMIN_ENTITY(id, locale))
      router.refresh()
    } catch (err) {
      setFieldErrors((err as Error & { fields?: Record<string, string> }).fields ?? {})
      setError(err instanceof Error ? err.message : t('saveFailed'))
      setBusy(false)
    }
  }

  const onSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (ownerChanged) {
      // Ownership is a separate, explicit action — confirm before saving.
      setPendingBody(buildBody(new FormData(event.currentTarget)))
      setConfirmTransfer(true)
      return
    }
    void persist(buildBody(new FormData(event.currentTarget)))
  }

  const ownerChanged = mode === 'edit' && Boolean(owner) && owner!.id !== entity!.addedBy

  return (
    <form onSubmit={onSubmit} className="space-y-6" noValidate>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            {mode === 'create' ? t('formNew') : t('formEdit')}
          </h1>
          {entity ? <p className="text-muted-foreground">{entity.name}</p> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" asChild disabled={busy}>
            <Link href={entity ? ROUTES.ADMIN_ENTITY(entity.id, locale) : ROUTES.ADMIN_ENTITIES(locale)}>
              {t('cancel')}
            </Link>
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? t('saving') : t('save')}
          </Button>
        </div>
      </div>

      {error ? (
        <Alert variant="destructive">
          <AlertTitle>{t('invalidFields')}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-2">
        <div className="space-y-6">
          <Section title={t('formIdentity')}>
            <div className="space-y-1.5">
              <Label htmlFor="name">{tFields('name')} *</Label>
              <Input id="name" name="name" required defaultValue={entity?.name} aria-invalid={Boolean(fieldErrors.name)} />
              <FieldError id="name" message={fieldErrors.name} />
            </div>

            <div className="space-y-1.5">
              <Label>{tFields('type')} *</Label>
              <DavinciDroplist
                open={typeOpen}
                onOpenChange={(next) => {
                  setTypeOpen(next)
                  if (!next) setTypeSearch('')
                }}
                title={t('pickType')}
                scopeLabel={t('pickType')}
                search={typeSearch}
                onSearchChange={setTypeSearch}
                filterPlaceholder={tFields('selectType')}
                empty={visibleTypes.length === 0 && !storedTypeUnknown}
                trigger={
                  <DavinciDroplistTrigger open={typeOpen} onClick={() => setTypeOpen(true)} className="justify-start">
                    <Building2 className="size-4 shrink-0 opacity-60" />
                    <span className={cn('truncate', !type && 'text-muted-foreground')}>
                      {type ? typeLabel(type) : tFields('selectType')}
                    </span>
                  </DavinciDroplistTrigger>
                }
              >
                {storedTypeUnknown ? (
                  <DavinciDroplistItem selected={type === entity?.type} onSelect={() => { setType(entity!.type); setTypeOpen(false) }}>
                    {entity?.type}
                  </DavinciDroplistItem>
                ) : null}
                {visibleTypes.map((config) => (
                  <DavinciDroplistItem
                    key={config.id}
                    selected={type === config.id}
                    onSelect={() => {
                      setType(config.id)
                      setTypeOpen(false)
                    }}
                  >
                    {typeLabel(config.id)}
                  </DavinciDroplistItem>
                ))}
              </DavinciDroplist>
              <FieldError id="type" message={fieldErrors.type} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="shortDescription">{tFields('shortDescription')} *</Label>
              <Textarea id="shortDescription" name="shortDescription" required rows={3} defaultValue={entity?.shortDescription} />
              <FieldError id="shortDescription" message={fieldErrors.shortDescription} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="fullDescription">{tFields('fullDescription')}</Label>
              <Textarea id="fullDescription" name="fullDescription" rows={6} defaultValue={entity?.fullDescription ?? ''} />
            </div>

            <div>
              <Label>{tFields('tags')}</Label>
              <div className="space-y-2">
                <div className="flex gap-2">
                  <Input
                    value={newTag}
                    onChange={(e) => setNewTag(e.target.value)}
                    placeholder={tFields('addTag')}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        addTag()
                      }
                    }}
                  />
                  <Button type="button" variant="outline" onClick={addTag}>
                    {tFields('add')}
                  </Button>
                </div>
                {tags.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {tags.map((tag) => (
                      <Badge key={tag} variant="secondary" className="gap-1">
                        {tag}
                        <X className="size-3 cursor-pointer" onClick={() => setTags(tags.filter((item) => item !== tag))} />
                      </Badge>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          </Section>

          <Section title={t('formContact')}>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="location">{tFields('location')} *</Label>
                <Input id="location" name="location" required defaultValue={entity?.location} />
                <FieldError id="location" message={fieldErrors.location} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="website">{tFields('website')}</Label>
                <Input id="website" name="website" type="url" defaultValue={entity?.website ?? ''} />
                <FieldError id="website" message={fieldErrors.website} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="contactEmail">{tFields('contactEmail')}</Label>
                <Input id="contactEmail" name="contactEmail" type="email" defaultValue={entity?.contactEmail ?? ''} />
                <FieldError id="contactEmail" message={fieldErrors.contactEmail} />
              </div>
            </div>
          </Section>

          <Section title={t('formStructure')}>
            <div className="space-y-1.5">
              <Label>{t('pickParent')}</Label>
              <DavinciDroplist
                open={parentOpen}
                onOpenChange={(next) => {
                  setParentOpen(next)
                  if (!next) setParentSearch('')
                }}
                title={t('pickParent')}
                scopeLabel={t('pickParent')}
                search={parentSearch}
                onSearchChange={setParentSearch}
                filterPlaceholder={t('verificationQuickFindPlaceholder')}
                empty={parentOptions.length === 0}
                trigger={
                  <DavinciDroplistTrigger open={parentOpen} onClick={() => setParentOpen(true)} className="justify-start">
                    <span className={cn('truncate', !parentId && 'text-muted-foreground')}>
                      {parentId
                        ? parentOptions.find((o) => o.id === parentId)?.name ?? initial?.parentName ?? parentId
                        : t('pickParentPlaceholder')}
                    </span>
                  </DavinciDroplistTrigger>
                }
              >
                <DavinciDroplistItem selected={!parentId} onSelect={() => { setParentId(null); setParentOpen(false) }}>
                  <span className="text-muted-foreground">{t('pickParentPlaceholder')}</span>
                </DavinciDroplistItem>
                {parentOptions.map((option) => (
                  <DavinciDroplistItem
                    key={option.id}
                    selected={parentId === option.id}
                    onSelect={() => {
                      setParentId(option.id)
                      setParentOpen(false)
                    }}
                  >
                    {option.name}
                  </DavinciDroplistItem>
                ))}
              </DavinciDroplist>
              <FieldError id="parentEntityId" message={fieldErrors.parentEntityId} />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>{t('visibility')}</Label>
                <Select
                  value={isConfidential ? 'confidential' : visibility}
                  onValueChange={(value) => {
                    if (!isVisibilityValue(value)) return
                    setVisibility(value)
                    setIsConfidential(value === 'confidential')
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {VISIBILITY_VALUES.map((value) => (
                      <SelectItem key={value} value={value}>
                        {t(VISIBILITY_LABEL_KEY[value])}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <label className="flex items-center gap-2 self-end pb-2.5 text-sm font-medium">
                <Checkbox checked={isConfidential} onCheckedChange={(checked) => setIsConfidential(checked === true)} />
                {tFields('markAsConfidential')}
              </label>
            </div>
          </Section>

          <Section title={t('formMedia')}>
            <EntityMediaFields
              locale={locale}
              entityId={entity?.id}
              initialLogo={typeof entity?.logo === 'string' ? entity.logo : ''}
              initialGallery={entity?.gallery}
            />
          </Section>
        </div>

        <div className="space-y-6">
          <Section title={t('formPeople')}>
            <div className="space-y-1.5">
              <Label>{t('ownerRequired')} *</Label>
              <UserPicker
                value={owner}
                onChange={setOwner}
                title={t('pickOwnerTitle')}
                placeholder={t('pickUser')}
                disabled={busy}
              />
              <FieldError id="ownerId" message={fieldErrors.ownerId} />
            </div>
            <div className="space-y-1.5 border-t border-border/60 pt-4">
              <Label>{t('reps')}</Label>
              <RepresentativesEditor value={representatives} onChange={setRepresentatives} ownerId={owner?.id ?? null} disabled={busy} />
            </div>
          </Section>
        </div>
      </div>

      <ConfirmDialog
        open={confirmTransfer}
        onOpenChange={(open) => {
          setConfirmTransfer(open)
          if (!open) setPendingBody(null)
        }}
        title={t('transferOwnership')}
        description={t('transferConfirm', { name: owner?.name || owner?.email || owner?.id || '' })}
        confirmLabel={t('save')}
        onConfirm={() => {
          setConfirmTransfer(false)
          if (pendingBody) void persist(pendingBody)
          setPendingBody(null)
        }}
      />
    </form>
  )
}
