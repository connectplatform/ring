import 'server-only'

/**
 * `my_chat_member` updates for private chats: the user blocked (status `kicked`) or
 * unblocked/started (status `member`) the bot. Flips `telegramOrderMessages.reachable`
 * so the order status notifier stops or resumes. Code only: the clone webhook must list
 * `my_chat_member` in `allowed_updates` (setWebhook is an ops step, not done here).
 */
export type MyChatMemberUpdate = {
  chat: { id: number; type: string }
  from: { id: number; is_bot?: boolean }
  new_chat_member?: { status?: string }
}

export type BotMembershipDeps = {
  findUserByTelegramId: (telegramId: string) => Promise<{ id: string } | null>
  setReachable: (userId: string, telegramId: string, reachable: boolean) => Promise<unknown>
}

export type BotMembershipOutcome = 'blocked' | 'unblocked' | 'ignored' | 'unknown-user'

export async function handleMyChatMember(
  update: MyChatMemberUpdate | null | undefined,
  deps: BotMembershipDeps,
): Promise<BotMembershipOutcome> {
  if (!update || update.chat?.type !== 'private' || !update.from || update.from.is_bot) return 'ignored'
  const status = update.new_chat_member?.status
  const reachable = status === 'member' ? true : status === 'kicked' ? false : null
  if (reachable === null) return 'ignored'
  const telegramId = String(update.from.id)
  const user = await deps.findUserByTelegramId(telegramId).catch(() => null)
  if (!user?.id) return 'unknown-user'
  await deps.setReachable(user.id, telegramId, reachable)
  return reachable ? 'unblocked' : 'blocked'
}

export async function createDefaultBotMembershipDeps(): Promise<BotMembershipDeps> {
  const [userResolve, prefs] = await Promise.all([
    import('@/features/auth/services/user-resolve'),
    import('./order-message-preferences'),
  ])
  return {
    findUserByTelegramId: async (telegramId) => {
      const found = await userResolve.findUserByTelegramId(telegramId)
      return found ? userResolve.resolveCanonicalUserAfterTelegramMerge(found) : null
    },
    setReachable: (userId, telegramId, reachable) =>
      prefs.updateTelegramOrderMessagesPref(
        userId,
        telegramId,
        reachable ? { reachable: true, botStarted: true } : { reachable: false },
      ),
  }
}
