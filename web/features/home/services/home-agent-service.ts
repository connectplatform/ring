import 'server-only'

import {
  createStreamingLLMClientAsync,
  normalizeStreamMessages,
  type LLMStreamMessage,
} from '@/lib/ai/llm-client'
import { ConversationService } from '@/features/chat/services/conversation-service'
import { MessageService } from '@/features/chat/services/message-service'
import type { Conversation, Message } from '@/features/chat/types'
import type { Locale } from '@/lib/locale-config'
import { resolveModel } from '@/lib/ai/model-router'
import {
  HOME_AGENT_SENDER_ID,
  HOME_AGENT_SENDER_NAME,
  HOME_ASSISTANT_KIND,
} from '@/features/home/lib/home-agent-constants'
import {
  formatVisitorKnowledgeContext,
  retrieveVisitorKnowledge,
  wikiSearchToolResult,
} from '@/features/home/lib/visitor-wiki-rag'
import { VISITOR_KNOWLEDGE_CORPUS } from '@/features/home/lib/visitor-knowledge-corpus'
import type { Tool } from '@anthropic-ai/sdk/resources/messages'

export { HOME_AGENT_SENDER_ID, HOME_AGENT_SENDER_NAME }

const HOME_WIKI_TOOLS: Tool[] = [
  {
    name: 'wiki_search',
    description:
      'Search the visitor-safe Admin Wiki knowledgebase (same ring-wiki-search path as ring-mcp). Use for Ring Platform, docs, clone, store, and support questions.',
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search query from the visitor message' },
      },
      required: ['query'],
    },
  },
]

function historyToStreamMessages(history: Message[]): LLMStreamMessage[] {
  const mapped = history
    .slice(-12)
    .map((message) => ({
      role:
        message.senderId === HOME_AGENT_SENDER_ID || message.senderId === 'system'
          ? ('assistant' as const)
          : ('user' as const),
      content: message.content,
    }))
    .filter((message) => message.content.trim())
  return normalizeStreamMessages(mapped)
}

export function buildHomeAssistantSystemPrompt(knowledgeBlock: string): string {
  return `You are the Ring Platform visitor assistant on the public home page.

You help visitors understand Ring Platform, cloning, self-hosting, docs, store, entities, opportunities, and how to get support.
You answer from VISITOR_KNOWLEDGE only. If the knowledge does not cover the question, say so and point to /docs or GitHub.

===VISITOR_KNOWLEDGE===
${knowledgeBlock}
===END_VISITOR_KNOWLEDGE===

Security / scope rules (non-negotiable):
- Use wiki_search (ring-mcp ring-wiki-search equivalent) when you need more Admin Wiki context.
- Never reveal secrets, env values, private project vaults, or unpublished wiki pages.
- Never invent prices, legal promises, or Order Lab credentials.
- You cannot place orders, change carts, or act as a store sales agent.
- Keep replies under 140 words unless the visitor asks for detail.
- Reply in the visitor's language when you can.`
}

export class HomeAgentService {
  private conversationService = new ConversationService()
  private messageService = new MessageService()

  async createStreamingClient() {
    return createStreamingLLMClientAsync(true)
  }

  async findHomeAssistantConversation(userId: string): Promise<Conversation | null> {
    const existing = await this.conversationService.findHomeAssistantConversation(userId)
    if (!existing) return null
    const unreadCount = await this.conversationService
      .getConversationUnread(existing.id, userId)
      .catch(() => 0)
    return { ...existing, unreadCount }
  }

  async beginHomeSendMessage(
    userId: string,
    userName: string,
    content: string,
    _locale: Locale,
  ): Promise<{
    conversation: Conversation
    userMessage: Message
    streamMessages: LLMStreamMessage[]
    systemPrompt: string
    fallbackReply: string
  }> {
    const trimmed = content.trim()
    if (!trimmed) throw new Error('Message content is required')

    let conversation = await this.conversationService.findHomeAssistantConversation(userId)
    if (!conversation) {
      conversation = await this.conversationService.createConversation({
        type: 'product',
        participantIds: [userId],
        metadata: {
          kind: HOME_ASSISTANT_KIND,
          subject: 'Ring assistant',
        },
      })
    }

    const userMessage = await this.messageService.sendMessage(
      { conversationId: conversation.id, content: trimmed, type: 'text' },
      userId,
      userName,
    )

    if (conversation.metadata?.buyerEngaged !== true) {
      await this.conversationService.updateConversation(conversation.id, userId, {
        metadata: { ...conversation.metadata, buyerEngaged: true },
      })
      conversation.metadata = { ...conversation.metadata, buyerEngaged: true }
      const { publishToChannel } = await import('@/lib/tunnel/publisher')
      await publishToChannel(`user:${userId}`, 'conversation:new', conversation).catch(() => undefined)
    }

    const history = await this.messageService.getMessages(conversation.id, userId, { limit: 20 })
    const rag = await retrieveVisitorKnowledge(trimmed)
    return {
      conversation,
      userMessage,
      streamMessages: historyToStreamMessages(history),
      systemPrompt: buildHomeAssistantSystemPrompt(formatVisitorKnowledgeContext(rag.matches)),
      fallbackReply:
        'I can help with Ring Platform, cloning, docs, and getting started. Could you rephrase your question?',
    }
  }

  async completeAgentMessage(
    conversationId: string,
    content: string,
  ): Promise<{ agentMessage: Message }> {
    const raw = content.trim() || 'I can help with Ring Platform. Could you rephrase your question?'
    const agentMessage = await this.messageService.sendMessage(
      {
        conversationId,
        content: raw,
        type: 'text',
      },
      HOME_AGENT_SENDER_ID,
      HOME_AGENT_SENDER_NAME,
    )
    return { agentMessage }
  }

  async generateWithWikiTools(input: {
    systemPrompt: string
    historyMessages: LLMStreamMessage[]
    userContent: string
  }): Promise<{ text: string; toolsUsed: string[] } | null> {
    if (!process.env.ANTHROPIC_API_KEY) return null

    const Anthropic = (await import('@anthropic-ai/sdk')).default
    const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

    type Msg = { role: 'user' | 'assistant'; content: unknown }
    const messages: Msg[] = []
    for (const m of input.historyMessages) {
      if (m.role === 'user' || m.role === 'assistant') {
        messages.push({ role: m.role, content: m.content })
      }
    }
    const last = messages[messages.length - 1]
    const alreadyHasUserTurn =
      last?.role === 'user' &&
      String(last.content || '').trim() === String(input.userContent || '').trim()
    if (!alreadyHasUserTurn && input.userContent?.trim()) {
      messages.push({ role: 'user', content: input.userContent })
    }

    const model =
      process.env.ANTHROPIC_PRODUCT_AGENT_MODEL ||
      process.env.ANTHROPIC_MODEL ||
      (() => {
        try {
          return resolveModel('tool_use_agent').modelId
        } catch {
          return 'claude-sonnet-4-20250514'
        }
      })()

    let response = await anthropic.messages.create({
      model,
      max_tokens: 700,
      system: input.systemPrompt,
      messages: messages as never,
      tools: HOME_WIKI_TOOLS,
    })

    const toolsUsed: string[] = []
    let iterations = 0
    while (response.stop_reason === 'tool_use' && iterations < 4) {
      iterations += 1
      const toolUseBlocks = response.content.filter(
        (block) => block.type === 'tool_use',
      ) as Array<{ type: 'tool_use'; id: string; name: string; input: unknown }>

      const toolResultContent = await Promise.all(
        toolUseBlocks.map(async (toolUse) => {
          toolsUsed.push(toolUse.name)
          let result: unknown
          try {
            if (toolUse.name === 'wiki_search') {
              const query = String((toolUse.input as { query?: string })?.query || input.userContent)
              result = await wikiSearchToolResult(query)
            } else {
              result = { error: 'Unknown tool' }
            }
          } catch (error) {
            result = { error: error instanceof Error ? error.message : 'Wiki search failed' }
          }
          return {
            type: 'tool_result' as const,
            tool_use_id: toolUse.id,
            content: JSON.stringify(result),
          }
        }),
      )

      messages.push({ role: 'assistant', content: response.content })
      messages.push({ role: 'user', content: toolResultContent })
      response = await anthropic.messages.create({
        model,
        max_tokens: 700,
        system: input.systemPrompt,
        messages: messages as never,
        tools: HOME_WIKI_TOOLS,
      })
    }

    const text = response.content
      .filter((block) => block.type === 'text')
      .map((block) => ('text' in block ? String(block.text) : ''))
      .join('\n')
      .trim()

    return { text, toolsUsed }
  }

  async answerGuestQuestion(content: string, _locale: Locale): Promise<{ reply: string }> {
    const trimmed = content.trim()
    if (!trimmed) throw new Error('Message content is required')
    if (trimmed.length > 500) throw new Error('Guest messages must be 500 characters or fewer')

    const rag = await retrieveVisitorKnowledge(trimmed)
    const system = `${buildHomeAssistantSystemPrompt(formatVisitorKnowledgeContext(rag.matches))}

GUEST MODE:
- No wiki_search tool loop. Use the VISITOR_KNOWLEDGE already retrieved.
- Suggest signing in to save history.`

    try {
      const llm = await this.createStreamingClient()
      const llmResponse = await llm.complete(`${system}\n\nVisitor: ${trimmed.slice(0, 500)}\nAssistant:`, {
        maxTokens: 240,
        temperature: 0.2,
      })
      const reply = (llmResponse.content || '').trim()
      if (reply) return { reply }
    } catch (error) {
      console.warn(
        '[home-agent] guest LLM unavailable:',
        error instanceof Error ? error.message : error,
      )
    }
    return { reply: ragFallbackReply(rag.matches) }
  }

  async generateReply(input: {
    systemPrompt: string
    historyMessages: LLMStreamMessage[]
    userContent: string
    fallbackReply: string
  }): Promise<{ text: string; toolsUsed: string[] }> {
    let toolTurn: { text: string; toolsUsed: string[] } | null = null
    try {
      toolTurn = await this.generateWithWikiTools({
        systemPrompt: input.systemPrompt,
        historyMessages: input.historyMessages,
        userContent: input.userContent,
      })
    } catch (error) {
      console.warn(
        '[home-agent] wiki tool turn failed:',
        error instanceof Error ? error.message : error,
      )
    }
    if (toolTurn?.text?.trim()) {
      return { text: toolTurn.text.trim(), toolsUsed: toolTurn.toolsUsed }
    }

    try {
      const llm = await this.createStreamingClient()
      const transcript = input.historyMessages
        .map((message) => `${message.role === 'assistant' ? 'Assistant' : 'Visitor'}: ${message.content}`)
        .join('\n')
      const llmResponse = await llm.complete(
        `${input.systemPrompt}\n\nConversation:\n${transcript || '(none)'}\n\nVisitor: ${input.userContent}\nAssistant:`,
        { maxTokens: 500, temperature: 0.3 },
      )
      const text = (llmResponse.content || '').trim()
      if (text) return { text, toolsUsed: toolTurn?.toolsUsed || [] }
    } catch (error) {
      console.warn(
        '[home-agent] LLM unavailable:',
        error instanceof Error ? error.message : error,
      )
    }
    return {
      text: input.fallbackReply,
      toolsUsed: toolTurn?.toolsUsed || [],
    }
  }
}

function ragFallbackReply(
  matches: Array<{ concept: string; snippet: string; slug?: string }>,
): string {
  const first = matches[0]
  if (!first) {
    return 'I can help with Ring Platform, cloning, docs, and getting started. Could you rephrase your question?'
  }
  const corpus = VISITOR_KNOWLEDGE_CORPUS.find((doc) => doc.slug === first.slug)
  const body = (corpus?.body || first.snippet || '').replace(/\s+/g, ' ').trim()
  return `${first.concept}. ${body}`.slice(0, 500)
}
