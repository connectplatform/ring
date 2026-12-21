'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { Loader2, Plus, Send, Sparkles } from 'lucide-react'
import { useTranslations } from 'next-intl'
import UnifiedLoginInline from '@/features/auth/components/unified-login-inline'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { MessageBubble } from '@/features/chat/components/message-bubble'
import { STORE_AGENT_SENDER_ID } from '@/features/store/lib/product-agent-constants'
import { HOME_AGENT_SENDER_ID } from '@/features/home/lib/home-agent-constants'
import {
  productAgentChatEndpoint,
  type ProductAgentChatScope,
} from '@/features/store/lib/product-agent-chat-endpoint'
import { withProductAgentChatOpen } from '@/features/store/lib/product-agent-chat-url'
import { rememberProductAgentContext } from '@/features/store/components/product-agent-cart-summary'
import { ProductAgentCartSummaryBar } from '@/features/store/components/product-agent-cart-summary'
import { stripProductCardMarkersForDisplay } from '@/features/chat/lib/product-card-marker'
import { useProductAgentChat } from '@/hooks/use-product-agent-chat'
import { useOptionalProductAgentChatContext } from '@/features/store/context/product-agent-chat-context'
import { ROUTES } from '@/constants/routes'
import type { Locale } from '@/i18n/shared'
import type { Message } from '@/features/chat/types'
import { cn } from '@/lib/utils'

type LocalMsg = Pick<
  Message,
  'id' | 'conversationId' | 'senderId' | 'senderName' | 'content' | 'type' | 'status' | 'timestamp'
>

function QuickOptionMenu({
  label,
  options,
  disabled,
  onPick,
}: {
  label: string
  options: string[]
  disabled?: boolean
  onPick: (option: string) => void
}) {
  const [open, setOpen] = useState(false)
  return (
    <div className="relative shrink-0">
      {open ? (
        <div
          role="menu"
          aria-label={label}
          className="absolute bottom-full left-0 z-20 mb-2 w-[min(18rem,calc(100vw-4rem))] overflow-hidden rounded-2xl border bg-background shadow-lg"
        >
          {options.map((option) => (
            <button
              key={option}
              type="button"
              role="menuitem"
              className="flex w-full px-4 py-3 text-left text-sm hover:bg-muted"
              onClick={() => {
                setOpen(false)
                onPick(option)
              }}
            >
              {option}
            </button>
          ))}
        </div>
      ) : null}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={disabled}
        aria-expanded={open}
        aria-label={label}
        className="h-9 w-9 shrink-0 rounded-full p-0 text-foreground"
        onClick={() => setOpen((value) => !value)}
      >
        <Plus className={cn('h-5 w-5 transition-transform', open && 'rotate-45')} />
      </Button>
    </div>
  )
}

const MAX_PROMPT_ROWS = 20

function fitPromptHeight(el: HTMLTextAreaElement) {
  el.style.height = '0px'
  const line = Number.parseFloat(window.getComputedStyle(el).lineHeight) || 20
  const max = line * MAX_PROMPT_ROWS
  const next = Math.min(el.scrollHeight, max)
  el.style.height = `${Math.max(next, line)}px`
  el.style.overflowY = el.scrollHeight > max ? 'auto' : 'hidden'
}

function AgentPromptBar({
  value,
  onChange,
  onSend,
  placeholder,
  disabled,
  sending,
  quickLabel,
  quickOptions,
  onPick,
  sendLabel,
}: {
  value: string
  onChange: (value: string) => void
  onSend: () => void
  placeholder: string
  disabled?: boolean
  sending?: boolean
  quickLabel: string
  quickOptions: string[]
  onPick: (option: string) => void
  sendLabel: string
}) {
  const fieldRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (fieldRef.current) fitPromptHeight(fieldRef.current)
  }, [value])

  return (
    <div
      className="flex items-end gap-1 border border-border/80 bg-muted/60 px-1.5 py-1.5 text-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
      style={{ borderRadius: 99 }}
    >
      <QuickOptionMenu
        label={quickLabel}
        options={quickOptions}
        disabled={disabled}
        onPick={onPick}
      />
      <textarea
        ref={fieldRef}
        rows={1}
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        aria-label={placeholder}
        className="min-h-5 w-full flex-1 resize-none bg-transparent px-1 py-1.5 text-sm leading-5 text-foreground outline-none placeholder:text-muted-foreground"
        onChange={(event) => {
          onChange(event.target.value)
          fitPromptHeight(event.currentTarget)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault()
            onSend()
          }
        }}
      />
      <button
        type="button"
        disabled={disabled || !value.trim()}
        onClick={onSend}
        aria-label={sendLabel}
        className="mb-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-foreground text-background disabled:opacity-40"
      >
        {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
      </button>
    </div>
  )
}

export function ProductAgentChatPanel({
  productId = '',
  productName,
  locale,
  className,
  showCartSummary = false,
  scope = 'product',
  contextLabel = '',
}: {
  productId?: string
  productName: string
  locale: Locale
  className?: string
  /** When true, render floating cart bar inside the panel (e.g. mobile shell). */
  showCartSummary?: boolean
  scope?: ProductAgentChatScope
  /** Listing subtitle: active category, or the search query when there is no category. */
  contextLabel?: string
}) {
  const t = useTranslations('modules.store')
  const pathname = usePathname()
  const { data: session, status } = useSession()
  const [draft, setDraft] = useState('')
  const [guestMessages, setGuestMessages] = useState<LocalMsg[]>([])
  const [guestSending, setGuestSending] = useState(false)
  const [guestError, setGuestError] = useState<string | null>(null)
  const scrollAreaRef = useRef<HTMLDivElement>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const {
    conversation,
    subject,
    bootstrapping,
    sending,
    streamingContent,
    toolStatus,
    error,
    sendMessage,
    messages,
    messagesLoading,
    isAuthenticated,
  } = useProductAgentChat(productId, status === 'authenticated', scope)

  const agentSenderId = scope === 'home' ? HOME_AGENT_SENDER_ID : STORE_AGENT_SENDER_ID
  const quickOptions =
    scope === 'home'
      ? [t('product.homeQuickStart'), t('product.homeQuickClone'), t('product.homeQuickDocs')]
      : scope === 'store'
        ? [t('product.shopQuickCart'), t('product.shopQuickCheckout'), t('product.shopQuickChoose')]
        : [t('product.quickStock'), t('product.quickShipping'), t('product.quickAddCart')]
  const seedDraft = (option: string) => {
    setDraft((prev) => (prev.trim() ? prev : option))
  }
  const roleTitle =
    scope === 'home'
      ? t('product.homeAssistant')
      : scope === 'store'
        ? t('product.shopAssistant')
        : t('product.aiSalesAssistant')
  const welcomeText =
    scope === 'home'
      ? t('product.homeWelcome')
      : scope === 'store'
        ? t('product.shopWelcome')
        : t('product.agentWelcome', { name: productName })
  const placeholderText =
    scope === 'home'
      ? t('product.homePlaceholder')
      : scope === 'store'
        ? t('product.shopPlaceholder')
        : t('product.agentChatPlaceholder')
  const detailLabel = scope === 'product' ? productName : contextLabel
  const chatEndpoint = productAgentChatEndpoint(scope, productId)

  // Unread SSOT sync (optional context — cart rail renders without provider).
  const chatCtx = useOptionalProductAgentChatContext()

  // Report the bootstrapped server conversation (id + server unread seed).
  useEffect(() => {
    if (!chatCtx || !conversation) return
    chatCtx.registerConversation(conversation.id, conversation.unreadCount ?? 0)
  }, [chatCtx, conversation])

  // The panel is mounted only where the chat is visible (desktop rail, open
  // mobile shell, cart rail) — rendered messages count as seen.
  useEffect(() => {
    if (!chatCtx) return
    if (messages.length === 0 && streamingContent === null) return
    chatCtx.markRead()
  }, [chatCtx, messages, streamingContent])

  const loginReturnTo = useMemo(() => {
    if (typeof window === 'undefined') {
      return withProductAgentChatOpen(pathname, '')
    }
    return withProductAgentChatOpen(pathname, window.location.search)
  }, [pathname])

  useEffect(() => {
    if (scope !== 'product' || !productId) return
    rememberProductAgentContext(productId, productName)
  }, [productId, productName, scope])

  useEffect(() => {
    if (status !== 'unauthenticated') return
    if (guestMessages.length > 0) return
    setGuestMessages([
      {
        id: 'guest-welcome',
        conversationId: 'guest',
        senderId: agentSenderId,
        senderName: roleTitle,
        content: welcomeText,
        type: 'text',
        status: 'sent',
        timestamp: new Date().toISOString(),
      },
    ])
  }, [status, guestMessages.length, productName, scope, t, agentSenderId, roleTitle, welcomeText])

  const scrollChatToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const viewport = scrollAreaRef.current?.querySelector<HTMLElement>(
      '[data-radix-scroll-area-viewport]',
    )
    viewport?.scrollTo({ top: viewport.scrollHeight, behavior })
  }, [])

  useEffect(() => {
    scrollChatToBottom()
  }, [messages, streamingContent, guestMessages, scrollChatToBottom])

  const handleGuestSend = useCallback(async () => {
    if (!draft.trim() || guestSending) return
    const content = draft.trim()
    setDraft('')
    setGuestSending(true)
    setGuestError(null)

    const userMsg: LocalMsg = {
      id: `guest-u-${Date.now()}`,
      conversationId: 'guest',
      senderId: 'guest',
      senderName: 'You',
      content,
      type: 'text',
      status: 'sent',
      timestamp: new Date().toISOString(),
    }
    setGuestMessages((prev) => [...prev, userMsg])

    try {
      const response = await fetch(chatEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content, guest: true }),
      })
      const json = (await response.json().catch(() => ({}))) as {
        error?: string
        code?: string
        data?: { reply?: string }
      }
      if (!response.ok) {
        throw new Error(
          json.code === 'GUEST_LIMIT'
            ? t('product.agentGuestLimit')
            : json.error || `Request failed (${response.status})`,
        )
      }
      const reply = json.data?.reply || t('product.agentChatFallback')
      setGuestMessages((prev) => [
        ...prev,
        {
          id: `guest-a-${Date.now()}`,
          conversationId: 'guest',
          senderId: agentSenderId,
          senderName: roleTitle,
          content: reply,
          type: 'text',
          status: 'sent',
          timestamp: new Date().toISOString(),
        },
      ])
    } catch (err) {
      setGuestError(err instanceof Error ? err.message : 'Failed to send')
    } finally {
      setGuestSending(false)
    }
  }, [draft, guestSending, chatEndpoint, t, agentSenderId, roleTitle])

  const handleSend = useCallback(async () => {
    if (!draft.trim() || sending || !isAuthenticated) return
    const content = draft
    setDraft('')
    await sendMessage(content)
  }, [draft, sending, sendMessage, isAuthenticated])

  if (status === 'loading') {
    return (
      <div className={cn('flex flex-1 items-center justify-center p-6 text-muted-foreground', className)}>
        <Loader2 className="h-5 w-5 animate-spin mr-2" />
        {t('product.agentChatLoading')}
      </div>
    )
  }

  // Guest Q&A — limited tokens, productAgent-only (server). Sign-in for history + cart MCP.
  if (!isAuthenticated || !session?.user?.id) {
    return (
      <div className={cn('flex flex-col flex-1 min-h-0', className)}>
        <div className="border-b px-4 py-3 shrink-0">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-purple-500" />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{roleTitle}</p>
              {detailLabel ? (
                <p className="truncate text-xs text-muted-foreground">{detailLabel}</p>
              ) : null}
            </div>
          </div>
        </div>
        {showCartSummary && productId ? (
          <ProductAgentCartSummaryBar locale={locale} productId={productId} />
        ) : null}
        <ScrollArea ref={scrollAreaRef} className="flex-1 min-h-0">
          <div className="space-y-2 px-2 py-2">
            <p className="text-xs text-muted-foreground text-center">
              {scope === 'home' ? t('product.homeChatSignIn') : t('product.agentChatSignIn')}
            </p>
            {guestMessages.map((message) => (
              <MessageBubble
                key={message.id}
                message={message as Message}
                isOwn={message.senderId === 'guest'}
                compact
              />
            ))}
            {guestError ? <p className="text-sm text-destructive">{guestError}</p> : null}
            <div className="pt-2">
              <UnifiedLoginInline from={loginReturnTo} variant="default" locale={locale} />
            </div>
            <div ref={endRef} />
          </div>
        </ScrollArea>
        <div className="shrink-0 border-t border-border/60 px-2 pb-2 pt-2">
          <AgentPromptBar
            value={draft}
            onChange={setDraft}
            onSend={() => void handleGuestSend()}
            placeholder={placeholderText}
            disabled={guestSending}
            sending={guestSending}
            quickLabel={t('product.quickMenu')}
            quickOptions={quickOptions}
            onPick={seedDraft}
            sendLabel={t('product.chat')}
          />
        </div>
      </div>
    )
  }

  if (bootstrapping) {
    return (
      <div className={cn('flex flex-1 items-center justify-center p-6 text-muted-foreground', className)}>
        <Loader2 className="h-5 w-5 animate-spin mr-2" />
        {t('product.agentChatLoading')}
      </div>
    )
  }

  return (
    <div className={cn('flex flex-col flex-1 min-h-0', className)}>
      <div className="border-b px-4 py-3 shrink-0">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-purple-500" />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{roleTitle}</p>
            {detailLabel ? (
              <p className="truncate text-xs text-muted-foreground">{detailLabel}</p>
            ) : null}
          </div>
        </div>
        {conversation && (
          <Link
            href={`${ROUTES.MESSAGES(locale)}?c=${conversation.id}`}
            className="mt-2 inline-block text-xs text-primary hover:underline"
          >
            {t('product.openInMessenger', { defaultValue: 'Open in Ring Messenger' })}
          </Link>
        )}
      </div>

      {showCartSummary && productId ? (
        <ProductAgentCartSummaryBar locale={locale} productId={productId} />
      ) : null}

      {error && (
        <div className="px-4 py-2 text-sm text-destructive border-b bg-destructive/5">{error}</div>
      )}
      {toolStatus && (
        <div className="px-4 py-1.5 text-xs text-muted-foreground border-b bg-muted/40">
          {toolStatus}
        </div>
      )}

      <ScrollArea ref={scrollAreaRef} className="flex-1 min-h-0">
        <div className="space-y-2 px-2 py-2">
          {messagesLoading && messages.length === 0 && conversation && (
            <div className="text-sm text-muted-foreground text-center py-8">
              {t('product.agentChatLoading')}
            </div>
          )}
          {!conversation && messages.length === 0 && (
            <MessageBubble
              message={{
                id: 'local-welcome',
                conversationId: '',
                senderId: agentSenderId,
                senderName: roleTitle,
                content: welcomeText,
                type: 'text',
                status: 'sent',
                timestamp: new Date().toISOString(),
              }}
              isOwn={false}
              compact
            />
          )}
          {messages.map((message) => (
            <MessageBubble
              key={message.id}
              message={message}
              isOwn={message.senderId === session.user.id}
              compact
            />
          ))}
          {streamingContent !== null && (
            <MessageBubble
              message={{
                id: 'streaming-agent',
                conversationId: conversation?.id || '',
                senderId: agentSenderId,
                senderName: roleTitle,
                content: stripProductCardMarkersForDisplay(streamingContent),
                type: 'text',
                status: 'sending',
                timestamp: new Date().toISOString(),
              }}
              isOwn={false}
              compact
            />
          )}
          <div ref={endRef} />
        </div>
      </ScrollArea>

      <div className="shrink-0 border-t border-border/60 px-2 pb-2 pt-2">
        <AgentPromptBar
          value={draft}
          onChange={setDraft}
          onSend={() => void handleSend()}
          placeholder={placeholderText}
          disabled={sending}
          sending={sending}
          quickLabel={t('product.quickMenu')}
          quickOptions={quickOptions}
          onPick={seedDraft}
          sendLabel={t('product.chat')}
        />
      </div>
    </div>
  )
}
