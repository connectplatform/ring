'use client'

import { useCallback, useRef } from 'react'
import Script from 'next/script'
import { getSupportPaypalImageUrl, getSupportPaypalSdkUrl } from './config'

type PayPalDonationButton = {
  render: (selector: string) => void
}

type PayPalGlobal = {
  Donation?: {
    Button: (options: {
      env: 'production' | 'sandbox'
      hosted_button_id: string
      image: { src: string; alt: string; title: string }
    }) => PayPalDonationButton
  }
}

const CONTAINER_ID = 'donate-button'

/**
 * PayPal hosted Donate button. Loads the Donate SDK once and renders into
 * #donate-button. onReady runs on first load and again on every remount, so
 * the container is checked before rendering to avoid a second button.
 */
export function PayPalDonateButton({
  hostedButtonId,
  alt,
  title,
}: {
  hostedButtonId: string
  alt: string
  title: string
}) {
  const containerRef = useRef<HTMLDivElement>(null)

  const renderButton = useCallback(() => {
    const container = containerRef.current
    if (!container) return
    if (container.dataset.rendered === 'true' || container.childElementCount > 0) return
    const paypal = (window as unknown as { PayPal?: PayPalGlobal }).PayPal
    if (!paypal?.Donation?.Button) return
    container.dataset.rendered = 'true'
    try {
      paypal.Donation.Button({
        env: 'production',
        hosted_button_id: hostedButtonId,
        image: { src: getSupportPaypalImageUrl(), alt, title },
      }).render(`#${CONTAINER_ID}`)
    } catch {
      // The fallback link next to the button stays visible if the SDK fails.
      container.dataset.rendered = 'false'
    }
  }, [alt, hostedButtonId, title])

  return (
    <>
      <div id={CONTAINER_ID} ref={containerRef} className="min-h-[47px]" />
      <Script
        id="paypal-donate-sdk"
        src={getSupportPaypalSdkUrl()}
        strategy="afterInteractive"
        onReady={renderButton}
      />
    </>
  )
}
