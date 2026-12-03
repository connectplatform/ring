import { getSystemConfigSnapshot } from '@/lib/ring-config-core'

const DEFAULT_HOSTING_HREF = 'https://ringdom.org/calculator'
const DEFAULT_GITHUB_REPO = 'https://github.com/connectplatform/ring'
const PAYPAL_DONATE_SDK_URL = 'https://www.paypalobjects.com/donate/sdk/donate-sdk.js'
const PAYPAL_DONATE_IMAGE_URL = 'https://www.paypalobjects.com/en_US/i/btn/btn_donateCC_LG.gif'

export function getSupportPaypalHostedButtonId(): string | null {
  const id = getSystemConfigSnapshot().support?.paypal?.hostedButtonId?.trim()
  return id || null
}

export function getSupportPaypalFallbackUrl(buttonId: string): string {
  return `https://www.paypal.com/donate/?hosted_button_id=${encodeURIComponent(buttonId)}`
}

export function getSupportPaypalSdkUrl(): string {
  return PAYPAL_DONATE_SDK_URL
}

export function getSupportPaypalImageUrl(): string {
  return PAYPAL_DONATE_IMAGE_URL
}

export function getSupportHostingHref(): string {
  const href = getSystemConfigSnapshot().support?.upsell?.href?.trim()
  return href || DEFAULT_HOSTING_HREF
}

export function getSupportGithubRepoUrl(): string {
  const href = getSystemConfigSnapshot().social?.github?.trim()
  return href || DEFAULT_GITHUB_REPO
}

export function getSupportGithubIssuesUrl(): string {
  const repo = getSupportGithubRepoUrl().replace(/\/$/, '')
  return `${repo}/issues`
}
