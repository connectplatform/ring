'use client'

import React, { useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { davinciGlassSurface } from '@/lib/ui/davinci'
import { DistrictSelect, listCityDistricts } from '@/components/profile/district-select'
import { OrganizationEntitySelect } from '@/components/profile/organization-entity-select'
import { PositionTagCloud } from '@/components/profile/position-tag-cloud'
import { SkillsTagCloud } from '@/components/profile/skills-tag-cloud'
import { PhoneOtpPanel } from '@/features/auth/components/phone-otp-panel'
import { isTelegramLinked } from '@/lib/auth/telegram-profile'
import type { AuthUser } from '@/features/auth/types'

export type ProfilePatch = Record<string, unknown>

interface ProfileUnfilledInboxProps {
  user: AuthUser
  realEmail: string | null
  hasPhoto: boolean
  onSave: (patch: ProfilePatch) => Promise<boolean>
  onDismiss: (blockId: string) => Promise<boolean>
  onOpenUsername: () => void
  onOpenEmail: () => void
  onOpenLocation: () => void
  onOpenTimezone: () => void
  onOpenTelegram: () => void
  onAvatarFile: (file: File) => void
}

function textOf(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function dismissalsOf(user: AuthUser): string[] {
  const raw = user.profilePromptDismissals
  if (!Array.isArray(raw)) return []
  return raw.filter((id): id is string => typeof id === 'string')
}

function BlockCloseButton({
  onDismiss,
  busy,
}: {
  onDismiss: () => void
  busy: boolean
}) {
  const t = useTranslations('modules.profile')
  return (
    <button
      type="button"
      onClick={onDismiss}
      disabled={busy}
      aria-label={t('closeAndDismiss')}
      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-50"
    >
      <X className="h-4 w-4" />
    </button>
  )
}

function BlockFrame({
  title,
  tabLabel,
  onDismiss,
  busy,
  children,
}: {
  title: string
  tabLabel: string
  onDismiss: () => void
  busy: boolean
  children: React.ReactNode
}) {
  const t = useTranslations('modules.profile')
  return (
    <section className={cn(davinciGlassSurface, 'space-y-2 p-3')}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium">{title}</p>
          <p className="text-xs text-muted-foreground">{t('fromTab', { tab: tabLabel })}</p>
        </div>
        <BlockCloseButton onDismiss={onDismiss} busy={busy} />
      </div>
      {children}
    </section>
  )
}

function BlockActions({
  onSave,
  busy,
  saveDisabled = false,
}: {
  onSave: () => void
  busy: boolean
  saveDisabled?: boolean
}) {
  const t = useTranslations('modules.profile')
  return (
    <Button type="button" size="sm" onClick={onSave} disabled={busy || saveDisabled}>
      {t('save')}
    </Button>
  )
}

export function ProfileUnfilledInbox({
  user,
  realEmail,
  hasPhoto,
  onSave,
  onDismiss,
  onOpenUsername,
  onOpenEmail,
  onOpenLocation,
  onOpenTimezone,
  onOpenTelegram,
  onAvatarFile,
}: ProfileUnfilledInboxProps) {
  const t = useTranslations('modules.profile')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [nameDraft, setNameDraft] = useState(textOf(user.name))
  const [bioDraft, setBioDraft] = useState(textOf(user.bio))
  const [districtDraft, setDistrictDraft] = useState(textOf(user.cultural?.district))

  const dismissed = useMemo(() => new Set(dismissalsOf(user)), [user])
  const cityHasDistricts = listCityDistricts().length > 0

  const run = async (id: string, task: () => Promise<boolean>) => {
    setBusyId(id)
    try {
      await task()
    } finally {
      setBusyId(null)
    }
  }

  const blocks: Array<{ id: string; node: React.ReactNode } | null> = [
    !textOf(user.name)
      ? {
          id: 'name',
          node: (
            <BlockFrame
              title={t('addName')}
              tabLabel={t('overview')}
              busy={busyId === 'name'}
              onDismiss={() => void run('name', () => onDismiss('name'))}
            >
              <Input
                value={nameDraft}
                onChange={(event) => setNameDraft(event.target.value)}
                placeholder={t('namePlaceholder')}
              />
              <BlockActions
                busy={busyId === 'name'}
                saveDisabled={!nameDraft.trim()}
                onSave={() =>
                  void run('name', () => onSave({ name: nameDraft.trim() }))
                }
              />
            </BlockFrame>
          ),
        }
      : null,
    !textOf(user.username)
      ? {
          id: 'username',
          node: (
            <BlockFrame
              title={t('username')}
              tabLabel={t('communications')}
              busy={busyId === 'username'}
              onDismiss={() => void run('username', () => onDismiss('username'))}
            >
              <Button type="button" size="sm" onClick={onOpenUsername}>
                {t('setUsername')}
              </Button>
            </BlockFrame>
          ),
        }
      : null,
    !hasPhoto
      ? {
          id: 'photo',
          node: (
            <BlockFrame
              title={t('addPhoto')}
              tabLabel={t('overview')}
              busy={busyId === 'photo'}
              onDismiss={() => void run('photo', () => onDismiss('photo'))}
            >
              <Input
                type="file"
                accept="image/*"
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  if (file) onAvatarFile(file)
                }}
              />
            </BlockFrame>
          ),
        }
      : null,
    !realEmail
      ? {
          id: 'email',
          node: (
            <BlockFrame
              title={t('email')}
              tabLabel={t('communications')}
              busy={busyId === 'email'}
              onDismiss={() => void run('email', () => onDismiss('email'))}
            >
              <Button type="button" size="sm" onClick={onOpenEmail}>
                {t('linkEmail')}
              </Button>
            </BlockFrame>
          ),
        }
      : null,
    !textOf(user.phoneNumber)
      ? {
          id: 'phone',
          node: (
            <PhoneOtpPanel
              initialPhone={user.phoneNumber || user.communication?.phoneNumber || null}
              phoneVerifiedAt={user.phoneVerifiedAt || null}
              dismissDisabled={busyId === 'phone'}
              onDismiss={() => void run('phone', () => onDismiss('phone'))}
              className={cn(davinciGlassSurface, 'border-0')}
            />
          ),
        }
      : null,
    !isTelegramLinked(user.communication)
      ? {
          id: 'telegram',
          node: (
            <BlockFrame
              title={t('telegramAccount')}
              tabLabel={t('communications')}
              busy={busyId === 'telegram'}
              onDismiss={() => void run('telegram', () => onDismiss('telegram'))}
            >
              <Button type="button" size="sm" onClick={onOpenTelegram}>
                {t('addTelegramAccount')}
              </Button>
            </BlockFrame>
          ),
        }
      : null,
    !textOf(user.bio)
      ? {
          id: 'bio',
          node: (
            <BlockFrame
              title={t('bio')}
              tabLabel={t('professional')}
              busy={busyId === 'bio'}
              onDismiss={() => void run('bio', () => onDismiss('bio'))}
            >
              <Textarea
                value={bioDraft}
                onChange={(event) => setBioDraft(event.target.value)}
                rows={3}
              />
              <BlockActions
                busy={busyId === 'bio'}
                saveDisabled={!bioDraft.trim()}
                onSave={() => void run('bio', () => onSave({ bio: bioDraft.trim() }))}
              />
            </BlockFrame>
          ),
        }
      : null,
    !textOf(user.organization)
      ? {
          id: 'organization',
          node: (
            <BlockFrame
              title={t('organization')}
              tabLabel={t('professional')}
              busy={busyId === 'organization'}
              onDismiss={() => void run('organization', () => onDismiss('organization'))}
            >
              <OrganizationEntitySelect value="" onSaved={() => undefined} />
            </BlockFrame>
          ),
        }
      : null,
    !textOf(user.position)
      ? {
          id: 'position',
          node: (
            <BlockFrame
              title={t('position')}
              tabLabel={t('professional')}
              busy={busyId === 'position'}
              onDismiss={() => void run('position', () => onDismiss('position'))}
            >
              <PositionTagCloud value="" onSaved={() => undefined} />
            </BlockFrame>
          ),
        }
      : null,
    !user.skills?.length
      ? {
          id: 'skills',
          node: (
            <BlockFrame
              title={t('skillsExpertise')}
              tabLabel={t('professional')}
              busy={busyId === 'skills'}
              onDismiss={() => void run('skills', () => onDismiss('skills'))}
            >
              <SkillsTagCloud value={[]} onSaved={() => undefined} />
            </BlockFrame>
          ),
        }
      : null,
    !textOf(user.cultural?.country)
      ? {
          id: 'country',
          node: (
            <BlockFrame
              title={t('country')}
              tabLabel={t('regional')}
              busy={busyId === 'country'}
              onDismiss={() => void run('country', () => onDismiss('country'))}
            >
              <Button type="button" size="sm" variant="outline" onClick={onOpenLocation}>
                {t('selectLocation')}
              </Button>
            </BlockFrame>
          ),
        }
      : null,
    !textOf(user.cultural?.timezone)
      ? {
          id: 'timezone',
          node: (
            <BlockFrame
              title={t('timezone')}
              tabLabel={t('regional')}
              busy={busyId === 'timezone'}
              onDismiss={() => void run('timezone', () => onDismiss('timezone'))}
            >
              <Button type="button" size="sm" variant="outline" onClick={onOpenTimezone}>
                {t('selectTimezone')}
              </Button>
            </BlockFrame>
          ),
        }
      : null,
    cityHasDistricts && !textOf(user.cultural?.district)
      ? {
          id: 'district',
          node: (
            <BlockFrame
              title={t('district')}
              tabLabel={t('regional')}
              busy={busyId === 'district'}
              onDismiss={() => void run('district', () => onDismiss('district'))}
            >
              <DistrictSelect value={districtDraft} onChange={setDistrictDraft} />
              <BlockActions
                busy={busyId === 'district'}
                saveDisabled={!districtDraft.trim()}
                onSave={() =>
                  void run('district', () =>
                    onSave({ cultural: { district: districtDraft.trim() } }),
                  )
                }
              />
            </BlockFrame>
          ),
        }
      : null,
  ]

  const visible = blocks.filter((block): block is { id: string; node: React.ReactNode } => {
    if (!block) return false
    return !dismissed.has(block.id)
  })

  if (visible.length === 0) return null

  return (
    <div className="space-y-3">
      <div>
        <h2 className="text-base font-semibold">{t('unfilledTitle')}</h2>
        <p className="text-sm text-muted-foreground">{t('unfilledHint')}</p>
      </div>
      {visible.map((block) => (
        <div key={block.id}>{block.node}</div>
      ))}
    </div>
  )
}
