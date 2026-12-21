'use client'

import { useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { saveWarehousePriorityAction } from '@/app/_actions/admin-store-erp'

export function WarehousePriorityForm({
  warehouseId,
  priority,
}: {
  warehouseId: string
  priority?: number
}) {
  const t = useTranslations('modules.admin.storeHub')
  const [value, setValue] = useState(priority == null ? '' : String(priority))
  const [pending, startTransition] = useTransition()
  const [message, setMessage] = useState<string | null>(null)

  return (
    <div className="space-y-2 max-w-xs">
      <Label htmlFor="warehouse-priority">{t('warehousePriority')}</Label>
      <Input
        id="warehouse-priority"
        inputMode="numeric"
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
      <p className="text-sm text-muted-foreground">{t('warehousePriorityHint')}</p>
      <Button
        type="button"
        variant="outline"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            try {
              const trimmed = value.trim()
              await saveWarehousePriorityAction({
                warehouseId,
                priority: trimmed === '' ? null : Number(trimmed),
              })
              setMessage(t('saved'))
            } catch {
              setMessage(t('saveFailed'))
            }
          })
        }
      >
        {pending ? t('saving') : t('save')}
      </Button>
      {message ? <p className="text-sm text-muted-foreground">{message}</p> : null}
    </div>
  )
}
