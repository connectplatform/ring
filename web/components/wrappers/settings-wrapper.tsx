'use client'

import React from 'react'
import RingRightRailLayout from '@/components/layout/ring-right-rail-layout'
import { DavinciCenterPane } from '@/components/layout/davinci-center-pane'

interface SettingsWrapperProps {
  children: React.ReactNode
}

/** Settings is one scrolling center pane — no section rail. */
export default function SettingsWrapper({ children }: SettingsWrapperProps) {
  return (
    <RingRightRailLayout flushCenterPane showRightRail={false}>
      <DavinciCenterPane>
        {children}
      </DavinciCenterPane>
    </RingRightRailLayout>
  )
}
