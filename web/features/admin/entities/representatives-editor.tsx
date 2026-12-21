'use client'

import { useState } from 'react'
import { Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { UserAvatar, userDisplayName, useEntitiesAdminT, type AdminUserLite } from '@/features/admin/entities/admin-entity-shared'
import { UserPicker } from '@/features/admin/entities/user-picker'

export type RepresentativeDraft = {
  userId: string
  role: 'ADMIN' | 'MEMBER' | 'warehouse-manager'
  user: AdminUserLite
}

/**
 * Controlled representative list (everyone except the owner, who is implied by `addedBy`).
 * The parent form owns the draft list and persists it on save.
 */
export function RepresentativesEditor({
  value,
  onChange,
  ownerId,
  disabled,
}: {
  value: RepresentativeDraft[]
  onChange: (next: RepresentativeDraft[]) => void
  ownerId: string | null
  disabled?: boolean
}) {
  const t = useEntitiesAdminT()
  const [adding, setAdding] = useState(false)

  const setRole = (userId: string, role: 'ADMIN' | 'MEMBER' | 'warehouse-manager') => {
    onChange(value.map((entry) => (entry.userId === userId ? { ...entry, role } : entry)))
  }

  return (
    <div className="space-y-3">
      {value.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('addRepresentative')}</p>
      ) : (
        <ul className="divide-y divide-border/60">
          {value.map((entry) => (
            <li key={entry.userId} className="flex flex-wrap items-center gap-3 py-2.5">
              <UserAvatar user={entry.user} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{userDisplayName(entry.user, t('userUnknown'))}</div>
                {entry.user.email ? (
                  <div className="truncate text-xs text-muted-foreground">{entry.user.email}</div>
                ) : null}
              </div>
              <Select
                value={entry.role}
                onValueChange={(role) =>
                  setRole(entry.userId, role as 'ADMIN' | 'MEMBER' | 'warehouse-manager')
                }
                disabled={disabled}
              >
                <SelectTrigger className="w-36" aria-label={t('representativeRole')}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ADMIN">{t('roleAdmin')}</SelectItem>
                  <SelectItem value="MEMBER">{t('roleMember')}</SelectItem>
                  <SelectItem value="warehouse-manager">{t('roleWarehouseManager')}</SelectItem>
                </SelectContent>
              </Select>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={disabled}
                aria-label={t('removeRepresentative')}
                onClick={() => onChange(value.filter((item) => item.userId !== entry.userId))}
              >
                <X className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex items-center gap-3">
        {adding ? (
          <div className="min-w-0 flex-1 space-y-1">
            <Label className="text-xs text-muted-foreground">{t('pickUser')}</Label>
            <UserPicker
              value={null}
              title={t('pickUserTitle')}
              placeholder={t('pickUser')}
              excludeIds={[...(ownerId ? [ownerId] : []), ...value.map((entry) => entry.userId)]}
              onChange={(user) => {
                setAdding(false)
                if (!user) return
                onChange([...value, { userId: user.id, role: 'MEMBER', user }])
              }}
            />
          </div>
        ) : (
          <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => setAdding(true)}>
            <Plus className="mr-1 size-4" />
            {t('addRepresentative')}
          </Button>
        )}
      </div>
    </div>
  )
}
