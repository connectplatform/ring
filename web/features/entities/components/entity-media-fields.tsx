'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Avatar } from '@/components/ui/avatar'
import { Label } from '@/components/ui/label'
import { GenerativeMediaField } from '@/features/generative-media/components/generative-media-field'
import {
  galleryValueFromStored,
} from '@/features/entities/lib/entity-directory-presentation'
import type { GenerativeGalleryValue } from '@/features/generative-media/types'

/**
 * Logo (512×512 crop via Avatar) and ordered gallery shared by Add and Edit.
 * Uploads finish before submit. Hidden fields distinguish a cleared value from an omitted one.
 */
export function EntityMediaFields({
  locale,
  entityId,
  initialLogo = '',
  initialGallery,
}: {
  locale: string
  entityId?: string
  initialLogo?: string
  initialGallery?: unknown
}) {
  const t = useTranslations('modules.entities')
  const [logoUrl, setLogoUrl] = useState(initialLogo)
  const [logoUploading, setLogoUploading] = useState(false)
  const [logoError, setLogoError] = useState<string | null>(null)
  const [photosGallery, setPhotosGallery] = useState<GenerativeGalleryValue>(() =>
    galleryValueFromStored(initialGallery),
  )

  const handleLogoUpload = async (file: File) => {
    setLogoUploading(true)
    setLogoError(null)
    try {
      const formData = new FormData()
      formData.append('file', file)
      formData.append('purpose', 'entity:logo')
      if (entityId) formData.append('entityId', entityId)
      const response = await fetch('/api/uploads', { method: 'POST', body: formData })
      const result = await response.json()
      if (result.success && result.url) {
        setLogoUrl(result.url)
      } else {
        setLogoError(result.error || t('error'))
      }
    } catch {
      setLogoError(t('error'))
    } finally {
      setLogoUploading(false)
    }
  }

  return (
    <>
      <div className="space-y-2">
        <Label htmlFor="entity-logo" className="text-sm font-medium">
          {t('logo')}
        </Label>
        <div className="flex items-center gap-3">
          <Avatar
            src={logoUrl || undefined}
            alt={t('logo')}
            size="2xl"
            fallback="?"
            editable
            onUpload={handleLogoUpload}
            uploading={logoUploading}
            className="border-2 border-border"
          />
          {logoUrl ? (
            <button
              type="button"
              className="text-xs text-[var(--davinci-beam)] hover:underline"
              onClick={() => setLogoUrl('')}
            >
              {t('remove')}
            </button>
          ) : null}
        </div>
        <input type="hidden" name="entityLogoUrl" value={logoUrl} />
        {logoError ? <p className="text-sm text-destructive">{logoError}</p> : null}
      </div>

      <div className="space-y-2 lg:col-span-2">
        <Label className="text-sm font-medium">{t('photos')}</Label>
        <GenerativeMediaField
          name="entityPrimaryImage"
          imagesFieldName="entityImages"
          scope="entity"
          fieldId="entity-photos"
          pageSlug={entityId ? 'entity-edit' : 'entity-add'}
          entityId={entityId}
          purpose="entity:media"
          uploadPurpose="entity:media"
          coverMode
          maxItems={8}
          actionUrl={entityId ? `/${locale}/entities/${entityId}/edit` : `/${locale}/entities/add`}
          value={photosGallery}
          onChange={setPhotosGallery}
        />
      </div>
    </>
  )
}
