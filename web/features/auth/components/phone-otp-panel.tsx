'use client'

import { useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { confirmPhoneOtp, startPhoneOtp } from '@/app/_actions/phone-otp'
import { suggestedPhonePrefix } from '@/lib/phone/suggested-prefix'
import { cn } from '@/lib/utils'

interface PhoneOtpPanelProps {
  initialPhone?: string | null
  phoneVerifiedAt?: string | null
  onDismiss?: () => void
  dismissDisabled?: boolean
  className?: string
}

export function PhoneOtpPanel({
  initialPhone,
  phoneVerifiedAt,
  onDismiss,
  dismissDisabled = false,
  className,
}: PhoneOtpPanelProps) {
  const t = useTranslations('modules.auth.phoneOtp')
  const tProfile = useTranslations('modules.profile')
  const prefix = suggestedPhonePrefix()
  const [phone, setPhone] = useState(initialPhone?.trim() || prefix)
  const [code, setCode] = useState('')
  const [step, setStep] = useState<'phone' | 'code'>('phone')
  const [verifiedAt, setVerifiedAt] = useState<string | null>(phoneVerifiedAt || null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()
  const verified = Boolean(verifiedAt)

  const handleSend = () => {
    startTransition(async () => {
      setError(null)
      setMessage(null)
      const result = await startPhoneOtp(phone)
      if (!result.success) {
        setError(result.error)
        return
      }
      setPhone(result.phone)
      setVerifiedAt(null)
      setStep('code')
      setMessage(
        result.provider === 'whatsapp' ? t('codeSentWhatsApp') : t('codeSent'),
      )
    })
  }

  const handleConfirm = () => {
    startTransition(async () => {
      setError(null)
      setMessage(null)
      const result = await confirmPhoneOtp(code)
      if (!result.success) {
        setError(result.error)
        return
      }
      setVerifiedAt(result.phoneVerifiedAt)
      setPhone(result.phone)
      setMessage(t('verified'))
      setStep('phone')
      setCode('')
    })
  }

  return (
    <div className={cn('space-y-2 rounded-lg border border-border/60 p-3', className)}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{t('title')}</h3>
        <div className="flex items-center gap-1.5">
          {verified ? (
            <Badge variant="outline" className="border-green-600 text-green-700">
              {t('verifiedBadge')}
            </Badge>
          ) : (
            <Badge variant="outline" className="border-amber-600 text-amber-700">
              {t('unverifiedBadge')}
            </Badge>
          )}
          {onDismiss ? (
            <button
              type="button"
              onClick={onDismiss}
              disabled={dismissDisabled}
              aria-label={tProfile('closeAndDismiss')}
              className="inline-flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-50"
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Label htmlFor="phone-otp" className="sr-only">
          {t('phoneLabel')}
        </Label>
        <Input
          id="phone-otp"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder={prefix}
          inputMode="tel"
          autoComplete="tel"
          disabled={isPending}
          className="h-8 flex-1 px-2 text-sm"
        />
        {step === 'phone' ? (
          <Button
            type="button"
            size="sm"
            className="h-8 shrink-0 px-3"
            onClick={handleSend}
            disabled={isPending}
          >
            {t('sendCode')}
          </Button>
        ) : null}
      </div>

      {step === 'code' && (
        <div className="flex items-center gap-2">
          <Label htmlFor="phone-otp-code" className="sr-only">
            {t('codeLabel')}
          </Label>
          <Input
            id="phone-otp-code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="••••••"
            inputMode="numeric"
            disabled={isPending}
            className="h-8 flex-1 px-2 text-sm"
          />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="h-8 shrink-0 px-3"
            onClick={handleConfirm}
            disabled={isPending || code.trim().length < 4}
          >
            {t('confirmCode')}
          </Button>
        </div>
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}
      {message && <p className="text-sm text-muted-foreground">{message}</p>}
    </div>
  )
}
