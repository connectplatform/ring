import { auth } from '@/auth'
import { redirect } from 'next/navigation'
import { ROUTES } from '@/constants/routes'
import { routing } from '@/i18n/routing'
import type { Locale } from '@/i18n/shared'
import { getTranslations } from 'next-intl/server'
import { getVendorEntity } from '@/features/entities/services/vendor-entity'
import VendorDashboardWrapper from '@/components/wrappers/vendor-dashboard-wrapper'
import { StoreOrdersService } from '@/features/store/services/orders-service'
import { connection } from 'next/server'
import VendorOrdersClient from './vendor-orders-client'

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'vendor.orders' })
  return { title: t('title'), description: t('description') }
}

export default async function VendorOrdersPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  await connection()

  const { locale } = await params
  const validLocale: Locale = routing.locales.includes(locale as Locale)
    ? (locale as Locale)
    : (routing.defaultLocale as Locale)

  const session = await auth()
  if (!session?.user?.id) redirect(ROUTES.LOGIN(validLocale))

  const vendorEntity = await getVendorEntity(session.user.id)
  if (!vendorEntity) redirect(ROUTES.VENDOR_START(validLocale))

  const { items: orders } = await StoreOrdersService.listOrdersForVendor(vendorEntity.id)
  const t = await getTranslations({ locale: validLocale, namespace: 'vendor.orders' })

  const rows = orders.map((order: any) => {
    const vendorSettlement = Array.isArray(order.vendorSettlements)
      ? order.vendorSettlements.find(
          (s: any) => s.vendorId === vendorEntity.id || s.vendorEntityId === vendorEntity.id,
        )
      : undefined
    const items = Array.isArray(order.items)
      ? order.items.filter((item: { product?: { ownerEntityId?: string; productOwner?: string; vendorId?: string }; vendorId?: string }) => {
          const owner =
            item.vendorId ||
            item.product?.ownerEntityId ||
            item.product?.productOwner ||
            item.product?.vendorId
          return owner === vendorEntity.id
        })
      : []
    return {
      id: order.id,
      status: order.status,
      total: order.total,
      promoCode: order.promoCode,
      discountAmount: order.discountAmount,
      createdAt: order.createdAt,
      shippingInfo: order.shippingInfo,
      items,
      vendorSettlement,
    }
  })

  return (
    <VendorDashboardWrapper locale={validLocale}>
      <div className="container mx-auto px-6 max-w-6xl">
        <VendorOrdersClient
          orders={rows}
          labels={{
            title: t('title'),
            empty: t('empty'),
            order: t('orderId'),
            status: t('status'),
            total: t('total'),
            net: t('netAmount'),
            date: t('date'),
            shipping: t('shipping'),
            items: t('items'),
            shippingFee: t('shippingFee'),
            pickup: t('pickup'),
            novaPost: t('novaPost'),
            expand: t('expand'),
            collapse: t('collapse'),
          }}
        />
      </div>
    </VendorDashboardWrapper>
  )
}
