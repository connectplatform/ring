'use client'

import { Headset } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useProductAgentChatContext } from '@/features/store/context/product-agent-chat-context'
import { cn } from '@/lib/utils'

/** Cart-cluster opener for the existing product-agent shell. Must sit under ProductAgentChatProvider. */
export default function FloatingAgentButton({ className }: { className?: string }) {
  const t = useTranslations('modules.store')
  const { open, setOpen, unreadCount } = useProductAgentChatContext()

  return (
    <button
      type="button"
      data-floating-agent-button=""
      onClick={() => setOpen(!open)}
      aria-label={t('product.agentRailLabel')}
      aria-expanded={open}
      aria-controls="product-agent-chat-shell"
      aria-pressed={open}
      title={t('product.agentRailLabel')}
      className={cn(
        'relative flex h-14 w-14 items-center justify-center rounded-full p-0',
        'bg-primary text-primary-foreground shadow-lg transition-all duration-200 hover:bg-primary/90',
        className,
      )}
    >
      <Headset className="h-6 w-6 stroke-current" aria-hidden />
      <span
        aria-hidden
        className="absolute bottom-0 right-0 h-4 w-4 rounded-full border-2 border-background bg-green-500 shadow"
      />
      {!open && unreadCount > 0 ? (
        <span
          data-unread-count={unreadCount}
          className="absolute -right-1 -top-1 flex h-[24px] min-w-[24px] items-center justify-center rounded-full border-2 border-background bg-destructive px-1.5 text-xs font-bold text-destructive-foreground"
        >
          {unreadCount > 99 ? '99+' : unreadCount}
        </span>
      ) : null}
    </button>
  )
}
