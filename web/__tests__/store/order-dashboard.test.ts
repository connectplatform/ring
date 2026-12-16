import {
  buildOrderStatusLog,
  orderMilestoneIndex,
  readBuyerShipment,
  readOpportunityOffer,
  readPromotionConditions,
} from '@/features/store/lib/order-dashboard'

describe('readBuyerShipment', () => {
  it('reads the first warehouse waybill', () => {
    expect(
      readBuyerShipment({
        shipments: {
          wh1: { number: '20400000000001', status: 'In the city' },
        },
      }),
    ).toEqual({ number: '20400000000001', status: 'In the city' })
  })

  it('reads a legacy single shipment', () => {
    expect(readBuyerShipment({ shipment: { number: '59000000000011', status: 'Received' } })).toEqual({
      number: '59000000000011',
      status: 'Received',
    })
  })
})

describe('order status log', () => {
  it('marks packing as the current milestone and keeps canceled off the track', () => {
    expect(orderMilestoneIndex('processing')).toBe(2)
    expect(orderMilestoneIndex('completed')).toBe(4)
    expect(orderMilestoneIndex('canceled')).toBe(-1)
  })

  it('includes payment and Nova Post tracking rows', () => {
    const entries = buildOrderStatusLog({
      createdAt: '2026-12-07T11:14:00.000Z',
      status: 'processing',
      payment: { method: 'card', status: 'pending' },
      shipments: [{ number: '2040001', history: [{ status: 'In the city', date: '2026-12-08T09:00:00.000Z' }] }],
    })
    expect(entries.map((entry) => entry.kind)).toEqual(['placed', 'payment', 'status', 'tracking'])
    expect(entries[3]?.detail).toContain('2040001')
  })
})

describe('readPromotionConditions', () => {
  it('reads vendor promotion conditions from an opportunity', () => {
    expect(
      readPromotionConditions({
        vendor: { promotion: { conditions: 'Free delivery from 800 UAH' } },
      }),
    ).toBe('Free delivery from 800 UAH')
  })

  it('joins condition objects', () => {
    expect(
      readOpportunityOffer({
        id: 'op1',
        title: 'Spring honey',
        type: 'vendor_listing',
        vendor: { promotion: { conditions: { min: '2 jars', window: 'this week' } } },
      }),
    ).toEqual({
      id: 'op1',
      title: 'Spring honey',
      type: 'vendor_listing',
      conditions: '2 jars · this week',
    })
  })
})
