import { NextRequest, NextResponse, connection } from 'next/server'
import { auth } from '@/auth'
import { HomeAgentService } from '@/features/home/services/home-agent-service'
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

const homeAgentService = new HomeAgentService()

function clientIp(request: NextRequest): string {
  return (
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('x-real-ip') ||
    'unknown'
  )
}

export async function GET() {
  await connection()
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const conversation = await homeAgentService.findHomeAssistantConversation(session.user.id)
    return NextResponse.json({
      success: true,
      data: {
        conversation,
        subject: conversation?.metadata.subject || 'Ring assistant',
      },
    })
  } catch (error) {
    console.error('GET /api/home/agent-chat failed:', error)
    return NextResponse.json({ error: 'Failed to load Ring assistant' }, { status: 500 })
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
      const quota = await consumeGuestAgentQuota(guestAgentRateLimitKey(clientIp(request), 'home'))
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
      const result = await homeAgentService.answerGuestQuestion(
        parsed.data.content.slice(0, 500),
        localeForGuest,
      )
      return NextResponse.json({
        success: true,
        data: { guest: true, reply: result.reply, remaining: quota.remaining },
      })
    }

    const userName =
      session.user.name?.trim() || session.user.email?.split('@')[0] || 'Visitor'
    const locale = await resolveServerLocale(request, { userId: session.user.id })
    const wantsStream =
      parsed.data.stream === true || request.headers.get('accept')?.includes('text/event-stream')

    const context = await homeAgentService.beginHomeSendMessage(
      session.user.id,
      userName,
      parsed.data.content,
      locale,
    )

    if (!wantsStream) {
      const turn = await homeAgentService.generateReply({
        systemPrompt: context.systemPrompt,
        historyMessages: context.streamMessages,
        userContent: parsed.data.content,
        fallbackReply: context.fallbackReply,
      })
      const completed = await homeAgentService.completeAgentMessage(
        context.conversation.id,
        turn.text,
      )
      return NextResponse.json({
        success: true,
        data: {
          conversation: context.conversation,
          userMessage: context.userMessage,
          agentMessage: completed.agentMessage,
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
          const turn = await homeAgentService.generateReply({
            systemPrompt: context.systemPrompt,
            historyMessages: context.streamMessages,
            userContent: parsed.data.content,
            fallbackReply: context.fallbackReply,
          })
          if (turn.toolsUsed.length > 0) {
            controller.enqueue(
              encodeSse({
                type: 'tool_status',
                tools: turn.toolsUsed,
                message: 'Searching the knowledgebase…',
              }),
            )
          }
          if (turn.text) {
            controller.enqueue(encodeSse({ type: 'token', content: turn.text }))
          }
          const completed = await homeAgentService.completeAgentMessage(
            context.conversation.id,
            turn.text,
          )
          controller.enqueue(
            encodeSse({
              type: 'done',
              agentMessage: completed.agentMessage,
              conversation: context.conversation,
            }),
          )
        } catch (error) {
          console.error('POST /api/home/agent-chat stream failed:', error)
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
    console.error('POST /api/home/agent-chat failed:', error)
    const message = error instanceof Error ? error.message : 'Failed to send message'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
