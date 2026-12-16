'use client'

import React, { useState, useEffect, useMemo, useActionState, useRef } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useStoreHrefs, useStoreSurface } from '@/features/store/context/store-surface-context'
import { buildCheckoutReturnUrl, storeSurfacePaths } from '@/features/store/lib/store-surface'
import { useStore } from '@/features/store/context'
import { PrebillingPage, type BillingData } from '@/features/store/components/checkout/prebilling-page'
import { ReviewStep } from '@/features/store/components/checkout/review-step'
import type { Locale } from '@/i18n/shared'
import { useTranslations } from 'next-intl'
import { useToast } from '@/hooks/use-toast'
import { stashReferralCheckoutFlash } from '@/features/refcodes/lib/checkout-referral-flash'
import { SpecialOfferModal } from '@/features/store/components/special-offer-modal'
import type { StorePaymentMethods } from '@/features/store/types'
import { getMainCurrencySymbol } from '@/lib/ring-config-core'
import { flattenShippingAddress } from '@/features/store/lib/flatten-shipping-address'
import { isCheckoutSpecialOfferEnabledForVendors } from '@/app/_actions/vendor-actions'
import { DEFAULT_STORE_SETTINGS, quoteFromSettings } from '@/features/store/types/store-settings'
import { cartLineVendorId } from '@/features/store/lib/cart-pricing'
import { followCheckoutResult } from '@/lib/payments/checkout-redirect'
import CheckoutDeepLink from './checkout-deep-link'
import { normalizePaymentRail } from '@/lib/payments/conductor/types'
import {
  placeAndPayStoreOrder,
  type PlaceAndPayStoreOrderState,
} from '@/app/_actions/store-checkout-payment'
import { useFormStatus } from 'react-dom'

export default function CheckoutClient({
  locale,
  returnPath,
}: {
  locale: Locale
  /**
   * Localized, same-origin path the payment provider returns to (for example
   * `/uk/tg-mini-app/store/checkout/processing`). Default: the surface processing screen.
   */
  returnPath?: string
}) {
  const router = useRouter()
  const storeSurface = useStoreSurface()
  const storeHrefs = useStoreHrefs(locale)
  const surfacePaths = useMemo(() => storeSurfacePaths(storeSurface), [storeSurface])
  const [orderId, setOrderId] = useState<string | null>(null)
  // Idempotency contract: one key per checkout session, reused across retries so a
  // client retry after timeout never double-charges the native treasury.
  const [idempotencyKey] = useState(() =>
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `ck_${Date.now()}_${Math.random().toString(36).slice(2)}`,
  )
  const { cartItems, clearCart, appliedPromoCode, setAppliedPromoCode, storefrontSettings } = useStore()
  const [step, setStep] = useState<'prebilling' | 'review' | 'confirmation'>('prebilling')
  const [billingData, setBillingData] = useState<BillingData | null>(null)
  const t = useTranslations('modules.store.checkout')
  const { success: toastSuccess } = useToast()
  const [showOffer, setShowOffer] = useState(false)
  const handledStateRef = useRef<PlaceAndPayStoreOrderState | null>(null)
  const currency = getMainCurrencySymbol()
  const billingRef = useRef(billingData)
  const cartRef = useRef(cartItems)
  const promoRef = useRef(appliedPromoCode)
  const settingsRef = useRef(storefrontSettings)
  billingRef.current = billingData
  cartRef.current = cartItems
  promoRef.current = appliedPromoCode
  settingsRef.current = storefrontSettings

  const placeOrderAction = async (
    _prev: PlaceAndPayStoreOrderState | null,
    _fd: FormData,
  ): Promise<PlaceAndPayStoreOrderState> => {
    const billing = billingRef.current
    if (!billing) return { error: 'Missing billing data' }

    const shippingFlat = flattenShippingAddress(billing.shippingAddress)
    const billingFlat = billing.billingAddressSameAsShipping
      ? shippingFlat
      : flattenShippingAddress(billing.billingAddress)

    const items = cartRef.current.map((i) => ({
      productId: i.product.id,
      name: i.product.name,
      price: String(i.product.price),
      currency,
      quantity: i.quantity,
      selectedVariants: i.selectedVariants,
      finalPrice: i.finalPrice,
      product: {
        id: i.product.id,
        name: i.product.name,
        price: String(i.product.price),
        productOwner:
          (i.product as { productOwner?: string; vendorId?: string }).productOwner ||
          (i.product as { vendorId?: string }).vendorId,
      },
    }))

    const settings = settingsRef.current ?? DEFAULT_STORE_SETTINGS
    const quote = quoteFromSettings({
      lines: cartRef.current.map((item) => ({
        unitPrice: item.finalPrice || parseFloat(String(item.product.price || '0')),
        quantity: item.quantity,
        promotions: item.product.promotions,
        vendorEntityId: cartLineVendorId(item.product),
      })),
      settings,
      method: billing.shippingMethod,
      promoCode: promoRef.current,
    })
    const cartTotal = quote.subtotal
    const total = quote.total
    const rail = normalizePaymentRail(billing.paymentMethod)

    const orderPayload = {
      items,
      total,
      subtotal: cartTotal,
      promoCode: promoRef.current || undefined,
      shippingInfo: {
        firstName: billing.firstName,
        lastName: billing.lastName,
        email: billing.email,
        phone: billing.phone || shippingFlat.phone,
        address: shippingFlat.address,
        city: shippingFlat.city,
        postalCode: shippingFlat.postalCode,
        country: shippingFlat.country,
        method: billing.shippingMethod,
        location: billing.shippingLocation,
      },
      billingInfo: {
        ...billingFlat,
        firstName: billing.firstName,
        lastName: billing.lastName,
        email: billing.email,
      },
      payment: {
        method: rail,
        status: 'pending' as const,
      },
      status: 'new' as const,
    }

    const fd = new FormData()
    fd.set('payload', JSON.stringify(orderPayload))
    fd.set('paymentMethod', rail)
    fd.set('idempotencyKey', idempotencyKey)
    if (billing.paymentCurrency) {
      fd.set('paymentCurrency', billing.paymentCurrency)
    }
    fd.set(
      'returnUrl',
      buildCheckoutReturnUrl(window.location.origin, locale, storeSurface, returnPath),
    )
    fd.set('locale', locale)
    try {
      const { readCurtainAttributionClient, serializeCurtainAttribution } = await import(
        '@/features/curtain/lib/attribution-storage'
      )
      fd.set('curtainAttributionJson', serializeCurtainAttribution(readCurtainAttributionClient()))
    } catch {
      /* private mode / SSR */
    }
    return placeAndPayStoreOrder(null, fd)
  }

  const [placeState, placeAction] = useActionState(placeOrderAction, null)

  const vendorOwnerRefs = useMemo(() => {
    return cartItems
      .map((i) => {
        const p = i.product as { productOwner?: string; ownerEntityId?: string; vendorId?: string }
        return p.ownerEntityId || p.productOwner || p.vendorId || ''
      })
      .filter(Boolean)
  }, [cartItems])

  useEffect(() => {
    let cancelled = false
    if (vendorOwnerRefs.length === 0) {
      setShowOffer(Boolean(storefrontSettings?.promotions.checkoutSpecialOfferEnabled))
      return
    }
    void isCheckoutSpecialOfferEnabledForVendors(vendorOwnerRefs)
      .then((enabled) => {
        if (!cancelled) {
          setShowOffer(enabled || Boolean(storefrontSettings?.promotions.checkoutSpecialOfferEnabled))
        }
      })
      .catch(() => {
        if (!cancelled) setShowOffer(false)
      })
    return () => {
      cancelled = true
    }
  }, [vendorOwnerRefs, storefrontSettings])

  useEffect(() => {
    if (!placeState || placeState === handledStateRef.current) return
    handledStateRef.current = placeState

    if (placeState.error) {
      if (placeState.error === 'promo_per_user_cap' || placeState.error === 'promo_inactive') {
        setAppliedPromoCode(null)
        alert(placeState.error === 'promo_per_user_cap' ? t('promoPerUserCap') : t('promoInactive'))
      } else {
        alert(placeState.error)
      }
      return
    }

    if (placeState.orderId) setOrderId(placeState.orderId)

    if (placeState.referralApplied) {
      // Redirect rails leave the page, so stash the flash instead of toasting.
      const rail = normalizePaymentRail(billingData?.paymentMethod)
      if (rail === 'card' || rail === 'paypal') {
        stashReferralCheckoutFlash({ referralCode: placeState.referralCode })
      } else {
        toastSuccess({
          title: t('referralApplied'),
          description: placeState.referralCode
            ? t('referralAppliedToast', { code: placeState.referralCode })
            : t('referralAppliedToastGeneric'),
        })
      }
    }

    if (placeState.doneInline) {
      clearCart()
      router.push(`/${locale}${surfacePaths.checkoutStatus('success')}`)
      return
    }

    if (placeState.redirect || placeState.paymentUrl || placeState.paymentFields) {
      followCheckoutResult({
        redirect: placeState.redirect,
        paymentUrl: placeState.paymentUrl,
        paymentFields: placeState.paymentFields,
      })
      return
    }

    if (placeState.success && placeState.orderId) {
      setStep('confirmation')
    }
  }, [placeState, billingData, clearCart, locale, router, t, toastSuccess, surfacePaths])

  const handleProceedToPayment = async (data: BillingData) => {
    setBillingData(data)
    setStep('review')
  }

  if (step === 'confirmation' && orderId) {
    return (
      <div>
        <h1 className="text-2xl font-semibold mb-4">{t('orderConfirmed')}</h1>
        <div className="mb-6">
          {t('yourOrderId')}: {orderId}
        </div>
        <Link className="underline" href={storeHrefs.store}>
          {t('continueShopping')}
        </Link>
      </div>
    )
  }

  const preview = quoteFromSettings({
    lines: cartItems.map((item) => ({
      unitPrice: item.finalPrice ?? parseFloat(item.product.price || '0'),
      quantity: item.quantity,
      promotions: item.product.promotions,
      vendorEntityId: cartLineVendorId(item.product),
    })),
    settings: storefrontSettings ?? DEFAULT_STORE_SETTINGS,
    promoCode: appliedPromoCode,
    method: 'pickup',
  })
  const cartTotal = Math.max(0, preview.subtotal - preview.discount)

  return (
    <div>
      <SpecialOfferModal
        offer={{
          id: 'checkout-offer-1',
          title: t('specialOfferTitle'),
          description: t('specialOfferDesc'),
          price: undefined,
          currency: currency as 'USD' | 'UAH' | 'EUR' | 'RING',
          expiresAt: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
          ctaText: t('specialOfferCta'),
          dismissText: t('dismiss'),
          onClick: () => setShowOffer(false),
        }}
        open={showOffer}
        onOpenChange={setShowOffer}
        floating
      />

      {step === 'prebilling' && (
        <PrebillingPage
          cartItems={cartItems}
          cartTotal={{ [currency]: cartTotal } as Record<StorePaymentMethods, number>}
          currency={currency}
          mainCurrency={currency}
          onProceedToPayment={handleProceedToPayment}
          returnTo={`/${locale}${surfacePaths.checkout}`}
        />
      )}

      {step === 'review' && billingData && (
        <div className="max-w-4xl mx-auto px-4 py-8">
          <h1 className="text-2xl font-semibold mb-6">{t('reviewOrder')}</h1>
          <div className="space-y-6">
            <form action={placeAction}>
              <ReviewStepSubmit shippingMethod={billingData.shippingMethod} />
            </form>
            <div className="flex gap-3">
              <button className="underline" onClick={() => setStep('prebilling')} type="button">
                {t('back')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ?product=<id>&qty=<n> deep-link preload (marketing-site "Add to cart" CTAs) */}
      <CheckoutDeepLink />
    </div>
  )
}

function ReviewStepSubmit({ shippingMethod }: { shippingMethod?: string }) {
  const { pending } = useFormStatus()
  return <ReviewStep submitting={pending} asFormSubmit shippingMethod={shippingMethod} />
}
