/**
 * admin TELEGRAM BOT - Webhook Route
 * Receives Telegram webhook updates for Admin Bot
 * 
 * Truth Lens:
 * - @legiox/telegram_bot_api_specialist.json
 * - @legiox/prompt-injection-prevention-specialist.json
 * - @legiox/ring-backend-administrator.json
 * 
 * Security Layers (PALADIN):
 * 1. Webhook secret token validation
 *    (then: Stars multiplex, my_chat_member block/unblock for order messages, and public
 *    Mini App bot commands in private chats when ring-config telegramMiniApp.publicBot.enabled;
 *    see features/telegram-mini-app)
 * 2. Telegram Chat ID whitelist check
 * 3. Spotlighting in Anthropic router
 * 4. Output validation before execution
 * 5. Full audit logging
 */

import { NextRequest, NextResponse, connection } from 'next/server'
import { validateWebhookSecret, sendMessage } from '@/lib/telegram/admin-bot/bot-config'
import { isWhitelisted, getUserIdFromTelegramId } from '@/lib/telegram/admin-bot/whitelist'
import { parseAdminCommand, validateToolInput } from '@/lib/telegram/admin-bot/anthropic-router'
import { executeCommand } from '@/lib/telegram/admin-bot/ring-api-executor'
import { formatResponse } from '@/lib/telegram/admin-bot/response-formatter'
import { logInteraction, logFailedRequest } from '@/lib/telegram/admin-bot/audit-logger'
import { assertKnownUserRole, UserRolesArray } from '@/features/auth/user-role'
import { db } from '@/lib/database'
import { handleNewsCallback } from '@/lib/telegram/admin-bot/news-callback-handler'
import {
  handleStarsPreCheckout,
  handleStarsSuccessfulPayment,
} from '@/lib/telegram/stars-bot/payment-handler'
import { getTelegramMiniAppConfig } from '@/features/telegram-mini-app/lib/telegram-mini-app-config'
import {
  createDefaultPublicBotDeps,
  handlePublicBotCommand,
  parsePublicBotCommand,
} from '@/features/telegram-mini-app/services/public-bot'
import {
  createDefaultBotMembershipDeps,
  handleMyChatMember,
  type MyChatMemberUpdate,
} from '@/features/telegram-mini-app/services/bot-membership'
import { getTelegramOrderMessagesConfig } from '@/features/notifications/channels/telegram/order-status-config'

interface TelegramUpdate {
  update_id: number
  my_chat_member?: MyChatMemberUpdate
  pre_checkout_query?: {
    id: string
    from: { id: number }
    currency: string
    invoice_payload: string
    total_amount: number
  }
  callback_query?: {
    id: string
    from: { id: number }
    message?: { chat: { id: number } }
    data?: string
  }
  message?: {
    message_id: number
    from: {
      id: number
      is_bot?: boolean
      first_name: string
      last_name?: string
      username?: string
      language_code?: string
    }
    chat: {
      id: number
      type: string
    }
    date: number
    text?: string
    successful_payment?: {
      currency: string
      invoice_payload: string
      telegram_payment_charge_id: string
      provider_payment_charge_id?: string
      total_amount: number
    }
  }
}

/**
 * POST /api/telegram/admin-bot/webhook
 * Handles incoming Telegram webhook updates
 * 
 * CRITICAL: Always returns 200 to prevent Telegram retries
 * Errors are logged but silently dropped to avoid leaking information
 */
export async function POST(request: NextRequest) {
  await connection() // Next.js 16: opt out of prerendering

  try {
    // PALADIN Layer 1: Verify webhook secret token
    const secret = request.headers.get('x-telegram-bot-api-secret-token')
    if (!validateWebhookSecret(secret)) {
      await logFailedRequest(null, null, 'Invalid webhook secret token')
      return NextResponse.json({ ok: true }, { status: 200 }) // Silent 200
    }

    // Parse Telegram update
    const update: TelegramUpdate = await request.json()

    // Same-bot multiplex: Stars payments ride the admin webhook.
    // Bot API allows one webhook per token; dispatch by update type.
    if (update.pre_checkout_query) {
      await handleStarsPreCheckout(update.pre_checkout_query)
      return NextResponse.json({ ok: true }, { status: 200 })
    }
    const successfulPayment = update.message?.successful_payment
    if (successfulPayment) {
      await handleStarsSuccessfulPayment(successfulPayment)
      return NextResponse.json({ ok: true }, { status: 200 })
    }

    // Block/unblock in a private chat: flip order message reachability, never reach the admin router.
    if (update.my_chat_member) {
      await tryBotMembership(update.my_chat_member)
      return NextResponse.json({ ok: true }, { status: 200 })
    }

    // Public Mini App bot commands (/start, /orders, /stop_orders, /start_orders, /help)
    // run before the whitelist so any user in a private chat gets a reply.
    // Admin commands below stay whitelist-only.
    const publicReply = await tryPublicBotCommand(update.message)
    if (publicReply) {
      return NextResponse.json({ ok: true }, { status: 200 })
    }

    if (update.callback_query?.data?.startsWith('news_')) {
      const cq = update.callback_query
      const chatId = cq.message?.chat?.id?.toString() ?? cq.from.id.toString()
      const whitelisted = await isWhitelisted(chatId)
      if (!whitelisted) {
        return NextResponse.json({ ok: true }, { status: 200 })
      }
      handleNewsCallback(chatId, cq.data, cq.id).catch(console.error)
      return NextResponse.json({ ok: true }, { status: 200 })
    }

    const chatId = update.message?.chat?.id?.toString()
    const text = update.message?.text

    // Ignore non-text messages
    if (!chatId || !text) {
      return NextResponse.json({ ok: true }, { status: 200 }) // Silent 200
    }

    // PALADIN Layer 2: Whitelist check - is sender an admin/superadmin?
    const whitelisted = await isWhitelisted(chatId)
    if (!whitelisted) {
      await logFailedRequest(chatId, text, 'Telegram ID not whitelisted')
      return NextResponse.json({ ok: true }, { status: 200 }) // Silent 200
    }

    // Get user ID for audit logging and permission checks
    const userId = await getUserIdFromTelegramId(chatId)

    // Queue async processing (respond to Telegram within 200ms)
    processAdminCommand(chatId, text, userId).catch((error) => {
      console.error('[admin BOT WEBHOOK] Error processing command:', error)
    })

    return NextResponse.json({ ok: true }, { status: 200 })
  } catch (error: any) {
    console.error('[admin BOT WEBHOOK] Error handling webhook:', error)
    await logFailedRequest(null, null, `Webhook error: ${error.message}`)
    return NextResponse.json({ ok: true }, { status: 200 }) // Always 200
  }
}

async function isNewsletterBotCommand(parsed: { command: string; payload: string }): Promise<boolean> {
  const isNews =
    parsed.command === 'news' ||
    parsed.command === 'stop_news' ||
    (parsed.command === 'start' && /^news(?:_[a-z0-9-]{1,64})?$/.test(parsed.payload || ''))
  if (!isNews) return false
  const { getNewsletterConfig } = await import('@/features/newsletter/lib/newsletter-runtime-config')
  const c = getNewsletterConfig()
  return c.enabled && c.telegram.enabled
}

/**
 * Public command dispatch. Returns true when the update was a public command
 * (handled, throttled or failed), so it never reaches the admin router.
 * Non-public text returns false and keeps the PALADIN whitelist path.
 */
async function tryPublicBotCommand(message: TelegramUpdate['message']): Promise<boolean> {
  if (!message?.text || message.chat?.type !== 'private') return false
  const config = getTelegramMiniAppConfig()
  const parsed = parsePublicBotCommand(message.text, config.botUsername)
  if (!parsed) return false
  // Newsletter /news, /stop_news and /start news[_list] also run when only newsletter.telegram is on.
  if (!config.publicBotEnabled && !(await isNewsletterBotCommand(parsed))) return false
  try {
    const deps = await createDefaultPublicBotDeps()
    return await handlePublicBotCommand(message, parsed, deps)
  } catch (error) {
    console.error('[admin BOT WEBHOOK] public command error:', error)
    return true
  }
}

/** my_chat_member dispatch, active when the public bot or buyer order messages are on. */
async function tryBotMembership(update: MyChatMemberUpdate): Promise<void> {
  if (!getTelegramMiniAppConfig().publicBotEnabled && !getTelegramOrderMessagesConfig().enabled) return
  try {
    await handleMyChatMember(update, await createDefaultBotMembershipDeps())
  } catch (error) {
    console.error('[admin BOT WEBHOOK] my_chat_member error:', error instanceof Error ? error.message : error)
  }
}

/**
 * Process admin command asynchronously
 * Fire-and-forget to avoid Telegram timeout (5s limit)
 * 
 * @param chatId - Telegram Chat ID
 * @param text - Message text from user
 * @param userId - Ring Platform user ID (for permission checks)
 */
async function processAdminCommand(
  chatId: string,
  text: string,
  userId: string | null
): Promise<void> {
  let parsedCommand = null
  let executionResult = null

  try {
    // Get user role for permission checks
    let userRole = UserRolesArray.admin // Default to ADMIN
    if (userId) {
      const userResult = await db().findDocById<{ role?: string; name?: string }>('users', userId)
      if (userResult.success && userResult.data?.role) {
        userRole = assertKnownUserRole((userResult.data.role as UserRolesArray))
      }
    }

    // PALADIN Layer 3: Parse command via Anthropic (with spotlighting)
    parsedCommand = await parseAdminCommand(text, chatId)

    // PALADIN Layer 4: Validate tool input
    if (!validateToolInput(parsedCommand.toolName, parsedCommand.toolInput)) {
      executionResult = {
        success: false,
        error: 'Invalid command input. Please rephrase your request.',
      }
      await sendMessage(chatId, formatResponse(executionResult, parsedCommand))
      await logInteraction(chatId, userId, text, parsedCommand, executionResult)
      return
    }

    let authorName = 'Telegram Admin'
    if (userId) {
      const userResult = await db().findDocById<{ name?: string }>('users', userId)
      if (userResult.success && userResult.data?.name) {
        authorName = String(userResult.data.name)
      }
    }

    // Execute command
    executionResult = await executeCommand(parsedCommand, userRole, {
      chatId,
      userId,
      authorName,
    })

    // Format and send response
    const responseMessage = formatResponse(executionResult, parsedCommand)
    await sendMessage(chatId, responseMessage)

    // PALADIN Layer 5: Audit logging
    await logInteraction(chatId, userId, text, parsedCommand, executionResult)
  } catch (error: any) {
    console.error('[admin BOT] Error processing command:', error)

    // Send error message to user
    const errorMessage = `❌ <b>Internal Error</b>\n\nFailed to process command: ${error.message || 'Unknown error'}`
    await sendMessage(chatId, errorMessage)

    // Log error
    const errorResult = {
      success: false,
      error: error.message || 'Unknown error',
    }
    await logInteraction(chatId, userId, text, parsedCommand, errorResult)
  }
}

/**
 * GET /api/telegram/admin-bot/webhook
 * Health check endpoint
 */
export async function GET() {
  await connection()

  return NextResponse.json({
    status: 'ok',
    service: 'admin-telegram-bot',
    version: '1.0.0',
  })
}
