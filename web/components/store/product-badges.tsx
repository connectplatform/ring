'use client'

/**
 * Agricultural Certification & Sustainability Badges
 * GreenFood.live visual identity components
 */

import { Badge } from '@/components/ui/badge'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import {
  Leaf, Sprout, CloudOff, Shield, Link as LinkIcon, Award, Heart, Tractor,
  Zap, Droplet, Sun, BadgeCheck, Star
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import { getClientNativeTokenSymbol } from '@/lib/ring-config-client'
import { cn } from '@/lib/utils'

/** ring-config tokens.nativeToken.symbol (or tokenSymbol), via getNativeTokenSymbol. */
function useNativeTokenBadgeCopy() {
  const t = useTranslations('modules.store.productBadges')
  const symbol = getClientNativeTokenSymbol()
  return {
    symbol,
    rewardsTitle: t('tokenRewards', { symbol }),
    bonus: (percent: number) => t('tokenBonus', { percent, symbol }),
    short: (percent: number) => t('tokenShort', { percent, symbol }),
    amountBonus: (amount: number) => t('tokenAmountBonus', { amount, symbol }),
    hint: (percent: number, reason?: string) =>
      reason
        ? t('tokenRewardsHintReason', { percent, symbol, reason })
        : t('tokenRewardsHint', { percent, symbol }),
  }
}

interface BadgeProps {
  className?: string
  showTooltip?: boolean
}

/**
 * Organic Certification Badge
 */
export function OrganicBadge({ className, showTooltip = true }: BadgeProps) {
  const badge = (
    <Badge className={cn('bg-lime-100 text-lime-700 dark:bg-lime-950 dark:text-lime-400 flex items-center gap-1', className)}>
      <Leaf className="w-3 h-3" />
      <span className="font-semibold">Organic</span>
    </Badge>
  )

  if (!showTooltip) return badge

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>{badge}</TooltipTrigger>
        <TooltipContent>
          <p className="font-semibold">USDA Organic Certified</p>
          <p className="text-xs text-gray-600 dark:text-gray-400">Produced without synthetic pesticides or fertilizers</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

/**
 * Regenerative Agriculture Badge
 */
export function RegenerativeBadge({ className, showTooltip = true }: BadgeProps) {
  const token = useNativeTokenBadgeCopy()
  const badge = (
    <Badge className={cn('bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400 flex items-center gap-1', className)}>
      <Sprout className="w-3 h-3" />
      <span className="font-semibold">Regenerative</span>
    </Badge>
  )

  if (!showTooltip) return badge

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>{badge}</TooltipTrigger>
        <TooltipContent>
          <p className="font-semibold">Regenerative Agriculture</p>
          <p className="text-xs text-gray-600 dark:text-gray-400">Practices that restore soil health and biodiversity</p>
          <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium mt-1">{token.bonus(10)}</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

/**
 * Carbon Negative Badge
 */
export function CarbonNegativeBadge({ className, showTooltip = true }: BadgeProps) {
  const token = useNativeTokenBadgeCopy()
  const badge = (
    <Badge className={cn('bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400 flex items-center gap-1', className)}>
      <CloudOff className="w-3 h-3" />
      <span className="font-semibold">Carbon Negative</span>
    </Badge>
  )

  if (!showTooltip) return badge

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>{badge}</TooltipTrigger>
        <TooltipContent>
          <p className="font-semibold">Carbon Negative Production</p>
          <p className="text-xs text-gray-600 dark:text-gray-400">Removes more CO2 than it produces</p>
          <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium mt-1">{token.bonus(15)}</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

/**
 * FSMA 204 Compliance Badge
 */
export function FSMAComplianceBadge({ traceabilityScore, className, showTooltip = true }: BadgeProps & { traceabilityScore?: number }) {
  const token = useNativeTokenBadgeCopy()
  const badge = (
    <Badge className={cn('bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-400 flex items-center gap-1', className)}>
      <Shield className="w-3 h-3" />
      <span className="font-semibold">
        FSMA 204{traceabilityScore && ` (${traceabilityScore}%)`}
      </span>
    </Badge>
  )

  if (!showTooltip) return badge

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>{badge}</TooltipTrigger>
        <TooltipContent>
          <p className="font-semibold">FSMA 204 Compliant</p>
          <p className="text-xs text-gray-600 dark:text-gray-400">FDA Food Traceability Rule compliant</p>
          {traceabilityScore && (
            <p className="text-xs text-blue-600 dark:text-blue-400 font-medium mt-1">
              Traceability Score: {traceabilityScore}%
            </p>
          )}
          <p className="text-xs text-blue-600 dark:text-blue-400 font-medium">{token.amountBonus(75)}</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

/**
 * Blockchain Traceability Badge
 */
export function BlockchainBadge({ className, showTooltip = true }: BadgeProps) {
  const token = useNativeTokenBadgeCopy()
  const badge = (
    <Badge className={cn('bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-400 flex items-center gap-1', className)}>
      <LinkIcon className="w-3 h-3" />
      <span className="font-semibold">Blockchain</span>
    </Badge>
  )

  if (!showTooltip) return badge

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>{badge}</TooltipTrigger>
        <TooltipContent>
          <p className="font-semibold">Blockchain Verified</p>
          <p className="text-xs text-gray-600 dark:text-gray-400">Full supply chain recorded on blockchain</p>
          <p className="text-xs text-blue-600 dark:text-blue-400 font-medium mt-1">{token.amountBonus(100)}</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

/**
 * Fair Trade Badge
 */
export function FairTradeBadge({ className, showTooltip = true }: BadgeProps) {
  const token = useNativeTokenBadgeCopy()
  const badge = (
    <Badge className={cn('bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400 flex items-center gap-1', className)}>
      <Heart className="w-3 h-3" />
      <span className="font-semibold">Fair Trade</span>
    </Badge>
  )

  if (!showTooltip) return badge

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>{badge}</TooltipTrigger>
        <TooltipContent>
          <p className="font-semibold">Fair Trade Certified</p>
          <p className="text-xs text-gray-600 dark:text-gray-400">Ethical labor practices and fair prices</p>
          <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium mt-1">{token.bonus(5)}</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

/**
 * Local (<100km) Badge
 */
export function LocalBadge({ distance, className, showTooltip = true }: BadgeProps & { distance?: number }) {
  const token = useNativeTokenBadgeCopy()
  const badge = (
    <Badge className={cn('bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-400 flex items-center gap-1', className)}>
      <Tractor className="w-3 h-3" />
      <span className="font-semibold">
        Local{distance && ` (${distance.toFixed(1)}km)`}
      </span>
    </Badge>
  )

  if (!showTooltip) return badge

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>{badge}</TooltipTrigger>
        <TooltipContent>
          <p className="font-semibold">Locally Grown</p>
          {distance && (
            <p className="text-xs text-gray-600 dark:text-gray-400">{distance.toFixed(1)} km from you</p>
          )}
          <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium mt-1">{token.bonus(3)}</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

/**
 * Renewable Energy Badge
 */
export function RenewableEnergyBadge({ className, showTooltip = true }: BadgeProps) {
  const token = useNativeTokenBadgeCopy()
  const badge = (
    <Badge className={cn('bg-yellow-100 text-yellow-700 dark:bg-yellow-950 dark:text-yellow-400 flex items-center gap-1', className)}>
      <Sun className="w-3 h-3" />
      <span className="font-semibold">Renewable</span>
    </Badge>
  )

  if (!showTooltip) return badge

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>{badge}</TooltipTrigger>
        <TooltipContent>
          <p className="font-semibold">Renewable Energy Powered</p>
          <p className="text-xs text-gray-600 dark:text-gray-400">Produced using 100% renewable energy</p>
          <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium mt-1">{token.bonus(4)}</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

/**
 * Water Conservation Badge
 */
export function WaterConservationBadge({ className, showTooltip = true }: BadgeProps) {
  const badge = (
    <Badge className={cn('bg-cyan-100 text-cyan-700 dark:bg-cyan-950 dark:text-cyan-400 flex items-center gap-1', className)}>
      <Droplet className="w-3 h-3" />
      <span className="font-semibold">Water Smart</span>
    </Badge>
  )

  if (!showTooltip) return badge

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>{badge}</TooltipTrigger>
        <TooltipContent>
          <p className="font-semibold">Water Conservation</p>
          <p className="text-xs text-gray-600 dark:text-gray-400">Efficient irrigation and water management</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

/**
 * Non-GMO Badge
 */
export function NonGMOBadge({ className, showTooltip = true }: BadgeProps) {
  const badge = (
    <Badge className={cn('bg-lime-100 text-lime-700 dark:bg-lime-950 dark:text-lime-400 flex items-center gap-1', className)}>
      <BadgeCheck className="w-3 h-3" />
      <span className="font-semibold">Non-GMO</span>
    </Badge>
  )

  if (!showTooltip) return badge

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>{badge}</TooltipTrigger>
        <TooltipContent>
          <p className="font-semibold">Non-GMO Verified</p>
          <p className="text-xs text-gray-600 dark:text-gray-400">Free from genetically modified organisms</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

/**
 * Animal Welfare Badge
 */
export function AnimalWelfareBadge({ className, showTooltip = true }: BadgeProps) {
  const token = useNativeTokenBadgeCopy()
  const badge = (
    <Badge className={cn('bg-pink-100 text-pink-700 dark:bg-pink-950 dark:text-pink-400 flex items-center gap-1', className)}>
      <Heart className="w-3 h-3" />
      <span className="font-semibold">Animal Welfare</span>
    </Badge>
  )

  if (!showTooltip) return badge

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>{badge}</TooltipTrigger>
        <TooltipContent>
          <p className="font-semibold">Animal Welfare Certified</p>
          <p className="text-xs text-gray-600 dark:text-gray-400">Humane treatment and living conditions</p>
          <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium mt-1">{token.bonus(3)}</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

/**
 * Premium Quality Badge
 */
export function PremiumQualityBadge({ grade, className, showTooltip = true }: BadgeProps & { grade?: string }) {
  const badge = (
    <Badge className={cn('bg-yellow-100 text-yellow-700 dark:bg-yellow-950 dark:text-yellow-400 flex items-center gap-1', className)}>
      <Star className="w-3 h-3 fill-yellow-600" />
      <span className="font-semibold">Grade {grade || 'A'}</span>
    </Badge>
  )

  if (!showTooltip) return badge

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>{badge}</TooltipTrigger>
        <TooltipContent>
          <p className="font-semibold">Premium Quality</p>
          <p className="text-xs text-gray-600 dark:text-gray-400">Grade {grade || 'A'} certified quality</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

/**
 * Native-token rewards indicator (symbol from ring-config tokens.nativeToken).
 */
export function NativeTokenRewardsBadge({ bonus, reason, className }: { bonus: number; reason?: string; className?: string }) {
  const token = useNativeTokenBadgeCopy()
  if (!token.symbol) return null
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Badge className={cn('bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400 flex items-center gap-1', className)}>
            <Zap className="w-3 h-3 fill-emerald-600" />
            <span className="font-bold">{token.short(bonus)}</span>
          </Badge>
        </TooltipTrigger>
        <TooltipContent>
          <p className="font-semibold">{token.rewardsTitle}</p>
          <p className="text-xs text-gray-600 dark:text-gray-400">
            {token.hint(bonus, reason)}
          </p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

/** @deprecated Use NativeTokenRewardsBadge. Kept so existing imports keep working. */
export const DaarRewardsBadge = NativeTokenRewardsBadge

