/**
 * @jest-environment node
 */
jest.mock('server-only', () => ({}), { virtual: true })

import { handleMyChatMember, type BotMembershipDeps } from '@/features/telegram-mini-app/services/bot-membership'

function deps(user: { id: string } | null = { id: 'u1' }) {
  const d: BotMembershipDeps = {
    findUserByTelegramId: jest.fn(async () => user),
    setReachable: jest.fn(async () => undefined),
  }
  return d
}

const update = (status: string, type = 'private', isBot = false) => ({
  chat: { id: 5, type },
  from: { id: 5, is_bot: isBot },
  new_chat_member: { status },
})

describe('handleMyChatMember', () => {
  it('kicked marks unreachable, member marks reachable again', async () => {
    const d = deps()
    expect(await handleMyChatMember(update('kicked'), d)).toBe('blocked')
    expect(d.setReachable).toHaveBeenLastCalledWith('u1', '5', false)
    expect(await handleMyChatMember(update('member'), d)).toBe('unblocked')
    expect(d.setReachable).toHaveBeenLastCalledWith('u1', '5', true)
  })

  it('ignores groups, bots, other statuses and unknown users', async () => {
    const d = deps()
    expect(await handleMyChatMember(update('kicked', 'group'), d)).toBe('ignored')
    expect(await handleMyChatMember(update('kicked', 'private', true), d)).toBe('ignored')
    expect(await handleMyChatMember(update('administrator'), d)).toBe('ignored')
    expect(await handleMyChatMember(null, d)).toBe('ignored')
    expect(await handleMyChatMember(update('kicked'), deps(null))).toBe('unknown-user')
    expect(d.setReachable).not.toHaveBeenCalled()
  })
})
