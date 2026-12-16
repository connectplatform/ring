'use client'

import { Eye, EyeOff, Globe, Link2, Lock } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Label } from '@/components/ui/label'
import { SelectorToggle } from '@/components/ring-widgets/selector-toggle'
import type { MoodPlaylist } from '@/features/mood-player/schemas'

type Visibility = MoodPlaylist['visibility']

type PlaylistVisibilityFieldsProps = {
  visibility: Visibility
  onVisibilityChange: (visibility: Visibility) => void
  showOnPage: boolean
  onShowOnPageChange: (showOnPage: boolean) => void
}

export function PlaylistVisibilityFields({
  visibility,
  onVisibilityChange,
  showOnPage,
  onShowOnPageChange,
}: PlaylistVisibilityFieldsProps) {
  const t = useTranslations('modules.moodPlayer')

  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <Label>{t('visibility')}</Label>
        <SelectorToggle
          ariaLabel={t('visibility')}
          equalWidth
          className="w-full"
          value={visibility}
          onValueChange={(next) => {
            onVisibilityChange(next)
            if (next !== 'public' && showOnPage) onShowOnPageChange(false)
          }}
          options={[
            { value: 'private', label: t('visibilityPrivate'), icon: Lock },
            { value: 'unlisted', label: t('visibilityUnlisted'), icon: Link2 },
            { value: 'public', label: t('visibilityPublic'), icon: Globe },
          ]}
        />
      </div>

      {visibility === 'public' ? (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <Label>{t('showOnPage')}</Label>
          <SelectorToggle
            size="sm"
            ariaLabel={t('showOnPage')}
            value={showOnPage ? 'yes' : 'no'}
            onValueChange={(next) => onShowOnPageChange(next === 'yes')}
            options={[
              { value: 'no', label: t('showOnPageNo'), icon: EyeOff },
              { value: 'yes', label: t('showOnPageYes'), icon: Eye },
            ]}
          />
        </div>
      ) : null}
    </div>
  )
}
