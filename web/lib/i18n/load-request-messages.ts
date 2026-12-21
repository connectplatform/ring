import 'server-only'

import { headers } from 'next/headers'
import { buildMessages } from '@/lib/i18n'
import {
  resolveMessageScope,
  type MessageScope,
} from '@/lib/i18n/message-scopes'
import { withStoreCategoryLabels } from '@/features/store/services/store-category-messages'

export type RequestMessages = {
  pathname: string | null
  scope: MessageScope
  messages: Record<string, unknown>
}

/** Path from proxy `x-pathname`, then `x-url`. Null means the header was missing. */
export async function readRequestPathname(): Promise<string | null> {
  const headersList = await headers()
  const pathname = headersList.get('x-pathname')
  if (pathname) return pathname
  const xUrl = headersList.get('x-url')
  if (!xUrl) return null
  try {
    return new URL(xUrl).pathname
  } catch {
    return null
  }
}

/**
 * One loader for layout client messages, getRequestConfig, and the delta API.
 * Missing path headers use `public` so a route-specific namespace is not dropped.
 */
export async function loadRequestMessages(
  locale: string,
  pathname: string | null,
): Promise<RequestMessages> {
  const scope = pathname ? resolveMessageScope(pathname) : 'public'
  const messages = await withStoreCategoryLabels(await buildMessages(locale, scope), locale)
  return { pathname, scope, messages }
}
