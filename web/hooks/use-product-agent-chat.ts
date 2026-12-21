'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { apiClient, type ApiResponse } from '@/lib/api-client'
import { useMessages } from '@/hooks/use-messaging'
import type { Conversation, Message } from '@/features/chat/types'
import {
  productAgentChatEndpoint,
  type ProductAgentChatScope,
} from '@/features/store/lib/product-agent-chat-endpoint'

type AgentChatBootstrap = {
  conversation: Conversation | null
  subject: string
}

type AgentChatSendResult = {
  conversation: Conversation
  userMessage: Message
  agentMessage: Message
}

type StreamEvent =
  | { type: 'userMessage'; message: Message; conversation: Conversation }
  | { type: 'token'; content: string }
  | { type: 'tool_status'; tools?: string[]; message?: string }
  | {
      type: 'done'
      agentMessage: Message
      conversation: Conversation
      productCardMessages?: Message[]
      navigateTo?: string
      cartUpdated?: boolean
    }
  | { type: 'error'; error?: string }

/** Dispatched when agent commerce tools mutate the server cart — StoreProvider hydrates. */
export const STORE_CART_UPDATED_EVENT = 'ring:store-cart-updated'

export function useProductAgentChat(
  productId: string,
  enabled = true,
  scope: ProductAgentChatScope = 'product',
) {
  const router = useRouter()
  const { data: session, status } = useSession()
  const [conversation, setConversation] = useState<Conversation | null>(null)
  const [subject, setSubject] = useState('')
  const [bootstrapping, setBootstrapping] = useState(false)
  const [sending, setSending] = useState(false)
  const [streamingContent, setStreamingContent] = useState<string | null>(null)
  const [toolStatus, setToolStatus] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [lookupDone, setLookupDone] = useState(false)
  const conversationId = conversation?.id || ''
  const messagesState = useMessages(conversationId, { limit: 50 })

  const endpoint = productAgentChatEndpoint(scope, productId)

  const bootstrap = useCallback(async () => {
    if (!enabled || !session?.user?.id) return
    if (scope === 'product' && !productId) return

    setBootstrapping(true)
    setError(null)
    try {
      const response: ApiResponse<AgentChatBootstrap> = await apiClient.get(
        endpoint,
        { timeout: 12000, retries: 1 },
      )
      if (response.success && response.data) {
        if (response.data.conversation) {
          setConversation(response.data.conversation)
          setSubject(response.data.subject || response.data.conversation.metadata.productName || '')
        } else {
          setSubject(response.data.subject || '')
        }
      } else {
        throw new Error(response.error || 'Failed to load product chat')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load product chat')
    } finally {
      setBootstrapping(false)
      setLookupDone(true)
    }
  }, [enabled, endpoint, productId, scope, session?.user?.id])

  useEffect(() => {
    setLookupDone(false)
    setConversation(null)
  }, [productId])

  useEffect(() => {
    if (status !== 'authenticated') return
    if (conversation || lookupDone) return
    void bootstrap()
  }, [status, conversation, lookupDone, bootstrap])

  const sendMessage = useCallback(
    async (content: string) => {
      if (!session?.user?.id || !content.trim()) return null
      if (scope === 'product' && !productId) return null

      setSending(true)
      setStreamingContent('')
      setToolStatus(null)
      setError(null)

      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'text/event-stream',
          },
          body: JSON.stringify({ content: content.trim(), stream: true }),
        })

        if (!response.ok) {
          const err = await response.json().catch(() => ({}))
          throw new Error((err as { error?: string }).error || `Request failed (${response.status})`)
        }

        const reader = response.body?.getReader()
        if (!reader) {
          throw new Error('No stream available')
        }

        const decoder = new TextDecoder()
        let buffer = ''
        let result: AgentChatSendResult | null = null
        let pendingUserMessage: Message | null = null
        let navigateTo: string | undefined

        while (true) {
          const { done, value } = await reader.read()
          if (done) break

          buffer += decoder.decode(value, { stream: true })
          const lines = buffer.split('\n')
          buffer = lines.pop() || ''

          for (const line of lines) {
            if (!line.startsWith('data: ')) continue

            let event: StreamEvent
            try {
              event = JSON.parse(line.slice(6)) as StreamEvent
            } catch {
              continue
            }

            if (event.type === 'userMessage') {
              pendingUserMessage = event.message
              setConversation(event.conversation)
              setSubject(
                event.conversation.metadata.subject ||
                  event.conversation.metadata.productName ||
                  subject,
              )
            } else if (event.type === 'tool_status') {
              setToolStatus(event.message || 'Working…')
            } else if (event.type === 'token' && event.content) {
              setStreamingContent((prev) => `${prev ?? ''}${event.content}`)
            } else if (event.type === 'done') {
              setConversation(event.conversation)
              if (event.cartUpdated && typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent(STORE_CART_UPDATED_EVENT))
              }
              if (event.navigateTo) {
                navigateTo = event.navigateTo
              }
              result = {
                conversation: event.conversation,
                userMessage: pendingUserMessage!,
                agentMessage: event.agentMessage,
              }
            } else if (event.type === 'error') {
              throw new Error(event.error || 'Stream error')
            }
          }
        }

        setStreamingContent(null)
        setToolStatus(null)
        await messagesState.refresh()
        if (navigateTo) {
          router.push(navigateTo)
        }
        return result
      } catch (err) {
        setStreamingContent(null)
        setToolStatus(null)
        setError(err instanceof Error ? err.message : 'Failed to send message')
        return null
      } finally {
        setSending(false)
      }
    },
    [session?.user?.id, productId, scope, endpoint, messagesState, subject, router],
  )

  return {
    conversation,
    subject,
    bootstrapping,
    sending,
    streamingContent,
    toolStatus,
    error,
    bootstrap,
    sendMessage,
    messages: messagesState.messages,
    messagesLoading: messagesState.loading,
    refreshMessages: messagesState.refresh,
    isAuthenticated: status === 'authenticated',
  }
}
