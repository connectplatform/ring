'use client'

import { NextIntlClientProvider } from 'next-intl'
import { ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import { usePathname } from 'next/navigation'
import { hasMemberPrivileges, hasRoleAtLeast, UserRolesArray } from '@/features/auth/user-role'
import { mergeMessageRecords, type JsonRecord } from '@/lib/i18n/merge-messages'
import {
  resolveMessageScope,
  scopesCover,
  type MessageScope,
} from '@/lib/i18n/message-scope-resolver'

type Props = {
  children: ReactNode
  locale: string
  messages: JsonRecord
  initialScope: MessageScope
}

type MessagesResponse = {
  scope: MessageScope
  messages: JsonRecord
}

async function fetchScopeMessages(locale: string, pathname: string): Promise<MessagesResponse | null> {
  const params = new URLSearchParams({ locale, pathname })
  const response = await fetch(`/api/i18n/messages?${params.toString()}`, {
    credentials: 'same-origin',
  })
  if (!response.ok) return null
  const body = (await response.json()) as MessagesResponse
  if (!body?.messages || typeof body.messages !== 'object') return null
  return body
}

/**
 * Client dictionary for the locale shell.
 * Layout messages are scoped to the first request. Next.js Client Cache reuses
 * that layout on soft navigation, so missing scopes load from `/api/i18n/messages`
 * and accumulate for the rest of the session.
 *
 * This component *is* the intl provider. Pathname must come from `next/navigation`.
 * `@/i18n/routing` `usePathname` calls `useLocale()` and throws "No intl context found"
 * when invoked above `NextIntlClientProvider`.
 */
export function I18nProvider({ children, locale, messages, initialScope }: Props) {
  const pathname = usePathname()
  const { data: session } = useSession()
  const [merged, setMerged] = useState<JsonRecord>(messages)
  const loadedScopes = useRef<Set<MessageScope>>(new Set([initialScope]))
  const inflight = useRef<Map<string, Promise<void>>>(new Map())

  useEffect(() => {
    setMerged((prev) => mergeMessageRecords(prev, messages))
    loadedScopes.current.add(initialScope)
  }, [messages, initialScope])

  const ensurePath = (path: string) => {
    const needed = resolveMessageScope(path)
    if (scopesCover(loadedScopes.current, needed)) return Promise.resolve()
    const key = `${locale}:${needed}`
    const existing = inflight.current.get(key)
    if (existing) return existing
    const task = fetchScopeMessages(locale, path)
      .then((body) => {
        if (!body) return
        loadedScopes.current.add(body.scope)
        setMerged((prev) => mergeMessageRecords(prev, body.messages))
      })
      .finally(() => {
        inflight.current.delete(key)
      })
    inflight.current.set(key, task)
    return task
  }

  useEffect(() => {
    void ensurePath(pathname || '/')
    // ensurePath closes over locale and refs; pathname is the navigation signal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, locale])

  useEffect(() => {
    const role = session?.user?.role
    // Signed-in chrome (push prompt, games, profile) needs the authenticated bundle
    // after first paint. Public home stays lean for anonymous visitors.
    if (hasRoleAtLeast(role, UserRolesArray.subscriber)) {
      void ensurePath('/notifications')
    }
    if (hasMemberPrivileges(role)) {
      void ensurePath('/admin')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user?.role, locale])

  useEffect(() => {
    const prefetchFromEvent = (event: Event) => {
      const target = event.target
      if (!(target instanceof Element)) return
      const anchor = target.closest('a[href]')
      if (!(anchor instanceof HTMLAnchorElement)) return
      const href = anchor.getAttribute('href')
      if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:')) {
        return
      }
      try {
        const url = new URL(href, window.location.origin)
        if (url.origin !== window.location.origin) return
        void ensurePath(url.pathname)
      } catch {
        /* ignore malformed href */
      }
    }
    document.addEventListener('pointerover', prefetchFromEvent)
    document.addEventListener('focusin', prefetchFromEvent)
    return () => {
      document.removeEventListener('pointerover', prefetchFromEvent)
      document.removeEventListener('focusin', prefetchFromEvent)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale])

  const providerMessages = useMemo(() => merged, [merged])

  return (
    <NextIntlClientProvider locale={locale} messages={providerMessages} timeZone="Europe/Kyiv">
      {children}
    </NextIntlClientProvider>
  )
}
