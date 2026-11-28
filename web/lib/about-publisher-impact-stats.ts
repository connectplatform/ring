/**
 * About-publisher impact figures come from clone locale overlays
 * (`sections.impact.stats.*Value`). L1 ships labels only, never invented counts.
 */

export type AboutPublisherImpactStat = {
  value: string
  label: string
  hint: string
}

type MessageApi = {
  has: (key: string) => boolean
  (key: string): string
}

const IMPACT_STAT_KEYS = [
  {
    value: 'sections.impact.stats.deploymentsValue',
    label: 'sections.impact.stats.deployments',
    hint: 'sidebar.impact.deployments',
  },
  {
    value: 'sections.impact.stats.valueValue',
    label: 'sections.impact.stats.value',
    hint: 'sidebar.impact.value',
  },
  {
    value: 'sections.impact.stats.benefitingValue',
    label: 'sections.impact.stats.benefiting',
    hint: 'sidebar.impact.benefiting',
  },
  {
    value: 'sections.impact.stats.countriesValue',
    label: 'sections.impact.stats.countries',
    hint: 'sidebar.impact.countries',
  },
] as const

export function getAboutPublisherImpactStats(t: MessageApi): AboutPublisherImpactStat[] {
  const stats: AboutPublisherImpactStat[] = []
  for (const keys of IMPACT_STAT_KEYS) {
    if (!t.has(keys.value)) continue
    const value = t(keys.value).trim()
    if (!value) continue
    stats.push({
      value,
      label: t(keys.label),
      hint: t.has(keys.hint) ? t(keys.hint) : '',
    })
  }
  return stats
}
