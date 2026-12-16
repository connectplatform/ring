'use client'

import type { ReactNode } from 'react'
import RingRightRailLayout from '@/components/layout/ring-right-rail-layout'
import { cn } from '@/lib/utils'

export const INSET = 'px-4 sm:px-5 lg:px-6'
export const BAND_Y = 'py-12 sm:py-14 lg:py-16'

export function SchoolShell({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <RingRightRailLayout
      showRightRail={false}
      flushCenterPane
      contentClassName={cn('pb-24 lg:pb-8', className)}
    >
      {children}
    </RingRightRailLayout>
  )
}
