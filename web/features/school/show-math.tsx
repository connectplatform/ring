'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { cn } from '@/lib/utils'

export type MathStep = {
  label: string
  value: string | number
  detail?: string
}

type ShowMathProps = {
  steps: MathStep[]
  className?: string
}

export function ShowMath({ steps, className }: ShowMathProps) {
  const t = useTranslations('modules.messenger')
  const [open, setOpen] = useState(false)

  if (!steps.length) return null

  return (
    <div className={cn('text-sm', className)}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="text-primary underline-offset-4 hover:underline"
      >
        {open ? t('school.hideMath') : t('school.showMath')}
      </button>
      {open && (
        <ol className="mt-3 space-y-2 border-l-2 border-muted pl-4">
          {steps.map((step, i) => {
            const label =
              step.label.includes('.') && !step.label.includes(' ')
                ? t(step.label)
                : step.label
            return (
            <li key={`${step.label}-${i}`}>
              <span className="font-medium">{label}: </span>
              <span>{step.value}</span>
              {step.detail ? (
                <span className="block text-muted-foreground text-xs">{step.detail}</span>
              ) : null}
            </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}
