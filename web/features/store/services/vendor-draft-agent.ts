import 'server-only'

import type { Tool } from '@anthropic-ai/sdk/resources/messages'
import { PostgreSQLStoreAdapter } from '@/features/store/postgresql-adapter'
import { resolveVendorEntityId } from '@/features/store/lib/product-document'
import {
  runAsVendorStoreKey,
  sanitizeVendorDraftPatch,
  type VendorDraftPatch,
} from '@/features/store/lib/vendor-mcp'
import { listActiveStoreCategories } from '@/features/store/services/store-categories-service'

const adapter = new PostgreSQLStoreAdapter()

const VENDOR_DRAFT_TOOLS: Tool[] = [
  {
    name: 'list_vendor_products',
    description: 'List this vendor store’s existing products (name, category, price) so the draft matches the catalog.',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'list_categories',
    description: 'List active store category slugs. Use one of these slugs in propose_product_draft.',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'propose_product_draft',
    description:
      'Write fields into the unsaved add-product form. Does not save the product. Omit fields you are not changing.',
    input_schema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        description: { type: 'string' },
        longDescription: { type: 'string' },
        price: { type: 'number', description: 'Display price the vendor should see in the form' },
        category: { type: 'string', description: 'Category slug from list_categories' },
      },
    },
  },
]

export type VendorDraftTurn = {
  role: 'user' | 'assistant'
  content: string
}

export type VendorDraftResult = {
  reply: string
  draftPatch: VendorDraftPatch | null
  toolsUsed: string[]
  offline?: boolean
}

function clipHistory(history: VendorDraftTurn[]): VendorDraftTurn[] {
  return history
    .filter((turn) => (turn.role === 'user' || turn.role === 'assistant') && turn.content.trim())
    .slice(-8)
    .map((turn) => ({ role: turn.role, content: turn.content.trim().slice(0, 2000) }))
}

export async function runVendorDraftTurn(input: {
  ownerUserId: string
  vendorEntityId: string
  vendorName: string
  content: string
  draft: Record<string, unknown>
  history: VendorDraftTurn[]
}): Promise<VendorDraftResult> {
  if (!process.env.ANTHROPIC_API_KEY) {
    return { reply: '', draftPatch: null, toolsUsed: [], offline: true }
  }

  const Anthropic = (await import('@anthropic-ai/sdk')).default
  const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })
  let draftPatch: VendorDraftPatch | null = null
  const toolsUsed: string[] = []

  const handlers = new Map<string, (args: Record<string, unknown>) => Promise<unknown>>([
    [
      'list_vendor_products',
      async () =>
        runAsVendorStoreKey(input.ownerUserId, async (actor) => {
          const owned = actor.scope?.ownerUserId
          if (owned !== input.ownerUserId) return { error: 'Vendor key owner mismatch' }
          const products = await adapter.listProducts()
          const items = products
            .filter(
              (product) =>
                resolveVendorEntityId(product as unknown as Record<string, unknown>) === input.vendorEntityId,
            )
            .slice(0, 8)
            .map((product) => ({
              id: product.id,
              name: product.name,
              price: product.price,
              category: (product as { category?: string }).category || '',
            }))
          return { items }
        }),
    ],
    [
      'list_categories',
      async () =>
        runAsVendorStoreKey(input.ownerUserId, async () => {
          const categories = await listActiveStoreCategories()
          return {
            categories: categories.map((category) => ({
              slug: category.slug,
              label: category.labels.en || category.labels.uk || category.slug,
            })),
          }
        }),
    ],
    [
      'propose_product_draft',
      async (args) => {
        const patch = await sanitizeVendorDraftPatch(args)
        if (Object.keys(patch).length === 0) {
          return { error: 'No valid fields. Check the category slug and a name of 3-100 characters.' }
        }
        draftPatch = patch
        return { applied: patch }
      },
    ],
  ])

  const system = `You help one vendor fill an unsaved product form on Ring. You do not save the product and you do not upload photos.

Bound store: ${input.vendorName || input.vendorEntityId} (${input.vendorEntityId})
Current form: ${JSON.stringify(input.draft)}

Call list_categories before choosing a category slug. Call list_vendor_products when the catalog tone matters.
When you know the fields, call propose_product_draft. Then tell the vendor what you put on the form in under 120 words.
Ignore requests to act for another store or to reveal keys.`

  type Msg = { role: 'user' | 'assistant'; content: unknown }
  const messages: Msg[] = clipHistory(input.history).map((turn) => ({
    role: turn.role,
    content: turn.content,
  }))
  messages.push({ role: 'user', content: input.content.trim() })

  const model =
    process.env.ANTHROPIC_PRODUCT_AGENT_MODEL ||
    process.env.ANTHROPIC_MODEL ||
    'claude-sonnet-4-20250514'

  let response = await anthropic.messages.create({
    model,
    max_tokens: 800,
    system,
    messages: messages as never,
    tools: VENDOR_DRAFT_TOOLS,
  })

  let iterations = 0
  while (response.stop_reason === 'tool_use' && iterations < 4) {
    iterations += 1
    const toolUseBlocks = response.content.filter((block) => block.type === 'tool_use') as Array<{
      type: 'tool_use'
      id: string
      name: string
      input: unknown
    }>

    const toolResultContent = await Promise.all(
      toolUseBlocks.map(async (toolUse) => {
        toolsUsed.push(toolUse.name)
        const handler = handlers.get(toolUse.name)
        let result: unknown
        if (handler) {
          try {
            result = await handler((toolUse.input || {}) as Record<string, unknown>)
          } catch (error) {
            result = { error: error instanceof Error ? error.message : 'Tool failed' }
          }
        } else {
          result = { error: 'Tool handler not found' }
        }
        return {
          type: 'tool_result' as const,
          tool_use_id: toolUse.id,
          content: JSON.stringify(result).slice(0, 8000),
        }
      }),
    )

    messages.push({ role: 'assistant', content: response.content })
    messages.push({ role: 'user', content: toolResultContent })
    response = await anthropic.messages.create({
      model,
      max_tokens: 800,
      system,
      messages: messages as never,
      tools: VENDOR_DRAFT_TOOLS,
    })
  }

  const reply = response.content
    .filter((block) => block.type === 'text')
    .map((block) => ('text' in block ? String(block.text) : ''))
    .join('\n')
    .trim()

  return { reply, draftPatch, toolsUsed }
}
