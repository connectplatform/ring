import { NextRequest, NextResponse, connection } from 'next/server'
import { auth } from '@/auth'
import { ProductAgentService } from '@/features/store/services/product-agent-service'
import { STORE_ASSISTANT_TOOL_NAMES } from '@/features/store/services/product-commerce-tools'
import {
  consumeGuestAgentQuota,
  guestAgentRateLimitKey,
} from '@/features/store/lib/guest-agent-rate-limit'
import { resolveServerLocale } from '@/lib/i18n/resolve-server-locale'
import { encodeSse, SSE_HEADERS } from '@/lib/sse/encode-sse'
import { z } from 'zod'

const postSchema = z.object({
  content: z.string().trim().min(1).max(4000),
  stream: z.boolean().optional(),
  guest: z.boolean().optional(),
})

const productAgentService = new ProductAgentService()

function clientIp(request: NextRequest): string {
  return (
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('x-real-ip') ||
    'unknown'
  )
}

function replyWhenToolsAreQuiet(input: {
  text: string
  cartUpdated: boolean
  redirectTo?: string
  fallback: string
}): string {
  if (input.text.trim()) return input.text
  if (input.cartUpdated) return 'Here is your cart.'
  if (input.redirectTo) {
    return 'Opening checkout so you can enter shipping and pay. No order is placed until you submit that page.'
  }
  return input.fallback
}

export async function GET(request: NextRequest) {
  await connection()
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const conversation = await productAgentService.findStoreAssistantConversation(session.user.id)
    return NextResponse.json({
      success: true,
      data: {
        conversation,
        subject: conversation?.metadata.subject || 'Shop assistant',
      },
    })
  } catch (error) {
    console.error('GET /api/store/agent-chat failed:', error)
    return NextResponse.json({ error: 'Failed to load shop assistant' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  await connection()
  try {
    const body = await request.json()
    const parsed = postSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid message', details: parsed.error.issues },
        { status: 400 },
      )
    }

    const session = await auth()
    if (!session?.user?.id || parsed.data.guest === true) {
      const localeForGuest = await resolveServerLocale(request)
      const quota = await consumeGuestAgentQuota(guestAgentRateLimitKey(clientIp(request), 'store'))
      if (!quota.ok) {
        return NextResponse.json(
          {
            error: 'Guest limit reached. Sign in to continue.',
            code: 'GUEST_LIMIT',
            resetAt: quota.resetAt,
          },
          { status: 429 },
        )
      }
      const result = await productAgentService.answerStoreGuestQuestion(
        parsed.data.content.slice(0, 500),
        localeForGuest,
      )
      return NextResponse.json({
        success: true,
        data: { guest: true, reply: result.reply, remaining: quota.remaining },
      })
    }

    const userName =
      session.user.name?.trim() || session.user.email?.split('@')[0] || 'Customer'
    const locale = await resolveServerLocale(request, { userId: session.user.id })
    const wantsStream =
      parsed.data.stream === true || request.headers.get('accept')?.includes('text/event-stream')

    const context = await productAgentService.beginStoreSendMessage(
      session.user.id,
      userName,
      parsed.data.content,
      locale,
    )

    if (!wantsStream) {
      const toolTurn = await productAgentService.generateWithCommerceTools({
        sessionUserId: session.user.id,
        productId: '',
        locale,
        systemPrompt: context.systemPrompt,
        historyMessages: context.streamMessages,
        userContent: parsed.data.content,
        allowedTools: STORE_ASSISTANT_TOOL_NAMES,
      })
      const reply = replyWhenToolsAreQuiet({
        text: toolTurn?.text || '',
        cartUpdated: toolTurn?.cartUpdated === true,
        redirectTo: toolTurn?.redirectTo,
        fallback: context.fallbackReply,
      })
      const completed = await productAgentService.completeAgentMessage(
        context.conversation.id,
        reply,
        locale,
      )
      return NextResponse.json({
        success: true,
        data: {
          conversation: context.conversation,
          userMessage: context.userMessage,
          agentMessage: completed.agentMessage,
          redirectTo: toolTurn?.redirectTo,
          cartUpdated: toolTurn?.cartUpdated === true,
        },
      })
    }

    const stream = new ReadableStream({
      async start(controller) {
        try {
          controller.enqueue(
            encodeSse({
              type: 'userMessage',
              message: context.userMessage,
              conversation: context.conversation,
            }),
          )
          const toolTurn = await productAgentService.generateWithCommerceTools({
            sessionUserId: session.user.id,
            productId: '',
            locale,
            systemPrompt: context.systemPrompt,
            historyMessages: context.streamMessages,
            userContent: parsed.data.content,
            allowedTools: STORE_ASSISTANT_TOOL_NAMES,
          })
          const fullContent = replyWhenToolsAreQuiet({
            text: toolTurn?.text || '',
            cartUpdated: toolTurn?.cartUpdated === true,
            redirectTo: toolTurn?.redirectTo,
            fallback: context.fallbackReply,
          })
          if (toolTurn && toolTurn.toolsUsed.length > 0) {
            controller.enqueue(
              encodeSse({
                type: 'tool_status',
                tools: toolTurn.toolsUsed,
                message: toolTurn.redirectTo ? 'Opening checkout…' : 'Checking your cart…',
              }),
            )
          }
          if (fullContent) {
            controller.enqueue(encodeSse({ type: 'token', content: fullContent }))
          }
          const completed = await productAgentService.completeAgentMessage(
            context.conversation.id,
            fullContent,
            locale,
          )
          controller.enqueue(
            encodeSse({
              type: 'done',
              agentMessage: completed.agentMessage,
              productCardMessages: completed.productCardMessages,
              conversation: context.conversation,
              navigateTo: toolTurn?.redirectTo,
              cartUpdated: toolTurn?.cartUpdated === true,
            }),
          )
        } catch (error) {
          console.error('POST /api/store/agent-chat stream failed:', error)
          controller.enqueue(
            encodeSse({
              type: 'error',
              error: error instanceof Error ? error.message : 'Stream failed',
            }),
          )
        } finally {
          controller.close()
        }
      },
    })

    return new Response(stream, { headers: SSE_HEADERS })
  } catch (error) {
    console.error('POST /api/store/agent-chat failed:', error)
    const message = error instanceof Error ? error.message : 'Failed to send message'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
