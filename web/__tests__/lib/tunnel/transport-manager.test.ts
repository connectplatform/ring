import {
  TUNNEL_PRIMARY_RETRY_COOLDOWN_MS,
  TunnelTransportManager,
} from '@/lib/tunnel/transport-manager'
import type { TunnelSubscriptionOptions } from '@/lib/tunnel/types'
import {
  TunnelConnectionState,
  TunnelProvider,
  TunnelTransport,
} from '@/lib/tunnel/types'

// Config mirror of production defaults: primary native WSS, SSE as fallback.
jest.mock('@/lib/tunnel/config', () => {
  const types = jest.requireActual('@/lib/tunnel/types')
  return {
    getTunnelConfig: () => ({
      transport: types.TunnelProvider.WEBSOCKET,
      retry: { enabled: true, maxAttempts: 3, delay: 1, backoff: 'exponential' },
      healthCheck: { enabled: false },
    }),
    detectEnvironment: () => ({}),
    detectProviderCredentials: () =>
      new Set([types.TunnelProvider.WEBSOCKET, types.TunnelProvider.SSE]),
    getProviderConnectionOptions: () => ({}),
  }
})

jest.mock('@/lib/tunnel/transports/websocket-transport', () => ({
  createWebSocketTransport: jest.fn(),
}))
jest.mock('@/lib/tunnel/transports/sse-transport', () => ({
  createSSETransport: jest.fn(),
}))
jest.mock('@/lib/tunnel/transports/polling-transport', () => ({
  createPollingTransport: jest.fn(),
}))

type Handler = (...args: unknown[]) => void

interface FakeTransport {
  transport: TunnelTransport
  emit: (event: string, data?: unknown) => void
}

/** Minimal TunnelTransport double with capture-able event handlers. */
function makeTransport(id: string, connectFails = false): FakeTransport {
  const handlers: Record<string, Set<Handler>> = {}
  let connected = false

  const transport = {
    connect: jest.fn(async () => {
      if (connectFails) {
        throw new Error(`${id}: connect failed`)
      }
      connected = true
    }),
    disconnect: jest.fn(async () => {
      connected = false
      handlers.disconnect?.forEach((handler) => handler({ reason: 'Manual disconnect' }))
    }),
    isConnected: () => connected,
    getConnectionState: () =>
      connected ? TunnelConnectionState.CONNECTED : TunnelConnectionState.DISCONNECTED,
    publish: jest.fn(async () => {}),
    subscribe: jest.fn(async (options: TunnelSubscriptionOptions) => ({
      id: `${id}-${options.channel}`,
      channel: options.channel,
      unsubscribe: jest.fn(),
    })),
    unsubscribe: jest.fn(async () => {}),
    on: jest.fn((event: string, handler: Handler) => {
      ;(handlers[event] ??= new Set()).add(handler)
    }),
    off: jest.fn((event: string) => {
      delete handlers[event]
    }),
    once: jest.fn(),
    getHealth: jest.fn(),
    getLatency: jest.fn(async () => 0),
    getProvider: () => TunnelProvider.WEBSOCKET,
  } as unknown as TunnelTransport

  return {
    transport,
    emit: (event, data) => handlers[event]?.forEach((handler) => handler(data)),
  }
}

const createWebSocketTransport = jest.requireMock(
  '@/lib/tunnel/transports/websocket-transport',
).createWebSocketTransport as jest.Mock
const createSSETransport = jest.requireMock('@/lib/tunnel/transports/sse-transport')
  .createSSETransport as jest.Mock

/** Let the async disconnect→reconnect chains (dynamic imports included) settle. */
const flush = async () => {
  await new Promise((resolve) => setTimeout(resolve, 30))
}

describe('TunnelTransportManager fallback hygiene', () => {
  beforeEach(() => {
    // mockReset also drops leftover mockResolvedValueOnce queues from a failed test.
    createWebSocketTransport.mockReset()
    createSSETransport.mockReset()
    // Unused providers (polling) must never be reached in this suite.
    createSSETransport.mockImplementation(async () => {
      throw new Error('SSE transport unexpectedly created')
    })
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('disposes a transport whose connect fails and detaches its event forwarding', async () => {
    const failing = makeTransport('ws-failing', true)
    const good = makeTransport('ws-good')
    const sse = makeTransport('sse-good')
    // First connect: WS fails → SSE good. Second connect (explicit): WS good.
    createWebSocketTransport
      .mockResolvedValueOnce(failing.transport)
      .mockResolvedValueOnce(good.transport)
    createSSETransport.mockResolvedValueOnce(sse.transport)

    const manager = new TunnelTransportManager()
    await manager.connect()

    expect(manager.getProvider()).toBe(TunnelProvider.SSE)
    expect(failing.transport.disconnect).toHaveBeenCalledTimes(1)
    // Forwarding removed for every event — an abandoned instance cannot drive the manager.
    expect(failing.transport.off).toHaveBeenCalledWith('disconnect')
    expect(failing.transport.off).toHaveBeenCalledWith('connect')
    expect(sse.transport.disconnect).not.toHaveBeenCalled()
    expect(good.transport.disconnect).not.toHaveBeenCalled()
  })

  it('stays on the fallback during the cooldown, then promotes back to the primary', async () => {
    const first = makeTransport('ws-1')
    const failingRetry = makeTransport('ws-2', true)
    const third = makeTransport('ws-3')
    const sseA = makeTransport('sse-a')
    const sseB = makeTransport('sse-b')
    createWebSocketTransport
      .mockResolvedValueOnce(first.transport)
      .mockResolvedValueOnce(failingRetry.transport)
      .mockResolvedValueOnce(third.transport)
    createSSETransport
      .mockResolvedValueOnce(sseA.transport)
      .mockResolvedValueOnce(sseB.transport)

    const base = 1_700_000_000_000
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(base)

    const manager = new TunnelTransportManager()
    await manager.connect()
    expect(manager.getProvider()).toBe(TunnelProvider.WEBSOCKET)

    // Native WSS self-heal exhausted → same-provider retry fails → fall back to SSE.
    first.emit('disconnect')
    await flush()
    expect(manager.getProvider()).toBe(TunnelProvider.SSE)
    expect(createWebSocketTransport).toHaveBeenCalledTimes(2)

    // Fallback drops inside the cooldown → retry SSE in place, no WebSocket attempt.
    nowSpy.mockReturnValue(base + TUNNEL_PRIMARY_RETRY_COOLDOWN_MS - 1)
    sseA.emit('disconnect')
    await flush()
    expect(manager.getProvider()).toBe(TunnelProvider.SSE)
    expect(createSSETransport).toHaveBeenCalledTimes(2)
    expect(createWebSocketTransport).toHaveBeenCalledTimes(2)

    // Cooldown elapsed → the next fallback disconnect promotes back to the primary.
    nowSpy.mockReturnValue(base + TUNNEL_PRIMARY_RETRY_COOLDOWN_MS + 1)
    sseB.emit('disconnect')
    await flush()
    expect(createWebSocketTransport).toHaveBeenCalledTimes(3)
    expect(manager.getProvider()).toBe(TunnelProvider.WEBSOCKET)
  })

  it('rekeys restored subscriptions and releases unknown ids without throwing', async () => {
    const first = makeTransport('ws-1')
    const second = makeTransport('ws-2')
    createWebSocketTransport
      .mockResolvedValueOnce(first.transport)
      .mockResolvedValueOnce(second.transport)

    const manager = new TunnelTransportManager()
    await manager.connect()

    const subscription = await manager.subscribe({ channel: 'notifications:inbox' })
    expect(subscription.id).toBe('ws-1-notifications:inbox')

    // Reconnect on the same provider restores subscriptions on the new transport.
    first.emit('disconnect')
    await flush()
    expect(second.transport.subscribe).toHaveBeenCalledTimes(1)

    const restoredId = 'ws-2-notifications:inbox'
    await manager.unsubscribe(restoredId)
    expect(second.transport.unsubscribe).toHaveBeenCalledWith(restoredId)

    // Old id (transport replaced) and never-seen ids are a no-op, not an error.
    await expect(manager.unsubscribe(subscription.id!)).resolves.toBeUndefined()
    await expect(manager.unsubscribe('missing')).resolves.toBeUndefined()
    expect(second.transport.unsubscribe).toHaveBeenCalledTimes(1)
  })
})
