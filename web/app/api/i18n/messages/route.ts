import { NextResponse, connection } from 'next/server'
import { auth } from '@/auth'
import { isValidLocale, type Locale } from '@/lib/locale-config'
import { loadRequestMessages } from '@/lib/i18n/load-request-messages'
import {
  isPrivateMessageScope,
  resolveMessageScope,
} from '@/lib/i18n/message-scope-resolver'

/**
 * Delta dictionary for client navigations. Next.js Client Cache reuses the
 * `[locale]` layout, so scoped first-paint messages cannot rely on the layout
 * re-running. Scope is resolved on the server from `pathname`.
 * Do not set `export const dynamic` — incompatible with cacheComponents.
 */
export async function GET(request: Request) {
  await connection()
  const url = new URL(request.url)
  const localeParam = url.searchParams.get('locale')?.trim() ?? ''
  const pathname = url.searchParams.get('pathname')?.trim() || '/'

  if (!isValidLocale(localeParam)) {
    return NextResponse.json({ error: 'Unsupported locale' }, { status: 400 })
  }
  const locale = localeParam as Locale
  const scope = resolveMessageScope(pathname)

  if (isPrivateMessageScope(scope)) {
    const session = await auth()
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
  }

  const loaded = await loadRequestMessages(locale, pathname)
  const headers: HeadersInit = isPrivateMessageScope(scope)
    ? { 'Cache-Control': 'private, no-store' }
    : { 'Cache-Control': 'public, max-age=300, stale-while-revalidate=3600' }

  return NextResponse.json(
    { locale, scope: loaded.scope, messages: loaded.messages },
    { headers },
  )
}
