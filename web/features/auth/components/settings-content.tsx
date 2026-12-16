'use client'

import React, { useState, useEffect } from 'react'
import { useRouter } from '@/i18n/routing'
import { useTranslations, useLocale } from 'next-intl'
import { useTheme } from 'next-themes'
import { setThemeWithTransition } from '@/lib/theme/ring-theme-transition'
import { UserSettings } from '@/features/auth/types'
import { useSession } from 'next-auth/react'
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Separator } from '@/components/ui/separator'
import { cn } from '@/lib/utils'
import { davinciGlassSurface } from '@/lib/ui/davinci'
import { useEnabledLocales } from '@/components/providers/enabled-locales-provider'
import { SelectorToggle } from '@/components/ring-widgets/selector-toggle'
import { useActionState } from 'react'
import {
  Brain,
  Settings,
  Monitor,
  Sun,
  Moon,
  Languages,
  Lock,
  Bell,
  AlertCircle,
  X,
  Banknote,
} from 'lucide-react'
import type { Locale } from '@/i18n/shared'
import {
  MAIN_CURRENCY,
  useOptionalStorePaymentMethods,
} from '@/features/store/currency-context'
import { getSupportedCurrencies } from '@/lib/ring-config-core'
import type { SupportedCurrencies } from '@/lib/ring-config-types'
import { updateDisplayCurrencyPreference } from '@/app/_actions/store-preferences-actions'
import { saveAiMatching, savePrivacyConsent } from '@/app/_actions/settings'
import Link from 'next/link'
import { ROUTES } from '@/constants/routes'

const FIAT_DISPLAY_OPTIONS: SupportedCurrencies[] = getSupportedCurrencies()

const LOCALE_LABELS: Record<string, string> = {
  en: 'English',
  uk: 'Українська',
  ru: 'Русский',
  de: 'Deutsch',
  es: 'Español',
}

/**
 * Response type for the updateSettings function
 */
type UpdateSettingsResponse = {
  success: boolean;
  message: string;
  settings?: UserSettings;
}

/**
 * SettingsContentProps interface
 */
interface SettingsContentProps {
  initialSettings: UserSettings | null
  initialError: string | null
  searchParams?: { [key: string]: string | string[] | undefined }
  updateSettingsAction: (prevState: UpdateSettingsResponse | null, formData: FormData) => Promise<UpdateSettingsResponse>
  locale: Locale
}

/**
 * Settings Content Component
 * 
 * Contains all user settings - absorbed from both old settings-content
 * and the settings-related tabs from profile-content.
 * 
 * One page: appearance, privacy & consent, notifications & AI.
 * Theme (and a short display-currency list) use SelectorToggle.
 */
const SettingsContent: React.FC<SettingsContentProps> = ({ 
  initialSettings, 
  initialError, 
  updateSettingsAction, 
  locale,
}) => {
  const t = useTranslations('modules.settings')
  const tp = useTranslations('modules.profile')
  const localeHook = useLocale() as Locale
  const enabledLocales = useEnabledLocales()
  const { theme, setTheme } = useTheme()
  const { data: session, status } = useSession()
  const router = useRouter()
  const storeCurrency = useOptionalStorePaymentMethods()
  const [displayCurrency, setDisplayCurrency] = useState<SupportedCurrencies>(
    () => {
      const current = storeCurrency?.currency
      if (current && FIAT_DISPLAY_OPTIONS.includes(current as SupportedCurrencies)) {
        return current as SupportedCurrencies
      }
      return (MAIN_CURRENCY as SupportedCurrencies) || FIAT_DISPLAY_OPTIONS[0]
    },
  )

  const handleDisplayCurrencyChange = (code: SupportedCurrencies) => {
    setDisplayCurrency(code)
    storeCurrency?.setCurrency(code)
    if (status === 'authenticated') {
      updateDisplayCurrencyPreference(code).catch(() => {
        /* cookie/localStorage already updated via setCurrency */
      })
    }
  }

  const [settings, setSettings] = useState<UserSettings | null>(initialSettings)
  const [error, setError] = useState<string | null>(initialError)
  const [saveMessage, setSaveMessage] = useState<{ type: 'success' | 'error'; message: string } | null>(null)
  
  // Use React 19 useActionState hook for form submission
  const [state, formAction, isPending] = useActionState<UpdateSettingsResponse | null, FormData>(
    updateSettingsAction, 
    null
  )

  const [privacyForm, setPrivacyForm] = useState({
    analyticsConsent: (session?.user as any)?.privacy?.dataSharingConsent?.analytics || false,
    personalizationConsent: (session?.user as any)?.privacy?.dataSharingConsent?.personalization || false,
    anonymizedResearchConsent: (session?.user as any)?.privacy?.anonymizedResearchConsent || false,
    marketingCommunications: (session?.user as any)?.privacy?.contactPreferences?.marketing || false,
    opportunitiesNotifications: (session?.user as any)?.privacy?.contactPreferences?.opportunities || false
  })

  const [preferencesForm, setPreferencesForm] = useState({
    aiMatchingEnabled: settings?.aiMatching?.enabled ?? true,
    minMatchScore: String(settings?.aiMatching?.minMatchScore ?? 70),
    maxMatchesPerDay: String(settings?.aiMatching?.maxMatchesPerDay ?? 5),
    autoFillSuggestions: settings?.aiMatching?.autoFillSuggestions ?? true,
  })

  const reportSave = (ok: boolean, message: string) => {
    setSaveMessage(ok ? { type: 'success', message: t('saved') } : { type: 'error', message })
  }

  const persistPrivacy = async (next: typeof privacyForm) => {
    const previous = privacyForm
    setPrivacyForm(next)
    const result = await savePrivacyConsent({
      analytics: next.analyticsConsent,
      personalization: next.personalizationConsent,
      anonymizedResearch: next.anonymizedResearchConsent,
      marketing: next.marketingCommunications,
      opportunities: next.opportunitiesNotifications,
    })
    if (!result.success) {
      setPrivacyForm(previous)
      reportSave(false, result.message)
    }
  }

  const persistAiMatching = async (next: typeof preferencesForm) => {
    const previous = preferencesForm
    setPreferencesForm(next)
    const result = await saveAiMatching({
      enabled: next.aiMatchingEnabled,
      minMatchScore: Number(next.minMatchScore),
      maxMatchesPerDay: Number(next.maxMatchesPerDay),
      autoFillSuggestions: next.autoFillSuggestions,
    })
    if (!result.success) {
      setPreferencesForm(previous)
      reportSave(false, result.message)
    }
  }

  // Clear save message after 3 seconds
  useEffect(() => {
    if (saveMessage) {
      const timer = setTimeout(() => setSaveMessage(null), 3000)
      return () => clearTimeout(timer)
    }
  }, [saveMessage])

  // Fetch user settings
  useEffect(() => {
    const fetchSettings = async () => {
      if (!session?.user?.id) return
      setError(null)
      try {
        const response = await fetch('/api/settings')
        if (!response.ok) throw new Error('Failed to fetch settings')
        const fetchedSettings = await response.json()
        setSettings(fetchedSettings)
      } catch (error) {
        console.error('Error fetching settings:', error)
        setError(t('errorFetchingSettings'))
      }
    }
    if (session) fetchSettings()
  }, [session, t])

  // Update local settings when action state changes
  useEffect(() => {
    if (state?.success && state.settings) {
      setSettings(state.settings)
      setError(null)
      setSaveMessage({ type: 'success', message: t('saved') })
    } else if (state && !state.success) {
      setError(state.message)
      setSaveMessage({ type: 'error', message: state.message })
    }
  }, [state, t])

  // Language switching
  const switchLocale = (newLocale: string) => {
    localStorage.setItem('ring-locale', newLocale)
    document.cookie = `ring-locale=${newLocale}; path=/; max-age=${60 * 60 * 24 * 365}; SameSite=Lax`
    router.push('/settings' as any, { locale: newLocale as any, scroll: false })
  }

  // Loading state — wait through Auth.js hydrate (SSR session should make this brief)
  if (status === 'loading' || isPending) {
    return (
      <div className="flex justify-center items-center min-h-[60vh]">
        <div className="animate-pulse text-xl">{t('loadingMessage')}</div>
      </div>
    )
  }

  // Soft unauthenticated UI only — never auto-push LOGIN (Phase F).
  // TODO: Switch to useProtectedSession() once settings is always under (protected).
  if (status === 'unauthenticated') {
    return (
      <div className="flex justify-center items-center min-h-[60vh]">
        <p className="text-xl text-destructive">{t('notAuthenticated')}</p>
      </div>
    )
  }

  // Error state
  if (error && !settings) {
    return (
      <div className="flex justify-center items-center min-h-[60vh]">
        <Alert variant="destructive" className="max-w-md">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Error</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      </div>
    )
  }

  const renderProfileSettings = () => (
    <section className={cn(davinciGlassSurface, 'space-y-4 p-4')}>
      <div>
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Settings className="h-5 w-5" />
          {t('userSettings')}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{t('userSettingsDescription')}</p>
      </div>
        <div className="space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <Monitor className="h-4 w-4" />
              <span className="text-sm">{tp('theme')}</span>
            </div>
            <SelectorToggle
              size="sm"
              ariaLabel={tp('theme')}
              value={theme === 'light' || theme === 'dark' || theme === 'system' ? theme : 'system'}
              onValueChange={(next) => setThemeWithTransition(setTheme, next)}
              options={[
                { value: 'light', label: tp('light'), icon: Sun },
                { value: 'dark', label: tp('dark'), icon: Moon },
                { value: 'system', label: tp('system'), icon: Monitor },
              ]}
            />
          </div>

          {enabledLocales.length > 1 ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <Languages className="h-4 w-4" />
              <span className="text-sm">{tp('language')}</span>
            </div>
            {enabledLocales.length <= 3 ? (
              <SelectorToggle
                size="sm"
                ariaLabel={tp('language')}
                value={localeHook}
                onValueChange={(next) => switchLocale(next)}
                options={enabledLocales.map((code) => ({
                  value: code,
                  label: LOCALE_LABELS[code] ?? code,
                }))}
              />
            ) : (
              <Select value={localeHook} onValueChange={(value) => switchLocale(value)}>
                <SelectTrigger className="w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {enabledLocales.map((code) => (
                    <SelectItem key={code} value={code}>
                      {LOCALE_LABELS[code] ?? code}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
          ) : null}

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <Banknote className="h-4 w-4" />
              <span className="text-sm">{tp('displayCurrency')}</span>
            </div>
            {FIAT_DISPLAY_OPTIONS.length >= 2 && FIAT_DISPLAY_OPTIONS.length <= 4 ? (
              <SelectorToggle
                size="sm"
                ariaLabel={tp('displayCurrency')}
                value={displayCurrency}
                onValueChange={(next) => handleDisplayCurrencyChange(next)}
                options={FIAT_DISPLAY_OPTIONS.map((code) => ({ value: code, label: code }))}
              />
            ) : (
              <Select
                value={displayCurrency}
                onValueChange={(v) => handleDisplayCurrencyChange(v as SupportedCurrencies)}
              >
                <SelectTrigger className="w-32">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FIAT_DISPLAY_OPTIONS.map((code) => (
                    <SelectItem key={code} value={code}>
                      {code}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
        </div>
    </section>
  )

  const renderPrivacy = () => (
    <section className={cn(davinciGlassSurface, 'space-y-6 p-4')}>
      <div>
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Lock className="h-5 w-5" />
          {tp('privacy')}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{tp('privacyDescription')}</p>
      </div>
        <div className="space-y-4">
          <h3 className="text-lg font-semibold">{tp('dataSharingConsent')}</h3>
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label>{tp('analyticsAndPerformance')}</Label>
              <p className="text-sm text-muted-foreground">{tp('helpImproveRingPlatform')}</p>
            </div>
            <Switch
              checked={privacyForm.analyticsConsent}
              onCheckedChange={(checked) => {
                void persistPrivacy({ ...privacyForm, analyticsConsent: checked })
              }}
            />
          </div>
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label>{tp('personalization')}</Label>
              <p className="text-sm text-muted-foreground">{tp('personalizedContentAndRecommendations')}</p>
            </div>
            <Switch
              checked={privacyForm.personalizationConsent}
              onCheckedChange={(checked) => {
                void persistPrivacy({ ...privacyForm, personalizationConsent: checked })
              }}
            />
          </div>
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label>{tp('anonymizedResearch')}</Label>
              <p className="text-sm text-muted-foreground">{tp('helpImproveAIFeatures')}</p>
            </div>
            <Switch
              checked={privacyForm.anonymizedResearchConsent}
              onCheckedChange={(checked) => {
                void persistPrivacy({ ...privacyForm, anonymizedResearchConsent: checked })
              }}
            />
          </div>
        </div>

        <Separator />

        <div className="space-y-4">
          <h3 className="text-lg font-semibold">{tp('contactPreferences')}</h3>
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label>{tp('marketingCommunications')}</Label>
              <p className="text-sm text-muted-foreground">{tp('updatesAboutNewFeaturesAndOffers')}</p>
            </div>
            <Switch
              checked={privacyForm.marketingCommunications}
              onCheckedChange={(checked) => {
                void persistPrivacy({ ...privacyForm, marketingCommunications: checked })
              }}
            />
          </div>
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label>{tp('opportunities')}</Label>
              <p className="text-sm text-muted-foreground">{tp('jobAndCollaborationOpportunities')}</p>
            </div>
            <Switch
              checked={privacyForm.opportunitiesNotifications}
              onCheckedChange={(checked) => {
                void persistPrivacy({ ...privacyForm, opportunitiesNotifications: checked })
              }}
            />
          </div>
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label>{tp('systemNotifications')}</Label>
              <p className="text-sm text-muted-foreground">{tp('securityAndAccountUpdatesRequired')}</p>
            </div>
            <Switch defaultChecked disabled />
          </div>
        </div>
    </section>
  )

  const renderPreferences = () => (
    <div className="space-y-6">
      <section className={cn(davinciGlassSurface, 'space-y-6 p-4')}>
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Bell className="h-5 w-5" />
          {tp('preferences')}
        </h2>
          <div className="space-y-2">
            <h3 className="text-lg font-semibold">{t('notificationPreferencesTitle')}</h3>
            <p className="text-sm text-muted-foreground">{t('notificationPreferencesDescription')}</p>
            <Button variant="outline" asChild>
              <Link href={ROUTES.NOTIFICATIONS_SETTINGS(locale)}>
                {t('notificationPreferencesTitle')}
              </Link>
            </Button>
          </div>

          <Separator />

          {/* AI Matching */}
          <div className="space-y-4">
            <h3 className="text-lg font-semibold flex items-center gap-2">
              <Brain className="h-5 w-5" />
              {t('aiMatching.title')}
            </h3>
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label>{tp('getAIPoweredOpportunityRecommendations')}</Label>
              </div>
              <Switch
                checked={preferencesForm.aiMatchingEnabled}
                onCheckedChange={(checked) => {
                  void persistAiMatching({ ...preferencesForm, aiMatchingEnabled: checked })
                }}
              />
            </div>
            <div className="space-y-2">
              <Label>{t('aiMatching.minMatchScore')}</Label>
              <Select 
                value={preferencesForm.minMatchScore} 
                onValueChange={(value) => {
                  void persistAiMatching({ ...preferencesForm, minMatchScore: value })
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="50">{tp('showAllRelevant')}</SelectItem>
                  <SelectItem value="70">{tp('goodMatches')}</SelectItem>
                  <SelectItem value="85">{tp('greatMatchesOnly')}</SelectItem>
                  <SelectItem value="95">{tp('perfectMatches')}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>{t('aiMatching.maxMatchesPerDay')}</Label>
              <Select 
                value={preferencesForm.maxMatchesPerDay} 
                onValueChange={(value) => {
                  void persistAiMatching({ ...preferencesForm, maxMatchesPerDay: value })
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="3">3 - {t('aiMatching.limitLabels.conservative')}</SelectItem>
                  <SelectItem value="5">5 - {t('aiMatching.limitLabels.moderate')}</SelectItem>
                  <SelectItem value="10">10 - {t('aiMatching.limitLabels.aggressive')}</SelectItem>
                  <SelectItem value="0">{t('aiMatching.limitLabels.unlimited')}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center justify-between">
              <Label>{tp('autoFillSuggestions')}</Label>
              <Switch
                checked={preferencesForm.autoFillSuggestions}
                onCheckedChange={(checked) => {
                  void persistAiMatching({ ...preferencesForm, autoFillSuggestions: checked })
                }}
              />
            </div>
          </div>
      </section>
    </div>
  )

  // Render the settings form
  return (
    <div className="min-h-full">
      {/* Success/Error Message */}
      {saveMessage && (
        <div className="mb-4">
          <Alert variant={saveMessage.type === 'success' ? 'default' : 'destructive'}>
            <div className="flex items-center justify-between">
              <span>{saveMessage.message}</span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSaveMessage(null)}
                className="ml-2 h-6 w-6 p-0"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </Alert>
        </div>
      )}

      <div className="space-y-6">
        {renderProfileSettings()}
        {renderPrivacy()}
        {renderPreferences()}
      </div>
    </div>
  )
}

export default SettingsContent
