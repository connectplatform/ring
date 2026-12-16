'use client'

// Import React and relevant hooks/utilities.
import React from 'react'
import { useTranslations } from 'next-intl'
import { useDocsAudienceOptional } from '@/components/docs/docs-audience-context'
import { SelectorToggle } from '@/components/ring-widgets/selector-toggle'
import type { DocsAudience } from '@/lib/docs/docs-audience'

// Define possible audience options.
// TODO: If audience options grow, consider fetching or deriving this list dynamically.
const AUDIENCE_OPTIONS: DocsAudience[] = ['founder', 'developer']

/**
 * Documentation audience selector component.
 * Allows the user to select between different documentation audiences ("founder", "developer").
 */
export default function DocsAudienceSelector() {
  // Retrieve audience context (selected audience and method to set audience).
  const ctx = useDocsAudienceOptional()

  // Retrieve translation function scoped to "navigation.docs_sidebar.audience".
  const t = useTranslations('navigation.docs_sidebar.audience')

  // If context is unavailable, do not render the selector. Defensive null-check.
  if (!ctx) return null

  // Destructure current audience and setter function from context.
  const { audience, setAudience } = ctx

  return (
    <div className="space-y-2">
      {/* Tab-style controls for each audience option. */}
      <SelectorToggle
        size="sm"
        equalWidth
        className="w-full"
        ariaLabel={t('title')}
        value={audience}
        onValueChange={setAudience}
        options={AUDIENCE_OPTIONS.map((option) => ({
          value: option,
          label: t(option),
        }))}
      />
      {/* Display a contextual hint/explanation for the selected audience. */}
      <p className="text-[11px] leading-snug text-muted-foreground pl-3">
        {t(`${audience}Hint`)}
      </p>
    </div>
  )
}
