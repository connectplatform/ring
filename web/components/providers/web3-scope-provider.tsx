'use client'

import { usePathname } from 'next/navigation'
import { createContext, useContext, useEffect, useState, type ComponentType, type ReactNode } from 'react'
import type { State } from 'wagmi'
import { pathNeedsWeb3, pathnameWithoutLocaleClient } from '@/lib/pathname-without-locale'

/**
 * Latches true once wagmi's Web3Provider has mounted at least once (retained
 * after that). Wagmi-hook components (e.g. SignInWalletListItem) must gate
 * their render on this — they run useConfig() at mount and would crash with
 * WagmiProviderNotFoundError during the provider's lazy first load.
 */
const Web3ScopeReadyContext = createContext(false)

export function useWeb3ScopeReady(): boolean {
  return useContext(Web3ScopeReadyContext)
}

function useWagmiInitialState(): State | undefined {
  const [initialState, setInitialState] = useState<State | undefined>(undefined)

  useEffect(() => {
    import('@/lib/wagmi-config').then(({ wagmiConfig }) => {
      import('wagmi').then(({ cookieToInitialState }) => {
        setInitialState(cookieToInitialState(wagmiConfig, document.cookie))
      })
    })
  }, [])

  return initialState
}

type Web3ProviderComponent = ComponentType<{
  initialState?: State
  children: ReactNode
}>

type Web3ScopeProviderProps = {
  children: ReactNode
}

/**
 * Mount wagmi on crypto routes only (lazy chunk + cookie hydration).
 * Root layout mounts above NextIntlClientProvider — use `next/navigation` pathname + locale strip.
 *
 * Do not use next/dynamic `{ ssr: false }` here: Next.js 16 cacheComponents treats that as a
 * CSR bailout for the whole route. `/login` is a web3 path (wallet connect), so the old
 * pattern painted a white screen with only the metadata title.
 */
function Web3ScopeProviderInner({ children }: Web3ScopeProviderProps) {
  const pathname = usePathname()
  const pathWithoutLocale = pathnameWithoutLocaleClient(pathname ?? '/')
  const initialState = useWagmiInitialState()
  const [Web3Provider, setWeb3Provider] = useState<Web3ProviderComponent | null>(null)
  // Latch: true forever after the first successful provider mount (retained
  // wagmi — see FIX note below). Late-mounted wagmi-hook rows gate on this.
  const [everMounted, setEverMounted] = useState(false)
  const needsWeb3 = pathNeedsWeb3(pathWithoutLocale)

  // FIX (WagmiProviderNotFoundError): retain wagmi once loaded. Removing the
  // provider mid-tree on route change (e.g. /wallet -> /notifications) crashed
  // still-visible wallet components that call useConnection()/useBalance
  // during the transition, aborting navigation ("stuck on /wallet").
  // Lazy first-load stays: on non-web3 paths we simply never load the chunk.
  useEffect(() => {
    if (Web3Provider) return
    if (!needsWeb3) return
    let cancelled = false
    import('@/providers/web3-provider').then((mod) => {
      if (!cancelled) setWeb3Provider(() => mod.Web3Provider)
    })
    return () => {
      cancelled = true
    }
  }, [needsWeb3, Web3Provider])

  useEffect(() => {
    if (Web3Provider && !everMounted) setEverMounted(true)
  }, [Web3Provider, everMounted])

  if (!needsWeb3 || !Web3Provider) {
    return (
      <Web3ScopeReadyContext.Provider value={everMounted}>
        {children}
      </Web3ScopeReadyContext.Provider>
    )
  }

  return (
    <Web3ScopeReadyContext.Provider value={everMounted || true}>
      <Web3Provider initialState={initialState}>{children}</Web3Provider>
    </Web3ScopeReadyContext.Provider>
  )
}

export function Web3ScopeProvider({ children }: Web3ScopeProviderProps) {
  // Do not pass `children` as the Suspense fallback — that slot is opaque in
  // the App Router and hydrating it twice freezes SSR chrome.
  return <Web3ScopeProviderInner>{children}</Web3ScopeProviderInner>
}
