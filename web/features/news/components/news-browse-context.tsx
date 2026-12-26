'use client'

import React, { createContext, useContext, useMemo, useState } from 'react'
import type { NewsFilters } from '@/features/news/types'

export type NewsBrowseCategory = {
  id: string
  name: string
  icon?: string
  slug?: string
}

export type NewsBrowseContextValue = {
  filters: NewsFilters
  setFilters: React.Dispatch<React.SetStateAction<NewsFilters>>
  searchTerm: string
  setSearchTerm: React.Dispatch<React.SetStateAction<string>>
  categories: NewsBrowseCategory[]
  lockedCategory?: string
  browseTitle: string
  filtersOpen: boolean
  setFiltersOpen: React.Dispatch<React.SetStateAction<boolean>>
}

const NewsBrowseContext = createContext<NewsBrowseContextValue | null>(null)

export function NewsBrowseProvider({
  children,
  categories,
  lockedCategory,
  browseTitle,
  limit = 12,
}: {
  children: React.ReactNode
  categories: NewsBrowseCategory[]
  lockedCategory?: string
  browseTitle: string
  limit?: number
}) {
  const [filters, setFilters] = useState<NewsFilters>({
    status: 'published',
    limit,
    sortBy: 'publishedAt',
    sortOrder: 'desc',
    category: lockedCategory,
  })
  const [searchTerm, setSearchTerm] = useState('')
  const [filtersOpen, setFiltersOpen] = useState(false)

  const value = useMemo(
    () => ({
      filters,
      setFilters,
      searchTerm,
      setSearchTerm,
      categories,
      lockedCategory,
      browseTitle,
      filtersOpen,
      setFiltersOpen,
    }),
    [filters, searchTerm, categories, lockedCategory, browseTitle, filtersOpen],
  )

  return <NewsBrowseContext.Provider value={value}>{children}</NewsBrowseContext.Provider>
}

export function useNewsBrowse(): NewsBrowseContextValue {
  const value = useContext(NewsBrowseContext)
  if (!value) {
    throw new Error('useNewsBrowse must be used within NewsBrowseProvider')
  }
  return value
}

export function useOptionalNewsBrowse(): NewsBrowseContextValue | null {
  return useContext(NewsBrowseContext)
}
