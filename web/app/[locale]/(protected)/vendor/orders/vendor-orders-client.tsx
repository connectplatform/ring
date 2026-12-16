'use client'

import { Fragment, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

interface VendorOrderItem {
  name?: string
  quantity?: number
  price?: string | number
  product?: { name?: string }
}

interface VendorOrderRow {
  id: string
  status?: string
  total?: number
  createdAt?: string
  promoCode?: string
  discountAmount?: number
  shippingInfo?: {
    method?: string
    address?: string
    city?: string
    location?: { name?: string; address?: string } | null
  }
  items?: VendorOrderItem[]
  vendorSettlement?: {
    subtotal: number
    commission: number
    shippingFee?: number
    netAmount: number
    status: string
  }
}

interface VendorOrdersClientProps {
  orders: VendorOrderRow[]
  labels: {
    title: string
    empty: string
    order: string
    status: string
    total: string
    net: string
    date: string
    shipping: string
    items: string
    shippingFee: string
    pickup: string
    novaPost: string
    expand: string
    collapse: string
  }
}

export default function VendorOrdersClient({ orders, labels }: VendorOrdersClientProps) {
  const [openId, setOpenId] = useState<string | null>(null)

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">{labels.title}</h1>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{labels.order}</CardTitle>
        </CardHeader>
        <CardContent>
          {orders.length === 0 ? (
            <p className="text-sm text-muted-foreground">{labels.empty}</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-muted-foreground border-b">
                  <th className="py-2 pr-4">{labels.order}</th>
                  <th className="py-2 pr-4">{labels.status}</th>
                  <th className="py-2 pr-4">{labels.total}</th>
                  <th className="py-2 pr-4">{labels.net}</th>
                  <th className="py-2">{labels.date}</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => {
                  const open = openId === order.id
                  const info = order.shippingInfo
                  const method =
                    info?.method === 'pickup'
                      ? labels.pickup
                      : info?.method === 'nova-post'
                        ? labels.novaPost
                        : info?.method || '—'
                  const place = info?.location?.name || info?.location?.address || [info?.address, info?.city].filter(Boolean).join(', ')
                  return (
                    <Fragment key={order.id}>
                      <tr className="border-b border-border/50">
                        <td className="py-2 pr-4">
                          <button type="button" className="font-mono text-xs underline" onClick={() => setOpenId(open ? null : order.id)}>
                            {order.id}
                          </button>
                          <div className="text-[10px] text-muted-foreground">{open ? labels.collapse : labels.expand}</div>
                        </td>
                        <td className="py-2 pr-4">
                          <Badge variant="secondary">{order.status ?? 'unknown'}</Badge>
                        </td>
                        <td className="py-2 pr-4">
                          {order.total?.toFixed(2) ?? '—'}
                          {order.discountAmount ? (
                            <div className="text-xs text-muted-foreground">
                              {order.promoCode || 'promo'} -{order.discountAmount.toFixed(2)}
                            </div>
                          ) : null}
                        </td>
                        <td className="py-2 pr-4">
                          {order.vendorSettlement?.netAmount?.toFixed(2) ?? '—'}
                        </td>
                        <td className="py-2 text-muted-foreground">
                          {order.createdAt ? new Date(order.createdAt).toLocaleString() : '—'}
                        </td>
                      </tr>
                      {open ? (
                        <tr className="border-b border-border/50 bg-muted/30">
                          <td colSpan={5} className="px-2 py-3 space-y-2">
                            <div>{labels.shipping}: {method}{place ? ` — ${place}` : ''}</div>
                            <div>
                              {labels.shippingFee}: {order.vendorSettlement?.shippingFee?.toFixed(2) ?? '—'}
                              {' · '}
                              {order.vendorSettlement?.subtotal?.toFixed(2) ?? '—'} → {order.vendorSettlement?.netAmount?.toFixed(2) ?? '—'}
                            </div>
                            <div className="font-medium">{labels.items}</div>
                            <ul className="space-y-1">
                              {(order.items || []).map((item, index) => (
                                <li key={`${order.id}-${index}`}>
                                  {(item.name || item.product?.name || 'Item')} × {item.quantity || 1}
                                </li>
                              ))}
                            </ul>
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
