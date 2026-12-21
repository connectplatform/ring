'use client'

import { useMessages } from 'next-intl'

type TranslationFn = {
  (key: string, ...args: unknown[]): string
  has: (key: string) => boolean
}

function readPath(root: unknown, path: string): unknown {
  if (!path) return root
  return path.split('.').reduce<unknown>((current, key) => {
    if (!current || typeof current !== 'object' || Array.isArray(current)) return undefined
    return (current as Record<string, unknown>)[key]
  }, root)
}

/**
 * Read a message tree without `useTranslations(namespace)`.
 * Public scopes omit `modules.admin` and `news`; missing keys fall through to
 * `has() === false` so admin chrome can use English defaults.
 */
export function useSafeNamespaceTranslator(namespace: string): TranslationFn {
  const messages = useMessages()
  const base = readPath(messages, namespace)

  const translate = ((key: string) => {
    const value = readPath(base, key)
    return typeof value === 'string' ? value : `${namespace}.${key}`
  }) as TranslationFn

  translate.has = (key: string) => typeof readPath(base, key) === 'string'
  return translate
}
