'use client'

/**
 * Product agent chat shell.
 * Overlay below the lg breakpoint. Desktop store and product pages use the right rail.
 */

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { ArrowLeft, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ProductAgentChatPanel } from '@/features/store/components/product-agent-chat-panel'
import { useProductAgentChatContext } from '@/features/store/context/product-agent-chat-context'
import type { Locale } from '@/i18n/shared'
import { cn } from '@/lib/utils'

export function ProductAgentChatShell({
  locale,
  contextLabel = '',
}: {
  locale: Locale
  contextLabel?: string
}) {
  const t = useTranslations('modules.store')
  const router = useRouter()
  const { open, setOpen, productId, productName, scope } = useProductAgentChatContext()
  const title =
    scope === 'home'
      ? t('product.homeAssistant')
      : scope === 'store'
        ? t('product.shopAssistant')
        : productName

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      const buttons = document.querySelectorAll<HTMLButtonElement>('[data-floating-agent-button]')
      const visible = [...buttons].find((button) => button.getClientRects().length > 0)
      visible?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, setOpen])

  return (
    <>
    <div
      className={cn(
        'fixed inset-0 z-[9050] bg-black/50 backdrop-blur-sm transition-opacity duration-300 lg:hidden',
        open ? 'opacity-100' : 'pointer-events-none opacity-0',
      )}
      onClick={() => setOpen(false)}
      aria-hidden={!open}
    />
    <div
      id="product-agent-chat-shell"
      className={cn(
        'fixed top-0 right-0 z-[9100] flex h-[100dvh] w-[85%] max-w-[100vw] flex-col border-l bg-background shadow-2xl transition-transform duration-300 ease-in-out md:w-[380px] lg:hidden',
        open ? 'translate-x-0' : 'pointer-events-none translate-x-full',
      )}
      aria-hidden={!open}
    >
      <div className="flex shrink-0 items-center gap-2 border-b px-3 py-2">
        <Button type="button" variant="ghost" size="icon" onClick={() => router.back()} aria-label="Back">
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">
            {scope === 'home'
              ? t('product.homeAssistant')
              : scope === 'store'
                ? t('product.shopAssistant')
                : t('product.aiSalesAssistant')}
          </p>
          {(scope === 'product' ? productName : contextLabel) ? (
            <p className="truncate text-xs text-muted-foreground">
              {scope === 'product' ? productName : contextLabel}
            </p>
          ) : null}
        </div>
        <Button type="button" variant="ghost" size="icon" onClick={() => setOpen(false)} aria-label={t('product.close')}>
          <X className="h-4 w-4" />
        </Button>
      </div>
      <ProductAgentChatPanel
        scope={scope}
        productId={productId}
        productName={productName || title}
        contextLabel={contextLabel}
        locale={locale}
        showCartSummary={scope === 'product'}
      />
    </div>
    </>
  )
}
