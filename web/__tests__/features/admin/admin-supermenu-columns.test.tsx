/**
 * @jest-environment jsdom
 */
import React from 'react'
import { render, screen } from '@testing-library/react'
import { AdminSupermenuOverlay } from '@/components/navigation/admin-supermenu'
import { AdminSupermenuProvider, useAdminSupermenuState } from '@/components/navigation/admin-supermenu-context'

jest.mock('next-intl', () => ({
  useLocale: () => 'en',
  useTranslations: () => (key: string) => key,
}))

jest.mock('next-auth/react', () => ({
  useSession: () => ({ data: { user: { role: 'admin' } } }),
}))

jest.mock('@/i18n/routing', () => {
  const React = require('react') as typeof import('react')
  return {
    Link: ({ children, href }: { children: React.ReactNode; href: string }) =>
      React.createElement('a', { href }, children),
    toAppHref: (href: string) => href,
    usePathname: () => '/admin',
  }
})

jest.mock('@/hooks/use-window-search-string', () => ({
  useWindowSearchString: () => '',
}))

jest.mock('@/hooks/use-vendor-status', () => ({
  useVendorStatus: () => ({ hasVendor: false }),
}))

jest.mock('@/components/common/quick-search-filter', () => ({
  QuickSearchFilter: () => React.createElement('input', { 'aria-label': 'filter' }),
}))

jest.mock('@/features/admin/use-admin-supermenu', () => {
  const link = (id: string) => ({
    kind: 'link' as const,
    id,
    label: id,
    href: `/${id}`,
    icon: () => null,
  })
  const many = (prefix: string, count: number) =>
    Array.from({ length: count }, (_, index) => link(`${prefix}${index}`))
  const groups = [
    { id: 'content', title: 'Content', entries: many('c', 4) },
    { id: 'community', title: 'Community', entries: many('m', 12) },
    { id: 'platform', title: 'Platform', entries: many('p', 2) },
  ]
  return {
    useAdminSupermenu: () => ({
      groups,
      dashboardItem: null,
      hasContent: true,
    }),
  }
})

function OpenMenu() {
  const state = useAdminSupermenuState()
  React.useEffect(() => {
    state.setOpen(true)
  }, [state])
  return <AdminSupermenuOverlay />
}

describe('Admin supermenu column pack', () => {
  beforeAll(() => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: (query: string) => ({
        matches: query === '(min-width: 40rem)',
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }),
    })
  })

  it('hugs each section and stacks a short group under the shorter column', () => {
    render(
      <AdminSupermenuProvider>
        <OpenMenu />
      </AdminSupermenuProvider>,
    )

    const content = screen.getByRole('heading', { name: 'Content' }).closest('section')
    const community = screen.getByRole('heading', { name: 'Community' }).closest('section')
    const platform = screen.getByRole('heading', { name: 'Platform' }).closest('section')

    expect(content?.className).toContain('h-fit')
    expect(community?.className).toContain('h-fit')
    expect(content?.parentElement).toBe(platform?.parentElement)
    expect(community?.parentElement).not.toBe(content?.parentElement)
    expect(content?.parentElement?.parentElement?.className).toContain('items-start')
  })
})
