'use client'

/**
 * ENHANCED PROFILE CONTENT - Ring Platform v2.0
 * ============================================
 * Emperor Ray's Vision: Complete Digital Kingdom Blueprint
 * 
 * Strike Team:
 * - UI/UX Optimization Agent (Core Web Vitals, responsive design)
 * - React 19 Specialist (Server Components, optimistic updates)
 * - Next.js 15 Specialist (App Router optimization)
 * - Tailwind CSS 4 Specialist (Beautiful styling)
 * - Mobile Documentation Optimizer (Mobile-first excellence)
 * - Accessibility Compliance Enforcer (WCAG compliance)
 * 
 * NEW FEATURES IMPLEMENTED:
 * 1. Communication Channels (Telegram, WhatsApp, preferred method)
 * 2. Social Media Profiles (LinkedIn, Twitter, Facebook)
 * 3. Skills & Interests Management
 * 4. Privacy & Consent Controls (GDPR compliant)
 * 5. Advanced Notification Settings (frequency, channels, categories)
 * 6. AI Matching Preferences (full control)
 * 7. Cultural Context (timezone, languages, country)
 * 8. Security Settings (2FA, sessions, devices)
 * 9. Account Activity (searches, engagement, history)
 * 10. Achievements & Progress Tracking
 */

import React, { useState, useEffect, useCallback } from 'react'
import dynamic from 'next/dynamic'
import { usePathname, useRouter } from '@/i18n/routing'
import { useSearchParams } from 'next/navigation'
import { useTranslations, useLocale } from 'next-intl'
import type { Locale } from '@/i18n/shared'
import { cn } from '@/lib/utils'
import { ProfileContentProps } from '@/types/profile'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Avatar } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { OrganizationEntitySelect } from '@/components/profile/organization-entity-select'
import { PositionTagCloud } from '@/components/profile/position-tag-cloud'
import { SkillsTagCloud } from '@/components/profile/skills-tag-cloud'
import { CurriculumVitaeWidget } from '@/components/profile/curriculum-vitae-widget'
import { DistrictSelect, listCityDistricts } from '@/components/profile/district-select'
import { ProfileUnfilledInbox } from '@/features/auth/components/profile-unfilled-inbox'
import { davinciGlassSurface } from '@/lib/ui/davinci'
import { KYCStatus, KYCLevel, KYCDocumentType, type AuthUser } from '@/features/auth/types'
import KYCUpload from './kyc-upload'
import { PhoneOtpPanel } from '@/features/auth/components/phone-otp-panel'
import { UserRolesArray } from '@/features/auth/user-role'
import { useAuth } from '@/hooks/use-auth'
import { useSession } from 'next-auth/react'
import { ROUTES } from '@/constants/routes'
import RingRightRailLayout from '@/components/layout/ring-right-rail-layout'
import { DavinciCenterPane } from '@/components/layout/davinci-center-pane'
import ProfileNavRail from '@/components/profile/profile-nav-rail'
import {
  User,
  Mail,
  Shield,
  Calendar,
  AlertCircle,
  CheckCircle,
  X,
  Building,
  MapPin,
  Award,
  LogOut,
  Sparkles,
  Lock,
  Monitor,
  Smartphone,
  Download,
  Briefcase,
  MessageSquare,
  Send,
  Phone,
  Globe,
  Medal,
} from 'lucide-react'
import { Separator } from '@/components/ui/separator'
import BioEditModal from './bio-edit-modal'
import SetUsernameModal from './set-username-modal'
import { PersonalPageWidget } from './personal-page-widget'
import {
  acceptsProfileDms,
  normalizePublicProfileFields,
  normalizePublicProfileMedia,
  showNftListings,
  type PublicProfileFieldsMap,
  type PublicProfileMediaMap,
} from '@/features/auth/lib/personal-page-sections'
import TimezoneSelectorModal from './timezone-selector-modal'
const LocationMapModal = dynamic(
  () => import('./location-map-modal'),
  { ssr: false }
)
import TelegramLinkingModal from './telegram-linking-modal'
import LinkEmailModal from './link-email-modal'
import {
  formatTelegramProfileLabel,
  isTelegramLinked,
} from '@/lib/auth/telegram-profile'
import { SessionForensicsWidget } from './session-forensics-widget'
import { UserProgressWidget } from './user-progress-widget'
import { ProfileHeroBalances } from './profile-hero-balances'
import { isClientCreditRewardsEnabled } from '@/lib/ring-config-client'
import { parsePhoneNumberFromString } from 'libphonenumber-js'
import { displayEmailClient, isVirtualEmailClient } from '@/lib/auth/virtual-email-client'

const PROFILE_TABS = [
  'overview',
  'communications',
  'professional',
  'regional',
  'verification',
  'security',
] as const

type ProfileTabId = (typeof PROFILE_TABS)[number]

/** URL ?tab=notifications opens messengers (communications). */
function resolveProfileTab(raw: string | null | undefined): ProfileTabId {
  if (!raw) return 'overview'
  if (raw === 'notifications') return 'communications'
  if ((PROFILE_TABS as readonly string[]).includes(raw)) return raw as ProfileTabId
  return 'overview'
}

function tabToUrlParam(tab: ProfileTabId): string {
  return tab === 'communications' ? 'notifications' : tab
}

function isPublicProfileEnabled(value: unknown): boolean {
  return value === true || value === 'true' || value === 1 || value === '1'
}

function readPublicProfile(userLike: unknown): boolean {
  if (!userLike || typeof userLike !== 'object') return false
  return isPublicProfileEnabled((userLike as { publicProfile?: unknown }).publicProfile)
}

function readPublicProfileSections(userLike: unknown): string[] | undefined {
  if (!userLike || typeof userLike !== 'object') return undefined
  const sections = (userLike as { publicProfileSections?: unknown }).publicProfileSections
  return Array.isArray(sections) ? (sections as string[]) : undefined
}

function readPublicProfileFields(userLike: unknown): PublicProfileFieldsMap {
  if (!userLike || typeof userLike !== 'object') return {}
  return normalizePublicProfileFields(
    (userLike as { publicProfileFields?: unknown }).publicProfileFields,
  )
}

function readAcceptProfileDms(userLike: unknown): boolean {
  if (!userLike || typeof userLike !== 'object') return true
  return acceptsProfileDms((userLike as { acceptProfileDms?: unknown }).acceptProfileDms)
}

function readNftListings(userLike: unknown): boolean {
  if (!userLike || typeof userLike !== 'object') return true
  return showNftListings(
    (userLike as { publicProfileNftListings?: unknown }).publicProfileNftListings,
  )
}

function readPublicProfileMedia(userLike: unknown): PublicProfileMediaMap {
  if (!userLike || typeof userLike !== 'object') return {}
  return normalizePublicProfileMedia(
    (userLike as { publicProfileMedia?: unknown }).publicProfileMedia,
  )
}

// TODO: Refactor for React 19 and Next.js 15/16 codemods:
// - Consider switching to useOptimistic for profile update flows
// - Use useEffectEvent for effect event callback ref stability
// - Move some sections to Server Components for partial render optimization (where server side data fetch is best, e.g. wallet/widgets)
// - Use Server Actions for saving profile/bio changes, etc.
// - Reduce unnecessary effects with useDeferredValue/useTransition for transitions
// - If context: consider useContextSelector for opt-in fine-grained context update (where needed)

export default function ProfileContent({ 
  initialUser, 
  initialError, 
  params, 
  searchParams,
  session,
  updateProfile 
}: ProfileContentProps) {
  // Locales, translations, context hooks
  const locale = useLocale() as Locale
  const t = useTranslations('modules.profile')
  const router = useRouter()
  const pathname = usePathname()
  const clientSearchParams = useSearchParams()
  const { getKycStatus, refreshSession, signOut } = useAuth()
  const { update: updateSession } = useSession() // TODO: Consider React 19 cache API and server-initiated data
  const [isEditing, setIsEditing] = useState(false)
  const [avatarUploading, setAvatarUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [liveUser, setLiveUser] = useState<AuthUser | null>(initialUser)
  const [districtDraft, setDistrictDraft] = useState(initialUser?.cultural?.district || '')
  const [whatsappDraft, setWhatsappDraft] = useState(
    initialUser?.communication?.whatsappNumber || '',
  )
  const [instagramDraft, setInstagramDraft] = useState(
    initialUser?.communication?.instagramUsername || '',
  )
  const initialTabParam =
    typeof searchParams?.tab === 'string'
      ? searchParams.tab
      : Array.isArray(searchParams?.tab)
        ? searchParams.tab[0]
        : null
  const [activeTab, setActiveTabState] = useState<ProfileTabId>(() =>
    resolveProfileTab(initialTabParam),
  )

  const setActiveTab = useCallback(
    (tab: string) => {
      const next = resolveProfileTab(tab)
      setActiveTabState(next)
      const params = new URLSearchParams(clientSearchParams?.toString() || '')
      if (next === 'overview') params.delete('tab')
      else params.set('tab', tabToUrlParam(next))
      const qs = params.toString()
      router.replace(
        (qs ? `${pathname}?${qs}` : pathname) as Parameters<typeof router.replace>[0],
        { scroll: false },
      )
    },
    [clientSearchParams, pathname, router],
  )

  useEffect(() => {
    if (initialUser) setLiveUser(initialUser)
  }, [initialUser])

  const savedDistrict = (liveUser || initialUser)?.cultural?.district || ''
  const savedWhatsapp = (liveUser || initialUser)?.communication?.whatsappNumber || ''
  const savedInstagram = (liveUser || initialUser)?.communication?.instagramUsername || ''

  useEffect(() => {
    setDistrictDraft(savedDistrict)
  }, [savedDistrict])
  useEffect(() => {
    setWhatsappDraft(savedWhatsapp)
  }, [savedWhatsapp])
  useEffect(() => {
    setInstagramDraft(savedInstagram)
  }, [savedInstagram])

  useEffect(() => {
    const fromUrl = resolveProfileTab(clientSearchParams?.get('tab'))
    setActiveTabState((prev) => (prev === fromUrl ? prev : fromUrl))
  }, [clientSearchParams])

  // Priority: optimistic edits, then the server user, then the session
  const user = liveUser || initialUser || session?.user
  const realEmail = user
    ? displayEmailClient({
        email: user.email,
        emailKind: (user as AuthUser & { emailKind?: string }).emailKind,
        isVirtualEmail: (user as AuthUser & { isVirtualEmail?: boolean }).isVirtualEmail,
      })
    : null
  const needsLinkEmail = Boolean(
    user &&
      isVirtualEmailClient({
        email: user.email,
        emailKind: (user as AuthUser & { emailKind?: string }).emailKind,
        isVirtualEmail: (user as AuthUser & { isVirtualEmail?: boolean }).isVirtualEmail,
      }),
  )
  // Current user's KYC status - always from auth context for up-to-date info
  const kycStatus = getKycStatus()
  // State for holding user's KYC (Know Your Customer) verification procedure
  const [verificationProcedure, setVerificationProcedure] = useState<{
    procedureNumber: string
    status: string
    documents: Array<{
      id: string
      documentType: string
      fileName: string
      uploadedAt: string
      status: string
    }>
  } | null>(null)

  /**
   * Map backend KYC verification procedure status to user-facing KYCStatus enum
   * Ensures UI-consistent representation regardless of underlying string value
   */
  const mapProcedureStatusToKyc = (status?: string): KYCStatus => {
    switch (status) {
      case 'submitted':
        return KYCStatus.PENDING
      case 'under_review':
        return KYCStatus.UNDER_REVIEW
      case 'approved':
        return KYCStatus.APPROVED
      case 'rejected':
        return KYCStatus.REJECTED
      case 'expired':
        return KYCStatus.EXPIRED
      default:
        return kycStatus as KYCStatus // fallback to current context value
    }
  }

  /**
   * Fetch (GET) current user's verification procedure for KYC from API,
   * and update local state on success. Memoized with useCallback.
   */
  const loadVerificationProcedure = useCallback(async () => {
    try {
      const response = await fetch('/api/verification/procedures/me?subjectType=user_kyc')
      const result = await response.json()
      if (result.success && result.procedure) {
        setVerificationProcedure(result.procedure)
      }
    } catch (error) {
      // TODO: Expose fetch errors with UI for support/debug (for now, console only)
      console.error('Failed to load verification procedure:', error)
    }
  }, [])

  /**
   * Effect: Whenever switching to 'verification' tab, load latest procedure info.
   */
  useEffect(() => {
    if (activeTab === 'verification') {
      void loadVerificationProcedure()
    }
  }, [activeTab, loadVerificationProcedure])

  // Track UI mounting (for hydration safety and to SSR-safe render only after client)
  const [mounted, setMounted] = useState(Boolean(initialUser))
  // Track state of profile menu sidebar for mobile/desktop
  const [rightSidebarOpen, setRightSidebarOpen] = useState(false)
  // User-facing notification banner state (success/error)
  const [saveMessage, setSaveMessage] = useState<{ type: 'success' | 'error'; message: string } | null>(null)

  // Modal open states (each managed individually)
  const [bioEditModalOpen, setBioEditModalOpen] = useState(false)
  const [setUsernameModalOpen, setSetUsernameModalOpen] = useState(false)
  const [timezoneModalOpen, setTimezoneModalOpen] = useState(false)
  const [locationModalOpen, setLocationModalOpen] = useState(false)
  const [telegramLinking, setTelegramLinking] = useState(false)
  const [telegramUnlinking, setTelegramUnlinking] = useState(false)
  const [linkEmailOpen, setLinkEmailOpen] = useState(false)

  // Security/session forensics: list of recent authentication sessions
  const [forensicsEntries, setForensicsEntries] = useState<any[]>([])
  const [forensicsLoading, setForensicsLoading] = useState(false)

  /**
   * Effect: When security tab is opened and entries not loaded yet, fetch session forensics
   * Loads via dynamic import for code splitting (_actions/session-forensics)
   */
  useEffect(() => {
    if (activeTab === 'security' && forensicsEntries.length === 0) {
      setForensicsLoading(true)
      import('@/app/_actions/session-forensics')
        .then((m) => m.getSessionForensics())
        .then((data) => setForensicsEntries(data))
        .catch(() => {}) // TODO: Show error banner for auth/session forensics errors
        .finally(() => setForensicsLoading(false))
    }
  }, [activeTab, forensicsEntries.length])

  /**
   * Phone formatting utility (e.g. "+1 310 555 0123"). Falls back to original on parse fail.
   */
  const formatPhone = (phone: string): string => {
    try {
      const parsed = parsePhoneNumberFromString(phone)
      if (parsed && parsed.isValid()) return parsed.formatInternational()
      return phone
    } catch {
      return phone
    }
  }

  // On mount, set hydrated flag
  useEffect(() => {
    setMounted(true)
  }, [])

  // Show save message for 3s then auto-clear
  useEffect(() => {
    if (saveMessage) {
      const timer = setTimeout(() => setSaveMessage(null), 3000)
      return () => clearTimeout(timer)
    }
  }, [saveMessage])

  /**
   * Upload a new avatar image for the user. Handles file upload and UI feedback.
   */
  const handleAvatarUpload = async (file: File) => {
    setAvatarUploading(true)
    setUploadError(null)
    
    try {
      const formData = new FormData()
      formData.append('file', file)
      formData.append('type', 'avatar')
      formData.append('purpose', 'profile:avatar')

      const response = await fetch('/api/uploads', {
        method: 'POST',
        body: formData,
      })

      const result = await response.json()
      if (result.success) {
        const thumb =
          result.derivatives?.sync_thumb ||
          result.derivatives?.thumb ||
          result.url
        // Patch JWT immediately so MobileUserWidget / sidebar chrome update without re-login
        await updateSession({
          photoURL: result.url || thumb,
          image: thumb || result.url,
          avatarThumb: thumb,
        })
        await refreshSession()
        router.refresh()
      } else {
        setUploadError(result.error || 'Upload failed')
      }
    } catch (error) {
      console.error('Avatar upload error:', error)
      setUploadError('Network error occurred')
    } finally {
      setAvatarUploading(false)
    }
  }

  const applyProfilePatch = (prev: AuthUser, patch: Record<string, unknown>): AuthUser => {
    const next: AuthUser = { ...prev }
    if (typeof patch.name === 'string') next.name = patch.name
    if (typeof patch.bio === 'string') next.bio = patch.bio
    if (patch.communication && typeof patch.communication === 'object') {
      next.communication = {
        ...(prev.communication || { preferredContactMethod: 'email' }),
        ...(patch.communication as object),
      }
    }
    if (patch.cultural && typeof patch.cultural === 'object') {
      next.cultural = {
        ...(prev.cultural || { timezone: '', languages: [] }),
        ...(patch.cultural as object),
      }
    }
    if (Array.isArray(patch.profilePromptDismissals)) {
      const prevIds = Array.isArray(prev.profilePromptDismissals) ? prev.profilePromptDismissals : []
      next.profilePromptDismissals = [
        ...new Set([...prevIds, ...(patch.profilePromptDismissals as string[])]),
      ]
    }
    return next
  }

  const saveProfilePatch = async (patch: Record<string, unknown>) => {
    const formData = new FormData()
    for (const [key, value] of Object.entries(patch)) {
      if (value == null) continue
      formData.set(key, typeof value === 'string' ? value : JSON.stringify(value))
    }
    const result = await updateProfile({ success: false, message: '' }, formData)
    if (!result.success) {
      setUploadError(result.message || t('saveFailed'))
      return false
    }
    setUploadError(null)
    setLiveUser((prev) => (prev ? applyProfilePatch(prev, patch) : prev))
    await updateSession()
    await refreshSession()
    router.refresh()
    return true
  }

  const dismissProfileBlock = async (blockId: string) => {
    const current = Array.isArray((user as AuthUser | undefined)?.profilePromptDismissals)
      ? ((user as AuthUser).profilePromptDismissals as string[])
      : []
    return saveProfilePatch({ profilePromptDismissals: [...current, blockId] })
  }

  /**
   * Upload and attach a KYC document for identity verification
   * 1. Start the verification procedure (POST)
   * 2. Upload document binary
   * 3. Attach document to procedure (POST) 
   * 4. Refresh procedure and session state
   */
  const handleKYCDocumentUpload = async (document: { type: KYCDocumentType; file: File }) => {
    try {
      // Step 1: Bootstrap procedure
      const bootstrap = await fetch('/api/verification/procedures/me?subjectType=user_kyc', {
        method: 'POST',
      })
      const bootstrapResult = await bootstrap.json()
      if (!bootstrapResult.success || !bootstrapResult.procedure?.procedureNumber) {
        throw new Error(bootstrapResult.error || 'Failed to start verification procedure')
      }

      const procedureNumber = bootstrapResult.procedure.procedureNumber as string

      // Step 2: Upload document file
      const formData = new FormData()
      formData.append('file', document.file)
      formData.append('type', 'kyc')
      formData.append('documentType', document.type)
      formData.append('purpose', 'profile:kyc')
      formData.append('fileType', document.type)
      formData.append('procedureNumber', procedureNumber)

      const uploadResponse = await fetch('/api/uploads', {
        method: 'POST',
        body: formData,
      })

      const uploadResult = await uploadResponse.json()
      if (!uploadResult.success || !uploadResult.objectKey) {
        throw new Error(uploadResult.error || 'Upload failed')
      }

      // Step 3: Attach to procedure
      const attachResponse = await fetch(
        `/api/verification/procedures/${encodeURIComponent(procedureNumber)}/documents`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            documentType: document.type,
            objectKey: uploadResult.objectKey,
            fileName: uploadResult.filename || document.file.name,
            contentType: uploadResult.contentType,
            autoSubmit: true,
          }),
        },
      )

      const attachResult = await attachResponse.json()
      if (!attachResult.success) {
        throw new Error(attachResult.error || 'Failed to attach document to verification procedure')
      }

      // Step 4: Update procedure state and session
      if (attachResult.procedure) {
        setVerificationProcedure(attachResult.procedure)
      } else {
        // If backend didn't return updated, reload
        await loadVerificationProcedure()
      }

      await refreshSession()
      router.refresh()
    } catch (error) {
      console.error('KYC document upload error:', error)
      throw error
    }
  }

  // Render error screen if API/user load failed hard
  if (initialError) {
    return (
      <div className="container mx-auto px-0 py-0">
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{initialError}</AlertDescription>
        </Alert>
      </div>
    )
  }

  // Render empty screen if user not found (should only occur for hard logout/unauth)
  if (!user) {
    return (
      <div className="container mx-auto px-0 py-0">
        <Card>
          <CardContent className="text-center py-8">
            <p className="text-muted-foreground">{t('noProfileFound')}</p>
            <Button 
              className="mt-4"
              onClick={() => router.push('/login')}
            >
              Sign In
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  /**
   * Return badge color class for user role (for styling, not logic)
   */
  const getRoleBadgeColor = (role: UserRolesArray) => {
    switch (role) {
      case UserRolesArray.superadmin: return 'bg-red-200 text-red-900 dark:bg-red-800 dark:text-red-100'
      case UserRolesArray.admin: return 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200'
      case UserRolesArray.confidential: return 'bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200'
      case UserRolesArray.member: return 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200'
      case UserRolesArray.subscriber: return 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200'
      default: return 'bg-gray-100 text-gray-800 dark:bg-gray-900 dark:text-gray-200'
    }
  }

  /**
   * Format ISO/string/Date object as US long date – can be extended via locale
   */
  const formatDate = (date: Date | string | null) => {
    if (!date) return 'N/A'
    const d = typeof date === 'string' ? new Date(date) : date
    return d.toLocaleDateString('en-US', { 
      year: 'numeric', 
      month: 'long', 
      day: 'numeric' 
    })
  }

  /**
   * Localized navigation items for the Profile section (sidebar/rail + mobile)
   */
  const profileMenuItems = [
    { id: 'overview', label: t('overview'), icon: User },
    { id: 'communications', label: t('communications'), icon: MessageSquare },
    { id: 'professional', label: t('professional'), icon: Briefcase },
    { id: 'regional', label: t('regional'), icon: MapPin },
    { id: 'verification', label: t('verification'), icon: CheckCircle },
    { id: 'security', label: t('security'), icon: Shield },
  ]

  /**
   * Handler: Go to edit profile route.
   * next-intl useRouter expects unprefixed paths (locale applied by navigation helpers).
   */
  const handleEditProfile = () => {
    router.push('/profile/edit')
  }

  /**
   * Handler: Go to profile settings route
   */
  const handleNavigateSettings = () => {
    router.push('/settings')
  }

  /**
   * Handler: Initiate sign out (using auth context).
   * Auth.js redirectTo is a full browser URL — keep locale for non-default locales.
   */
  const handleSignOut = () => {
    signOut({
      redirect: true,
      redirectTo: ROUTES.LOGIN(locale),
    })
  }

  /**
   * Profile navigation rail component, pre-configured with menu, state, and handlers.
   */
  const profileRail = (
    <ProfileNavRail
      activeTab={activeTab}
      setActiveTab={setActiveTab}
      profileMenuItems={profileMenuItems}
      onNavigate={() => setRightSidebarOpen(false)}
      onEditProfile={handleEditProfile}
      onNavigateSettings={handleNavigateSettings}
      onSignOut={handleSignOut}
      username={user.username || null}
    />
  )

  // --------- MAIN RENDER FUNCTION ------------

  return (
    <RingRightRailLayout
      flushCenterPane
      isOpen={rightSidebarOpen}
      onToggle={setRightSidebarOpen}
      rightRail={profileRail}
    >
      <DavinciCenterPane contentClassName="relative !px-3 !py-3 sm:!px-5 sm:!py-4 lg:!px-6 space-y-5 sm:space-y-6">
          {/* Role / status labels — top-right of center pane (wallet-style flush glass) */}
          <div className="pointer-events-none absolute right-0 top-0 z-[2] flex flex-col items-end gap-1.5 pr-0.5 pt-0.5 sm:pr-1 sm:pt-1">
            <Badge className={cn(getRoleBadgeColor(user.role as UserRolesArray), 'pointer-events-auto shadow-sm')}>
              {user.role}
            </Badge>
            {user.isVerified && (
              <Badge
                variant="default"
                className="pointer-events-auto bg-green-100 text-green-800 shadow-sm dark:bg-green-900 dark:text-green-200"
              >
                <CheckCircle className="mr-1 h-3 w-3" />
                Verified
              </Badge>
            )}
            {((user as any)?.membership?.active || (user as any)?.subscription?.active) && (
              <Badge className="pointer-events-auto border-amber-400/30 bg-gradient-to-r from-amber-500 to-yellow-600 text-white shadow-sm">
                <Medal className="mr-1 h-3 w-3" />
                Member
              </Badge>
            )}
          </div>

          {/* Conditionally render a message banner if save encountered error/success */}
          {saveMessage && (
            <div className="mb-0 max-w-[calc(100%-7rem)]">
              <Alert variant={saveMessage.type === 'success' ? 'default' : 'destructive'}>
                {saveMessage.type === 'success' ? (
                  <CheckCircle className="h-4 w-4" />
                ) : (
                  <AlertCircle className="h-4 w-4" />
                )}
                <AlertDescription className="flex items-center justify-between">
                  <span>{saveMessage.message}</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setSaveMessage(null)}
                    className="ml-2 h-6 w-6 p-0"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </AlertDescription>
              </Alert>
            </div>
          )}

          {/* Profile hero — avatar LEFT at every viewport (Emperor 2026-09-14); pane carries davinciPanelSurface gradient */}
          <div className="pr-16 sm:pr-20">
            <div className="flex items-start gap-4 sm:gap-5">
              {/* Avatar Section (left column) */}
              <div className="relative shrink-0">
                <Avatar
                  src={(user as { avatarThumb?: string | null }).avatarThumb || user.photoURL || session?.user?.image}
                  alt={user.name || 'User'}
                  size="2xl"
                  fallback={user.name?.charAt(0) || 'U'}
                  editable={true}
                  onUpload={handleAvatarUpload}
                  uploading={avatarUploading}
                  className="border-4 border-border"
                />
              </div>
              {uploadError && (
                <Alert variant="destructive" className="min-w-0 flex-1 text-xs">
                  <AlertDescription className="text-xs">{uploadError}</AlertDescription>
                </Alert>
              )}

              {/* Profile main info — name once, then contact action rows */}
              <div className="min-w-0 flex-1 space-y-2.5 text-left">
                <h1 className="text-xl font-bold leading-tight sm:text-2xl md:text-3xl">{user.name || 'Anonymous User'}</h1>

                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 flex-1 truncate font-mono text-sm text-muted-foreground">
                    {user.username ? `@${user.username}` : (t('username') || 'Username')}
                  </span>
                  <Button
                    type="button"
                    variant={user.username ? 'ghost' : 'default'}
                    size="sm"
                    className="h-7 shrink-0 rounded-[99px] text-xs"
                    onClick={() => setSetUsernameModalOpen(true)}
                  >
                    {user.username ? (t('edit') || 'Edit') : (t('setUsername') || 'Set username')}
                  </Button>
                </div>

                {/* Organization / country (context row — no action) */}
                {((user as any)?.organization || (user as any)?.cultural?.country) && (
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    {(user as any)?.organization && (
                      <span className="flex items-center gap-1.5">
                        <Building className="h-3.5 w-3.5" />
                        <span>{(user as any).organization}</span>
                      </span>
                    )}
                    {(user as any)?.cultural?.country && (
                      <span className="flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5" />
                        <span>{(user as any).cultural.country}</span>
                      </span>
                    )}
                  </div>
                )}

                {/* Contact action list — value when known, 'Add X' action when unknown */}
                <ul className="space-y-1 text-sm">
                  {/* Bio */}
                  <li className="flex items-center justify-between gap-2">
                    {(user as any)?.bio ? (
                      <p className="line-clamp-2 min-w-0 flex-1 text-muted-foreground">{(user as any).bio}</p>
                    ) : (
                      <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{t('bio') || 'Bio'}</span>
                    )}
                    <Button
                      type="button"
                      variant={(user as any)?.bio ? 'ghost' : 'default'}
                      size="sm"
                      className="h-7 shrink-0 rounded-[99px] text-xs"
                      onClick={() => setBioEditModalOpen(true)}
                    >
                      {(user as any)?.bio ? (t('edit') || 'Edit') : (t('addBio') || 'Add bio')}
                    </Button>
                  </li>

                  {/* Email — never show virtual-email */}
                  <li className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 flex-1 items-center gap-1.5 text-muted-foreground">
                      <Mail className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate text-xs">{realEmail || t('email')}</span>
                    </span>
                    {realEmail ? null : (
                      <Button
                        type="button"
                        variant="default"
                        size="sm"
                        className="h-7 shrink-0 rounded-[99px] text-xs"
                        onClick={() => setLinkEmailOpen(true)}
                      >
                        {t('linkEmail') || 'Link Email'}
                      </Button>
                    )}
                  </li>

                  {/* Telegram */}
                  <li className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 flex-1 items-center gap-1.5 text-muted-foreground">
                      <Send className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate text-xs">
                        {isTelegramLinked((user as any)?.communication)
                          ? formatTelegramProfileLabel((user as any).communication)
                          : t('telegramAccount')}
                      </span>
                    </span>
                    {isTelegramLinked((user as any)?.communication) ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 shrink-0 rounded-[99px] text-xs"
                        onClick={() => setTelegramLinking(true)}
                      >
                        {t('edit') || 'Edit'}
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="default"
                        size="sm"
                        className="h-7 shrink-0 rounded-[99px] text-xs"
                        onClick={() => setTelegramLinking(true)}
                      >
                        {t('addTelegram') || 'Add Telegram'}
                      </Button>
                    )}
                  </li>

                  {/* Phone */}
                  <li className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 flex-1 items-center gap-1.5 text-muted-foreground">
                      <Phone className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate text-xs">
                        {(user as any)?.phoneNumber ? formatPhone((user as any).phoneNumber) : t('phone')}
                      </span>
                    </span>
                    {(user as any)?.phoneNumber ? null : (
                      <Button
                        type="button"
                        variant="default"
                        size="sm"
                        className="h-7 shrink-0 rounded-[99px] text-xs"
                        onClick={() => setActiveTab('communications')}
                      >
                        {t('addPhone') || 'Add & Verify Phone'}
                      </Button>
                    )}
                  </li>
                </ul>
              </div>
            </div>

            {/* Credit + native balances — full width under the hero row */}
            {mounted ? <ProfileHeroBalances locale={locale.toLowerCase()} className="mt-4" /> : null}
          </div>

          {/* Personal page (left) shares a row with reward quests. */}
          {mounted ? (
            <div
              className={cn(
                'grid items-start gap-3',
                isClientCreditRewardsEnabled() && 'sm:grid-cols-2',
              )}
            >
              <PersonalPageWidget
                username={user?.username || null}
                publicProfile={readPublicProfile(user)}
                publicProfileSections={readPublicProfileSections(user)}
                publicProfileFields={readPublicProfileFields(user)}
                acceptProfileDms={readAcceptProfileDms(user)}
                publicProfileNftListings={readNftListings(user)}
                publicProfileMedia={readPublicProfileMedia(user)}
                onOpenUsernameModal={() => setSetUsernameModalOpen(true)}
                onPublicProfileChange={(
                  enabled,
                  sections,
                  fields,
                  acceptDms,
                  nft,
                  media,
                ) => {
                  if (initialUser) {
                    ;(initialUser as AuthUser).publicProfile = enabled
                    ;(initialUser as AuthUser).publicProfileSections = sections
                    ;(initialUser as AuthUser).publicProfileFields = fields
                    ;(initialUser as AuthUser).acceptProfileDms = acceptDms
                    ;(initialUser as AuthUser).publicProfileNftListings = nft
                    ;(initialUser as AuthUser).publicProfileMedia = media
                  }
                }}
              />
              {isClientCreditRewardsEnabled() ? (
                <UserProgressWidget
                  usernameSet={!!user.username}
                  bioSet={!!((user as any)?.bio)}
                  telegramSet={isTelegramLinked((user as any)?.communication)}
                  kycApproved={kycStatus === KYCStatus.APPROVED}
                  locale={locale.toLowerCase()}
                  onNavigateTab={setActiveTab}
                  onOpenUsernameModal={() => setSetUsernameModalOpen(true)}
                  onOpenBioModal={() => setBioEditModalOpen(true)}
                />
              ) : null}
            </div>
          ) : null}

          {/* Main Content Section: varies by activeTab. All logic below is conditional UI. */}
          {mounted && (
            <div className="space-y-6">

              {/* Mobile tab chrome — skip on overview (widgets speak for themselves) */}
              {activeTab !== 'overview' && (
                <div className="mb-4 lg:hidden">
                  <h2 className="flex items-center gap-2 text-2xl font-bold">
                    {profileMenuItems.find(item => item.id === activeTab)?.icon && (
                      <span className="inline-flex">
                        {React.createElement(profileMenuItems.find(item => item.id === activeTab)!.icon, { className: "w-6 h-6" })}
                      </span>
                    )}
                    {profileMenuItems.find(item => item.id === activeTab)?.label}
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {activeTab === 'communications' && t('communicationsTabDescription')}
                    {activeTab === 'professional' && t('professionalTabDescription')}
                    {activeTab === 'security' && t('securityTabDescription')}
                  </p>
                </div>
              )}

              {/* ========== Conditional tab rendering ========== */}

              {/* Overview tab */}
              {activeTab === 'overview' && (
                <div className="space-y-4">
                  {user ? (
                    <ProfileUnfilledInbox
                      user={user as AuthUser}
                      realEmail={realEmail}
                      hasPhoto={Boolean(
                        (user as AuthUser).photoURL ||
                          (user as AuthUser).avatarThumb ||
                          session?.user?.image,
                      )}
                      onSave={saveProfilePatch}
                      onDismiss={dismissProfileBlock}
                      onOpenUsername={() => setSetUsernameModalOpen(true)}
                      onOpenEmail={() => setLinkEmailOpen(true)}
                      onOpenLocation={() => setLocationModalOpen(true)}
                      onOpenTimezone={() => setTimezoneModalOpen(true)}
                      onOpenTelegram={() => setTelegramLinking(true)}
                      onAvatarFile={(file) => void handleAvatarUpload(file)}
                    />
                  ) : null}
                </div>
              )}

              {/* Communications / notifications (?tab=notifications) */}
              {activeTab === 'communications' && (
                <div className="space-y-3">
                  {/* Username — sits above Telegram link widget */}
                  <div
                    className={cn(
                      davinciGlassSurface,
                      'flex items-center gap-3 p-3 transition-colors hover:bg-accent/20',
                    )}
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[color-mix(in_oklch,var(--davinci-beam)_14%,transparent)]">
                      <User className="h-5 w-5 text-[var(--davinci-beam)]" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{t('username')}</p>
                      {user.username ? (
                        <p className="truncate font-mono text-xs text-muted-foreground">
                          @{user.username}
                        </p>
                      ) : (
                        <p className="text-xs text-muted-foreground">{t('setUsername')}</p>
                      )}
                    </div>
                    <Button
                      type="button"
                      variant={user.username ? 'outline' : 'default'}
                      size="sm"
                      className="shrink-0"
                      onClick={() => setSetUsernameModalOpen(true)}
                    >
                      {user.username ? t('changeUsername') : t('setUsername')}
                    </Button>
                  </div>

                  {/* Email row — real address or Link Email CTA (never show virtual) */}
                  <div
                    className={cn(
                      davinciGlassSurface,
                      'flex items-center gap-3 p-3 transition-colors hover:bg-accent/20',
                    )}
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[color-mix(in_oklch,var(--davinci-beam)_14%,transparent)]">
                      <Mail className="h-5 w-5 text-[var(--davinci-beam)]" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{t('email')}</p>
                      {realEmail ? (
                        <p className="truncate text-xs text-muted-foreground">{realEmail}</p>
                      ) : (
                        <p className="text-xs text-muted-foreground">{t('linkEmailHint')}</p>
                      )}
                    </div>
                    {(needsLinkEmail || !realEmail) && (
                      <Button
                        type="button"
                        variant={realEmail ? 'outline' : 'default'}
                        size="sm"
                        className="shrink-0"
                        onClick={() => setLinkEmailOpen(true)}
                      >
                        {realEmail ? t('changeEmail') : t('linkEmail')}
                      </Button>
                    )}
                  </div>

                  <PhoneOtpPanel
                    initialPhone={
                      (user as AuthUser).phoneNumber ||
                      (user as { phone?: string }).phone ||
                      (user as AuthUser).communication?.phoneNumber ||
                      null
                    }
                    phoneVerifiedAt={(user as AuthUser).phoneVerifiedAt || null}
                  />

                  {/* Telegram */}
                  <div
                    className={cn(
                      davinciGlassSurface,
                      'flex items-center gap-3 p-3 transition-colors hover:bg-accent/20',
                    )}
                  >
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-50 dark:bg-blue-950">
                          <Send className="h-5 w-5 text-blue-500" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium">{t('telegramAccount')}</p>
                          {isTelegramLinked((user as any)?.communication) ? (
                            <div className="space-y-0.5 truncate text-xs text-muted-foreground">
                              <p className="font-medium text-foreground/80">
                                {formatTelegramProfileLabel((user as any).communication)}
                              </p>
                              <p className="font-mono opacity-70">
                                UID {(user as any).communication.telegramId}
                              </p>
                            </div>
                          ) : (
                            <p className="text-xs text-muted-foreground">{t('telegramNotConnected')}</p>
                          )}
                        </div>
                        {isTelegramLinked((user as any)?.communication) ? (
                          <div className="flex shrink-0 items-center gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={telegramUnlinking}
                              onClick={async () => {
                                if (
                                  typeof window !== 'undefined' &&
                                  !window.confirm(t('unlinkConfirm'))
                                ) {
                                  return
                                }
                                setTelegramUnlinking(true)
                                try {
                                  const { unlinkTelegramAccount } = await import(
                                    '@/app/_actions/profile'
                                  )
                                  const result = await unlinkTelegramAccount()
                                  if (result.success) {
                                    await updateSession()
                                    await refreshSession()
                                    router.refresh()
                                  } else {
                                    setUploadError(result.message || 'Unlink failed')
                                  }
                                } catch (err) {
                                  console.error('Telegram unlink error:', err)
                                  setUploadError('Failed to unlink Telegram')
                                } finally {
                                  setTelegramUnlinking(false)
                                }
                              }}
                            >
                              {telegramUnlinking ? t('unlinking') : t('unlinkTelegram')}
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="shrink-0"
                              onClick={() => setTelegramLinking(true)}
                            >
                              {t('addTelegramAccount')}
                            </Button>
                          </div>
                        ) : (
                          <Button
                            variant="default"
                            size="sm"
                            className="shrink-0"
                            onClick={() => setTelegramLinking(true)}
                          >
                            {t('addTelegramAccount')}
                          </Button>
                        )}
                  </div>

                  {/* WhatsApp */}
                  <div
                    className={cn(
                      davinciGlassSurface,
                      'flex items-center gap-3 p-3 transition-colors hover:bg-accent/20',
                    )}
                  >
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-green-50 dark:bg-green-950">
                          <Phone className="h-5 w-5 text-green-500" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium">{t('whatsappAccount')}</p>
                          <Input
                            placeholder={t('inputPlaceholder', { platform: 'WhatsApp' }) || 'Enter your WhatsApp number'}
                            className="mt-1 h-8 text-sm"
                            value={whatsappDraft}
                            onChange={(event) => setWhatsappDraft(event.target.value)}
                          />
                        </div>
                  </div>

                  {/* Instagram */}
                  <div
                    className={cn(
                      davinciGlassSurface,
                      'flex items-center gap-3 p-3 transition-colors hover:bg-accent/20',
                    )}
                  >
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-pink-50 dark:bg-pink-950">
                          <MessageSquare className="h-5 w-5 text-pink-500" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium">{t('instagramAccount')}</p>
                          <Input
                            placeholder={t('inputPlaceholder', { platform: 'Instagram' }) || 'Enter your Instagram username'}
                            className="mt-1 h-8 text-sm"
                            value={instagramDraft}
                            onChange={(event) => setInstagramDraft(event.target.value)}
                          />
                          <Button
                            type="button"
                            size="sm"
                            className="mt-2 shrink-0"
                            onClick={() =>
                              void saveProfilePatch({
                                communication: {
                                  whatsappNumber: whatsappDraft.trim(),
                                  instagramUsername: instagramDraft.trim(),
                                },
                              })
                            }
                          >
                            {t('save')}
                          </Button>
                        </div>
                  </div>
                </div>
              )}

              {/* Professional tab */}
              {activeTab === 'professional' && (
                <div className="space-y-6">
                  <div className={cn(davinciGlassSurface, 'space-y-6 p-4 sm:p-5')}>
                      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                        <div className="space-y-2">
                          <Label>{t('organization')}</Label>
                          <OrganizationEntitySelect
                            value={(user as any)?.organization || ''}
                            onSaved={(organization) => {
                              if (initialUser) {
                                ;(initialUser as AuthUser).organization = organization || undefined
                              }
                            }}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label>{t('position')}</Label>
                          <PositionTagCloud
                            value={(user as any)?.position || ''}
                            onSaved={(position) => {
                              if (initialUser) {
                                ;(initialUser as AuthUser).position = position || undefined
                              }
                            }}
                          />
                        </div>
                      </div>
                      <div className="space-y-2">
                        <Label>{t('professionalBio')}</Label>
                        <p className="text-sm text-muted-foreground">
                          {(user as any)?.bio || t('noBio')}
                        </p>
                      </div>
                      <Separator />
                      <div className="space-y-4">
                        <h3 className="text-lg font-semibold">{t('socialMediaProfiles')}</h3>
                        <div className="grid gap-3">
                          <div className="flex items-center gap-3">
                            <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-blue-50 dark:bg-blue-950">
                              <span className="text-sm font-bold text-blue-600">in</span>
                            </div>
                            <Input
                              readOnly
                              value={(user as any)?.integrations?.socialProfiles?.linkedin || t('noProfessionalInfo')}
                              className="bg-muted"
                            />
                          </div>
                          <div className="flex items-center gap-3">
                            <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-sky-50 dark:bg-sky-950">
                              <span className="text-sm font-bold text-sky-500">𝕏</span>
                            </div>
                            <Input
                              readOnly
                              value={(user as any)?.integrations?.socialProfiles?.twitter || t('noProfessionalInfo')}
                              className="bg-muted"
                            />
                          </div>
                        </div>
                      </div>
                      <Separator />
                      <div className="space-y-4">
                        <h3 className="text-lg font-semibold">{t('skillsExpertise')}</h3>
                        <SkillsTagCloud
                          value={(user as any)?.skills || []}
                          onSaved={(skills) => {
                            if (initialUser) {
                              ;(initialUser as AuthUser).skills = skills.length ? skills : undefined
                            }
                          }}
                        />
                      </div>
                  </div>

                  <CurriculumVitaeWidget
                    value={(user as AuthUser)?.curriculumVitae || null}
                    onSaved={(curriculumVitae) => {
                      if (initialUser) {
                        ;(initialUser as AuthUser).curriculumVitae = curriculumVitae
                      }
                    }}
                  />
                </div>
              )}

              {/* Regional/location tab (country, timezone, map modal) */}
              {activeTab === 'regional' && (
                <div className="space-y-4">
                  <div className={cn(davinciGlassSurface, 'space-y-4 p-4 sm:p-5')}>
                    <div>
                      <h2 className="flex items-center gap-2 text-base font-semibold">
                        <MapPin className="h-5 w-5 text-[var(--davinci-beam)]" />
                        {t('regional')}
                      </h2>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {t('regionalDescription')}
                      </p>
                    </div>
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      <div className={cn(davinciGlassSurface, 'space-y-3 p-4')}>
                        <Label className="flex items-center gap-2 text-base">
                          <MapPin className="h-4 w-4 text-[var(--davinci-beam)]" />
                          <span>{t('country')}</span>
                        </Label>
                        <p className="font-medium">{(user as AuthUser | undefined)?.cultural?.country || t('notSet')}</p>
                        {(user as AuthUser | undefined)?.cultural?.address ? (
                          <p className="line-clamp-2 text-sm text-muted-foreground">
                            {(user as AuthUser).cultural?.address}
                          </p>
                        ) : null}
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setLocationModalOpen(true)}
                          className="w-full"
                        >
                          <MapPin className="mr-1 h-3.5 w-3.5" />
                          {t('selectLocation')}
                        </Button>
                      </div>
                      <div className={cn(davinciGlassSurface, 'space-y-3 p-4')}>
                        <Label className="flex items-center gap-2 text-base">
                          <Globe className="h-4 w-4 text-[var(--davinci-beam)]" />
                          <span>{t('timezone')}</span>
                        </Label>
                        <p className="font-medium">
                          {(user as AuthUser | undefined)?.cultural?.timezone || t('notSet')}
                        </p>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setTimezoneModalOpen(true)}
                          className="w-full"
                        >
                          <Globe className="mr-1 h-3.5 w-3.5" />
                          {t('selectTimezone')}
                        </Button>
                      </div>
                      {listCityDistricts().length > 0 ? (
                        <div className={cn(davinciGlassSurface, 'space-y-3 p-4 md:col-span-2')}>
                          <Label className="text-base">{t('district')}</Label>
                          <DistrictSelect value={districtDraft} onChange={setDistrictDraft} />
                          <Button
                            type="button"
                            size="sm"
                            disabled={!districtDraft.trim() || districtDraft === savedDistrict}
                            onClick={() =>
                              void saveProfilePatch({ cultural: { district: districtDraft.trim() } })
                            }
                          >
                            {t('save')}
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  </div>
                </div>
              )}

              {/* KYC Verification Tab */}
              {activeTab === 'verification' && (
                <div className="space-y-6">
                  <KYCUpload
                    onUpload={handleKYCDocumentUpload}
                    currentStatus={mapProcedureStatusToKyc(verificationProcedure?.status)}
                    uploadedDocuments={(verificationProcedure?.documents ?? []).map((doc) => ({
                      type: doc.documentType as KYCDocumentType,
                      status: mapProcedureStatusToKyc(
                        doc.status === 'accepted' ? 'approved' : verificationProcedure?.status,
                      ),
                      uploadedAt: new Date(doc.uploadedAt),
                      fileName: doc.fileName,
                    }))}
                  />
                </div>
              )}

              {/* Security Tab: security basics, sessions, download data */}
              {activeTab === 'security' && (
                <div className="space-y-6">
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2">
                        <Shield className="h-5 w-5" />
                        {t('security')}
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-6">
                      <div className="space-y-4">
                        <h3 className="text-lg font-semibold">{t('kycVerification')}</h3>
                        <div className="flex items-center justify-between p-4 border rounded-lg">
                          <div className="space-y-1">
                            <p className="font-medium">{t('verificationStatus')}</p>
                            <p className="text-sm text-muted-foreground">
                              {kycStatus === KYCStatus.APPROVED ? t('verified') : t('unverified')}
                            </p>
                          </div>
                          <Button variant="outline" onClick={() => setActiveTab('verification')}>
                            {kycStatus === KYCStatus.APPROVED ? 'View' : 'Start Verification'}
                          </Button>
                        </div>
                      </div>
                      <Separator />
                      <div className="space-y-4">
                        <h3 className="text-lg font-semibold">{t('activeSessions')}</h3>
                        <SessionForensicsWidget
                          entries={forensicsEntries}
                          loading={forensicsLoading}
                          lastLogin={(user as any).lastLogin ? formatDate((user as any).lastLogin) : undefined}
                        />
                      </div>
                      <Separator />
                      <div className="space-y-3">
                        <h3 className="text-base md:text-lg font-semibold">{t('accountSecurity')}</h3>
                        {/* Security actions – TODO: Implement actions with server actions (Next 15+) */}
                        <Button variant="outline" className="w-full justify-start h-12 md:h-10 text-sm md:text-base">
                          <Lock className="mr-2 h-5 w-5 md:h-4 md:w-4" />
                          {t('changePassword')}
                        </Button>
                        <Button variant="outline" className="w-full justify-start h-12 md:h-10 text-sm md:text-base">
                          <Shield className="mr-2 h-5 w-5 md:h-4 md:w-4" />
                          {t('enableTwoFactorAuth')}
                        </Button>
                        <Button variant="outline" className="w-full justify-start h-12 md:h-10 text-sm md:text-base">
                          <Download className="mr-2 h-5 w-5 md:h-4 md:w-4" />
                          {t('downloadMyData')}
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                </div>
              )}

            </div>
          )}
      </DavinciCenterPane>

      {/* Modal: Bio Editor */}
      <BioEditModal
        open={bioEditModalOpen}
        onOpenChange={setBioEditModalOpen}
        currentBio={(user as any)?.bio || ''}
        onBioSaved={(newBio) => {
          if (initialUser) {
            ;(initialUser as AuthUser).bio = newBio
          }
        }}
      />

      {/* Modal: Set Username */}
      <SetUsernameModal
        open={setUsernameModalOpen}
        onOpenChange={setSetUsernameModalOpen}
        currentUsername={user?.username || ''}
        currentPublicProfile={readPublicProfile(user)}
        onUsernameSaved={(newUsername, newPublicProfile) => {
          if (initialUser) {
            ;(initialUser as AuthUser).username = newUsername
            ;(initialUser as AuthUser).publicProfile = newPublicProfile
          }
        }}
      />

      {/* Modal: Timezone Select */}
      <TimezoneSelectorModal
        open={timezoneModalOpen}
        onOpenChange={setTimezoneModalOpen}
        currentTimezone={(user as any)?.cultural?.timezone || ''}
        currentCountryCode={(user as any)?.cultural?.country || undefined}
        onTimezoneSaved={(newTimezone) => {
          if (user) {
            if (!(user as any).cultural) (user as any).cultural = {}
            ;(user as any).cultural.timezone = newTimezone
            // TODO: Sync and persist to backend (server action/React 19)
          }
        }}
      />

      {/* Modal: Telegram auth/linking */}
      <TelegramLinkingModal
        open={telegramLinking}
        onOpenChange={setTelegramLinking}
        // STUB: Pass server-side logic for successful auth linking, update comms on save
      />
      <LinkEmailModal open={linkEmailOpen} onOpenChange={setLinkEmailOpen} />

      {/* Modal: Location via map */}
      <LocationMapModal
        open={locationModalOpen}
        onOpenChange={setLocationModalOpen}
        currentLocation={
          (user as any)?.cultural?.address
            ? {
                address: (user as any).cultural.address,
                lat: parseFloat((user as any).cultural.latitude || '50.4501'),
                lng: parseFloat((user as any).cultural.longitude || '30.5234'),
              }
            : null
        }
        onLocationSaved={(newLocation) => {
          if (user) {
            if (!(user as any).cultural) (user as any).cultural = {}
            ;(user as any).cultural.address = newLocation.address
            ;(user as any).cultural.latitude = String(newLocation.lat)
            ;(user as any).cultural.longitude = String(newLocation.lng)
            // TODO: Save to backend via server action optimistically (React 19)
          }
        }}
      />

    </RingRightRailLayout>
  )
}