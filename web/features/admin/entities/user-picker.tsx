'use client'

import { useEffect, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import {
  DavinciDroplist,
  DavinciDroplistItem,
  DavinciDroplistTrigger,
} from '@/components/ui/davinci-droplist'
import { userDisplayName, useDebouncedValue, type AdminUserLite } from '@/features/admin/entities/admin-entity-shared'

/** Option shape returned by GET /api/admin/entities/users. */
interface UserOption extends AdminUserLite {}

/**
 * Searchable user picker (davinci-droplist over FsModal) backed by the admin user search.
 * Remote search by name, username or email; closes on pick (v1 single-select).
 */
export function UserPicker({
  value,
  onChange,
  title,
  placeholder,
  excludeIds = [],
  disabled,
}: {
  value: AdminUserLite | null
  onChange: (user: AdminUserLite | null) => void
  title: string
  placeholder: string
  excludeIds?: string[]
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [options, setOptions] = useState<UserOption[]>([])
  const [loading, setLoading] = useState(false)
  const debouncedSearch = useDebouncedValue(search, 300)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    if (debouncedSearch.trim().length < 2) {
      setOptions([])
      return
    }
    setLoading(true)
    fetch(`/api/admin/entities/users?q=${encodeURIComponent(debouncedSearch.trim())}`)
      .then(async (res) => (res.ok ? res.json() : { users: [] }))
      .then((data) => {
        if (!cancelled) setOptions(Array.isArray(data.users) ? data.users : [])
      })
      .catch(() => {
        if (!cancelled) setOptions([])
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [debouncedSearch, open])

  const visible = options.filter((option) => !excludeIds.includes(option.id))

  return (
    <DavinciDroplist
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setSearch('')
      }}
      title={title}
      scopeLabel={title}
      search={search}
      onSearchChange={setSearch}
      filterPlaceholder={placeholder}
      empty={visible.length === 0}
      emptyMessage={loading ? '…' : undefined}
      trigger={
        <DavinciDroplistTrigger
          open={open}
          disabled={disabled}
          onClick={() => setOpen(true)}
          className="justify-between"
        >
          <span className="truncate">
            {value ? userDisplayName(value, placeholder) : <span className="text-muted-foreground">{placeholder}</span>}
          </span>
          <ChevronDown className="size-4 shrink-0 opacity-60" />
        </DavinciDroplistTrigger>
      }
    >
      {visible.map((option) => (
        <DavinciDroplistItem
          key={option.id}
          selected={value?.id === option.id}
          onSelect={() => {
            onChange(option)
            setOpen(false)
          }}
        >
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{userDisplayName(option, '…')}</span>
            {option.email ? (
              <span className="block truncate text-xs text-muted-foreground">{option.email}</span>
            ) : null}
          </span>
        </DavinciDroplistItem>
      ))}
    </DavinciDroplist>
  )
}
