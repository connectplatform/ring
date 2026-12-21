'use client'

import { useCallback, useRef, useState } from 'react'
import { Loader2, Send } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useVendorProductDraft } from '@/features/store/context/vendor-product-draft-context'
import type { VendorDraftPatch } from '@/features/store/lib/vendor-draft-patch'
import { cn } from '@/lib/utils'

type Turn = { id: string; role: 'user' | 'assistant'; content: string }

export function VendorDraftChatPanel({ className }: { className?: string }) {
  const draft = useVendorProductDraft()
  const t = useTranslations('vendor.products.draftChat')
  const [turns, setTurns] = useState<Turn[]>([])
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const endRef = useRef<HTMLDivElement>(null)

  const onSend = useCallback(async () => {
    const content = text.trim()
    if (!content || sending || !draft) return
    setText('')
    setError(null)
    const userTurn: Turn = { id: `u_${Date.now()}`, role: 'user', content }
    const history = turns.map((turn) => ({ role: turn.role, content: turn.content }))
    setTurns((current) => [...current, userTurn])
    setSending(true)
    try {
      const response = await fetch('/api/vendor/draft-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content,
          vendorEntityId: draft.vendorEntityId,
          draft: draft.read(),
          history,
        }),
      })
      const payload = (await response.json()) as {
        success?: boolean
        reply?: string
        draftPatch?: VendorDraftPatch | null
        offline?: boolean
        error?: string
      }
      if (!response.ok || !payload.success) {
        setError(payload.error || t('error'))
        return
      }
      if (payload.offline) {
        setTurns((current) => [
          ...current,
          { id: `a_${Date.now()}`, role: 'assistant', content: t('unavailable') },
        ])
        return
      }
      if (payload.draftPatch && Object.keys(payload.draftPatch).length > 0) {
        draft.apply(payload.draftPatch)
      }
      const reply = payload.reply?.trim() || (payload.draftPatch ? t('applied') : t('error'))
      setTurns((current) => [...current, { id: `a_${Date.now()}`, role: 'assistant', content: reply }])
      endRef.current?.scrollIntoView({ behavior: 'smooth' })
    } catch {
      setError(t('error'))
    } finally {
      setSending(false)
    }
  }, [draft, sending, t, text, turns])

  if (!draft) return null

  return (
    <div className={cn('flex h-full min-h-0 flex-col rounded-lg border bg-background', className)}>
      <div className="border-b px-3 py-2">
        <p className="text-sm font-medium">{t('title')}</p>
        <p className="text-xs text-muted-foreground">{draft.vendorName || t('hint')}</p>
      </div>
      <ScrollArea className="min-h-0 flex-1 px-3 py-2">
        <div className="space-y-3 py-2">
          {turns.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('hint')}</p>
          ) : (
            turns.map((turn) => (
              <div
                key={turn.id}
                className={cn(
                  'rounded-lg px-3 py-2 text-sm',
                  turn.role === 'user' ? 'ml-6 bg-primary text-primary-foreground' : 'mr-6 bg-muted',
                )}
              >
                {turn.content}
              </div>
            ))
          )}
          {sending ? (
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-3 w-3 animate-spin" />
              {t('loading')}
            </p>
          ) : null}
          <div ref={endRef} />
        </div>
      </ScrollArea>
      {error ? <p className="px-3 text-xs text-destructive">{error}</p> : null}
      <div className="flex items-end gap-2 border-t p-3">
        <Textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={t('placeholder')}
          className="min-h-[44px] max-h-28 resize-none"
          disabled={sending}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault()
              void onSend()
            }
          }}
        />
        <Button type="button" size="icon" disabled={sending || !text.trim()} onClick={() => void onSend()} aria-label={t('send')}>
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </Button>
      </div>
    </div>
  )
}
