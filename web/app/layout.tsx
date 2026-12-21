import React, { Suspense } from 'react'
import type { Metadata, Viewport } from 'next'
import Script from 'next/script'
import InstanceThemeStyle from '@/components/common/whitelabel/InstanceThemeStyle.server'
import '@/styles/globals.css'
import { SIDEBAR_ASIDE_DEFAULT, SIDEBAR_ASIDE_MAX, SIDEBAR_COOKIE_NAME } from '@/lib/sidebar-pref'
import localFont from 'next/font/local'
import {
  AppClientShell,
  AppShellStaticFallback,
} from '@/components/providers/app-client-shell'
import {
  getPublicInstanceConfig,
  getSiteBaseUrl,
  getSystemConfigSnapshot,
} from '@/lib/ring-config-core'
import { auth } from '@/auth'
import type { PublicInstanceConfig } from '@/components/common/whitelabel/instance-config-client'
import {
  DEFAULT_LOCALE,
  getClientLocaleConfig,
  LEGACY_BROWSER_GATE,
  SUPPORTED_LOCALES,
  type Locale,
} from '@/lib/locale-config'
import { INSTALL_PROMPT_BOOT_SCRIPT } from '@/lib/browser/install-prompt'

// --- Pre-computed client config strings (inlined into beforeInteractive scripts) ---
const CLIENT_LOCALE_CONFIG = getClientLocaleConfig()
const CLIENT_LOCALE_CONFIG_JSON = JSON.stringify(CLIENT_LOCALE_CONFIG)
const LEGACY_BROWSER_GATE_JSON = JSON.stringify(LEGACY_BROWSER_GATE)
const SUPPORTED_LOCALE_PATTERN = SUPPORTED_LOCALES.join('|')
/** Load the first-party shim only when a required API is missing. Modern engines fetch 0 bytes. */
const LEGACY_POLYFILL_LOADER = `(function(){try{var need=typeof Object.hasOwn!=="function"||typeof Array.prototype.at!=="function"||typeof String.prototype.at!=="function"||typeof String.prototype.replaceAll!=="function"||(typeof Promise!=="undefined"&&typeof Promise.allSettled!=="function");if(!need)return;if(document.readyState==="loading"){document.write('<script src="/scripts/legacy-polyfills.js"><\\/script>');return;}var s=document.createElement("script");s.src="/scripts/legacy-polyfills.js";s.async=false;document.head.appendChild(s);}catch(e){}})();`

// --- Fonts ---
// Inter 4.0, Latin subset, vendored in public/fonts/inter-latin (same glyph range
// next/font/google served with subsets: ['latin']). Vendored so the build never
// fetches Google Fonts: Turbopack intermittently failed with
// "Can't resolve @vercel/turbopack-next/internal/font/google/font" in CI.
// Regenerate: pyftsubset public/fonts/Inter-<Weight>.woff2 with the Latin unicode range.
const inter = localFont({
  src: [
    { path: '../public/fonts/inter-latin/Inter-Regular.woff2', weight: '400', style: 'normal' },
    { path: '../public/fonts/inter-latin/Inter-Medium.woff2', weight: '500', style: 'normal' },
    { path: '../public/fonts/inter-latin/Inter-SemiBold.woff2', weight: '600', style: 'normal' },
    { path: '../public/fonts/inter-latin/Inter-Bold.woff2', weight: '700', style: 'normal' },
  ],
  display: 'swap',
  variable: '--font-inter',
  // Keep 400/500/600/700 for UI, but do not preload all four on first paint.
  preload: false,
})

// --- Metadata ---
export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrlSafe()),
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
  },
  icons: {
    apple: '/apple-touch-icon.png',
  },
  other: {
    'format-detection': 'telephone=no, date=no, address=no, email=no',
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
}

// Safe URL construction for metadataBase — falls back to localhost in dev
function getSiteUrlSafe(): string {
  try {
    return getSiteBaseUrl() || 'http://localhost:3000'
  } catch {
    return 'http://localhost:3000'
  }
}

// --- Inline scripts (run before hydration, no React warning) ---

/**
 * Injects the locale config as a global so client code can read it without
 * a network round-trip. Using next/script with strategy="beforeInteractive"
 * ensures it runs before any hydration — no React 19 "script tag" warning.
 */
const LOCALE_CONFIG_SCRIPT = `window.__RING_LOCALE_CONFIG__=${CLIENT_LOCALE_CONFIG_JSON};`

/**
 * Reads the sidebar cookie (set by sidebar-rail.tsx) and sets the
 * `--sidebar-aside-w` CSS custom property before first paint — prevents
 * layout flash for users with a collapsed/wide sidebar.
 */
const SIDEBAR_COOKIE_SCRIPT = `(function(){try{var m=document.cookie.match(/${SIDEBAR_COOKIE_NAME}=([^;]+)/);if(!m)return;var s=JSON.parse(decodeURIComponent(m[1]));var w=s.collapsed?0:(typeof s.asideW==='number'?Math.min(${SIDEBAR_ASIDE_MAX},Math.max(0,s.asideW)):${SIDEBAR_ASIDE_DEFAULT});document.documentElement.style.setProperty('--sidebar-aside-w',w+'px');}catch(e){}})();`

/**
 * Path locale → <html lang> without awaiting headers() in RootLayout
 * (Next.js 16 cacheComponents blocking-route). Default lang is clone defaultLocale.
 */
const HTML_LANG_FROM_PATH_SCRIPT = `(function(){try{var m=location.pathname.match(/^\\/(${SUPPORTED_LOCALE_PATTERN})(\\/|$)/);if(m)document.documentElement.lang=m[1];}catch(e){}})();`

/**
 * Soft compat banner. Never replaces document.body. Official interactive floor
 * matches Next.js 16: Chrome/Edge 111+, Safari 16.4+, Firefox 111+.
 */
const LEGACY_BROWSER_SCRIPT = `
(function() {
  var DISMISS_KEY = 'ring-upgrade-banner';
  function readMajor(ua, re) {
    var m = ua.match(re);
    return m ? parseInt(m[1], 10) : 0;
  }
  function belowBaseline() {
    var ua = navigator.userAgent || '';
    var edge = readMajor(ua, /Edg\\/(\\d+)/);
    if (edge) return edge < 111;
    var firefox = readMajor(ua, /Firefox\\/(\\d+)/);
    if (firefox) return firefox < 111;
    var chrome = readMajor(ua, /Chrome\\/(\\d+)/);
    if (chrome && ua.indexOf('Edg/') === -1) return chrome < 111;
    var safari = ua.match(/Version\\/(\\d+)\\.(\\d+)/);
    if (safari && ua.indexOf('Safari') !== -1 && ua.indexOf('Chrome') === -1) {
      var major = parseInt(safari[1], 10);
      var minor = parseInt(safari[2], 10);
      return major < 16 || (major === 16 && minor < 4);
    }
    var ios = ua.match(/OS (\\d+)[._](\\d+)/);
    if (ios && (ua.indexOf('iPhone') !== -1 || ua.indexOf('iPad') !== -1)) {
      var iosMajor = parseInt(ios[1], 10);
      var iosMinor = parseInt(ios[2], 10);
      return iosMajor < 16 || (iosMajor === 16 && iosMinor < 4);
    }
    return !(typeof Promise !== 'undefined' && Promise.allSettled && typeof Symbol !== 'undefined');
  }
  try {
    if (window.localStorage && localStorage.getItem(DISMISS_KEY) === '1') return;
  } catch (e) {}
  if (!belowBaseline()) return;
  var cfg = window.__RING_LOCALE_CONFIG__ || { defaultLocale: '${DEFAULT_LOCALE}', supportedLocales: [] };
  var translations = ${LEGACY_BROWSER_GATE_JSON};
  var detectLocale = function() {
    var path = window.location.pathname;
    var match = path.match(new RegExp('^/(${SUPPORTED_LOCALE_PATTERN})(/|$)'));
    if (match && translations[match[1]]) return match[1];
    try {
      var stored = localStorage.getItem('ring-locale');
      if (stored && cfg.supportedLocales.indexOf(stored) >= 0) return stored;
    } catch (e) {}
    var browserLang = (navigator.language || cfg.defaultLocale).toLowerCase();
    for (var i = 0; i < cfg.supportedLocales.length; i++) {
      var code = cfg.supportedLocales[i];
      if (browserLang.indexOf(code) === 0) return code;
    }
    return cfg.defaultLocale;
  };
  var locale = detectLocale();
  var t = translations[locale] || translations[cfg.defaultLocale] || translations.en;
  function mountBanner() {
    if (!document.body || document.getElementById('ring-upgrade-banner')) return;
    var bar = document.createElement('div');
    bar.id = 'ring-upgrade-banner';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', t.title);
    bar.style.cssText = 'position:sticky;top:0;z-index:9999;padding:12px 16px;background:#1f2937;color:#f9fafb;font:14px/1.4 sans-serif;';
    var title = document.createElement('strong');
    title.appendChild(document.createTextNode(t.title));
    var desc = document.createElement('div');
    desc.appendChild(document.createTextNode(t.description + ' ' + t.chrome + '; ' + t.safari + '; ' + t.firefox));
    var actions = document.createElement('div');
    actions.style.marginTop = '8px';
    var chrome = document.createElement('a');
    chrome.href = 'https://www.google.com/chrome/';
    chrome.appendChild(document.createTextNode(t.downloadChrome));
    chrome.style.cssText = 'color:#93c5fd;margin-right:12px;';
    var firefox = document.createElement('a');
    firefox.href = 'https://www.mozilla.org/firefox/';
    firefox.appendChild(document.createTextNode(t.downloadFirefox));
    firefox.style.cssText = 'color:#93c5fd;margin-right:12px;';
    var dismiss = document.createElement('button');
    dismiss.type = 'button';
    dismiss.appendChild(document.createTextNode(t.dismiss || 'Dismiss'));
    dismiss.style.cssText = 'background:transparent;color:#f9fafb;border:1px solid #9ca3af;padding:4px 8px;cursor:pointer;';
    dismiss.onclick = function() {
      try { localStorage.setItem(DISMISS_KEY, '1'); } catch (e) {}
      if (bar.parentNode) bar.parentNode.removeChild(bar);
    };
    actions.appendChild(chrome);
    actions.appendChild(firefox);
    actions.appendChild(dismiss);
    bar.appendChild(title);
    bar.appendChild(desc);
    bar.appendChild(actions);
    document.body.insertBefore(bar, document.body.firstChild);
  }
  if (document.body) mountBanner();
  else document.addEventListener('DOMContentLoaded', mountBanner);
})();
`

/**
 * Session hydrate must live *inside* `<Suspense>` — `auth()` calls
 * `connection()` (uncached). Awaiting it in RootLayout outside Suspense
 * triggers Next.js 16 Blocking Route on every page.
 */
async function AuthenticatedAppShell({
  instanceConfig,
  children,
}: {
  instanceConfig: PublicInstanceConfig
  children: React.ReactNode
}) {
  const session = await auth()
  let initialExchangeRates: Record<string, number> | null = null
  try {
    const { ensureFxFeedFresh, getExchangeRates } = await import('@/lib/ring-oracle')
    await ensureFxFeedFresh()
    initialExchangeRates = getExchangeRates()
  } catch {
    /* static ring-config rates still apply on client */
  }
  return (
    <AppClientShell
      instanceConfig={instanceConfig}
      session={session}
      initialExchangeRates={initialExchangeRates}
    >
      {children}
    </AppClientShell>
  )
}

function htmlLangFromRequest(pathname: string): string {
  const pathLocale = pathname.split('/').filter(Boolean)[0]
  if (pathLocale && SUPPORTED_LOCALES.includes(pathLocale as Locale)) {
    return pathLocale
  }
  const configured = getSystemConfigSnapshot().localization?.defaultLocale
  if (typeof configured === 'string' && SUPPORTED_LOCALES.includes(configured as Locale)) {
    return configured
  }
  return DEFAULT_LOCALE
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const instanceConfig = getPublicInstanceConfig()
  const htmlLang = htmlLangFromRequest('/')

  return (
    <html lang={htmlLang} className={inter.variable} suppressHydrationWarning>
      <head>
        {/* SSR theme injection — prevents FOUC for dark/system theme */}
        <InstanceThemeStyle />

        <meta name="theme-color" content="#000000" />
        <meta name="color-scheme" content="light dark" />

        {/* Performance hints */}
        <meta httpEquiv="x-dns-prefetch-control" content="on" />

        {/* Favicon */}
        <link rel="icon" href="/favicon.ico" />

        {/*
         * Before-interactive scripts — run before React hydration.
         * Using next/script (<Script>) rather than raw <script> because
         * React 19 / Next.js 16 warns that raw <script> tags in RSC are
         * never executed on the client. Each <Script> needs a unique id.
         */}
        <Script
          id="ring-html-lang-from-path"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{ __html: HTML_LANG_FROM_PATH_SCRIPT }}
        />
        <Script
          id="ring-locale-config"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{ __html: LOCALE_CONFIG_SCRIPT }}
        />
        <Script
          id="ring-install-prompt"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{ __html: INSTALL_PROMPT_BOOT_SCRIPT }}
        />
        <Script
          id="ring-sidebar-cookie"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{ __html: SIDEBAR_COOKIE_SCRIPT }}
        />
        <Script
          id="ring-legacy-browser-gate"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{ __html: LEGACY_BROWSER_SCRIPT }}
        />
        <Script
          id="ring-legacy-polyfills"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{ __html: LEGACY_POLYFILL_LOADER }}
        />
      </head>
      <body className="font-inter antialiased">
        <Suspense fallback={<AppShellStaticFallback />}>
          <AuthenticatedAppShell instanceConfig={instanceConfig}>
            {children}
          </AuthenticatedAppShell>
        </Suspense>
      </body>
    </html>
  )
}