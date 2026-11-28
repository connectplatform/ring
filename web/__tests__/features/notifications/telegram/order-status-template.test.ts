import { describe, expect, it } from '@jest/globals'
import {
  buildOrderStatusMessage,
  formatOrderTotal,
  summarizeItems,
} from '@/features/notifications/channels/telegram/order-status-template'
import en from '@/locales/en/telegram-mini-app.json'
import uk from '@/locales/uk/telegram-mini-app.json'
import ru from '@/locales/ru/telegram-mini-app.json'
import de from '@/locales/de/telegram-mini-app.json'
import es from '@/locales/es/telegram-mini-app.json'

const STATUSES = ['paid', 'processing', 'shipped', 'completed', 'canceled'] as const

const base = {
  orderId: 'order_1_abc',
  status: 'paid' as const,
  locale: 'en',
  messages: en as Record<string, unknown>,
  items: [
    { name: 'Apples', quantity: 2 },
    { name: 'Milk <1L>', quantity: 1 },
  ],
  total: 120,
  currency: 'UAH',
  native: { amount: 2.5, symbol: 'RING' },
  orderUrl: 'https://shop.example/en/tg-mini-app/orders/order_1_abc',
}

describe('order status template', () => {
  it('renders number, status, items, fiat plus native total and a web_app button', () => {
    const msg = buildOrderStatusMessage(base)
    expect(msg.text).toContain('<b>Order order_1_abc</b>')
    expect(msg.text).toContain('Payment received.')
    expect(msg.text).toContain('Status: paid')
    expect(msg.text).toContain('Apples × 2, Milk &lt;1L&gt; × 1')
    expect(msg.text).toContain('Total: 120 UAH (2.5 RING)')
    expect(msg.text).toContain('/stop_orders')
    expect(msg.replyMarkup).toEqual({
      inline_keyboard: [[{ text: 'Open order', web_app: { url: base.orderUrl } }]],
    })
  })

  it('adds the tracking number only on shipped', () => {
    expect(buildOrderStatusMessage({ ...base, trackingNumber: '2045001' }).text).not.toContain('2045001')
    const shipped = buildOrderStatusMessage({ ...base, status: 'shipped', trackingNumber: '2045001' })
    expect(shipped.text).toContain('Tracking number: 2045001')
    expect(shipped.text).toContain('on its way')
  })

  it('skips the button without an https url and the native part without a rate', () => {
    const msg = buildOrderStatusMessage({ ...base, orderUrl: 'http://localhost:3000/x', native: null })
    expect(msg.replyMarkup).toBeUndefined()
    expect(msg.text).toContain('Total: 120 UAH')
    expect(msg.text).not.toContain('RING')
  })

  it('caps the item list and counts the rest', () => {
    const items = ['a', 'b', 'c', 'd', 'e'].map((name) => ({ name, quantity: 1 }))
    expect(summarizeItems(items, en)).toBe('a × 1, b × 1, c × 1, and 2 more')
    expect(summarizeItems([], en)).toBeNull()
  })

  it('formats totals defensively', () => {
    expect(formatOrderTotal(null, 'UAH', null, 'en')).toBeNull()
    expect(formatOrderTotal(10.555, 'UAH', { amount: 0, symbol: 'RING' }, 'en')).toBe('10.56 UAH')
  })

  it.each([
    ['en', en],
    ['uk', uk],
    ['ru', ru],
    ['de', de],
    ['es', es],
  ])('has every key for %s with no raw key fallbacks or em dashes', (locale, messages) => {
    for (const status of STATUSES) {
      const msg = buildOrderStatusMessage({
        ...base,
        status,
        locale,
        messages: messages as Record<string, unknown>,
        trackingNumber: '1',
        items: ['a', 'b', 'c', 'd'].map((name) => ({ name, quantity: 1 })),
      })
      expect(msg.text).not.toMatch(/orderMessages\.|status\.(paid|processing|shipped|completed|canceled)/)
      expect(msg.text).not.toContain('\u2014')
      expect((msg.replyMarkup as { inline_keyboard: { text: string }[][] }).inline_keyboard[0][0].text).not.toBe('button')
    }
  })
})
