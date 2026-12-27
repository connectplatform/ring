/**
 * Shared news-category display config (badge gradient + icon).
 * SSOT for the article header category button and the
 * category-selector FsModal so both render identical pills.
 */
export const newsCategoryDisplay: Record<
  string,
  { gradient: string; bgLight: string; bgDark: string; icon: string; glow: string }
> = {
  'platform-updates': {
    gradient: 'from-blue-500 via-blue-600 to-indigo-600',
    bgLight: 'bg-blue-50',
    bgDark: 'dark:bg-blue-950/30',
    icon: '🚀',
    glow: 'shadow-blue-500/20',
  },
  'partnerships': {
    gradient: 'from-emerald-500 via-green-500 to-teal-500',
    bgLight: 'bg-emerald-50',
    bgDark: 'dark:bg-emerald-950/30',
    icon: '🤝',
    glow: 'shadow-emerald-500/20',
  },
  'community': {
    gradient: 'from-purple-500 via-violet-500 to-fuchsia-500',
    bgLight: 'bg-purple-50',
    bgDark: 'dark:bg-purple-950/30',
    icon: '👥',
    glow: 'shadow-purple-500/20',
  },
  'industry-news': {
    gradient: 'from-orange-500 via-amber-500 to-yellow-500',
    bgLight: 'bg-orange-50',
    bgDark: 'dark:bg-orange-950/30',
    icon: '📰',
    glow: 'shadow-orange-500/20',
  },
  'events': {
    gradient: 'from-pink-500 via-rose-500 to-red-500',
    bgLight: 'bg-pink-50',
    bgDark: 'dark:bg-pink-950/30',
    icon: '🎉',
    glow: 'shadow-pink-500/20',
  },
  'announcements': {
    gradient: 'from-yellow-500 via-amber-500 to-orange-500',
    bgLight: 'bg-yellow-50',
    bgDark: 'dark:bg-yellow-950/30',
    icon: '📢',
    glow: 'shadow-yellow-500/20',
  },
  'press-releases': {
    gradient: 'from-indigo-500 via-blue-500 to-cyan-500',
    bgLight: 'bg-indigo-50',
    bgDark: 'dark:bg-indigo-950/30',
    icon: '📋',
    glow: 'shadow-indigo-500/20',
  },
  'tutorials': {
    gradient: 'from-teal-500 via-cyan-500 to-sky-500',
    bgLight: 'bg-teal-50',
    bgDark: 'dark:bg-teal-950/30',
    icon: '📚',
    glow: 'shadow-teal-500/20',
  },
  'blogs': {
    gradient: 'from-sky-500 via-blue-500 to-indigo-500',
    bgLight: 'bg-sky-50',
    bgDark: 'dark:bg-sky-950/30',
    icon: '✍️',
    glow: 'shadow-sky-500/20',
  },
  'security': {
    gradient: 'from-slate-500 via-gray-600 to-zinc-600',
    bgLight: 'bg-slate-50',
    bgDark: 'dark:bg-slate-950/30',
    icon: '🛡️',
    glow: 'shadow-slate-500/20',
  },
  'other': {
    gradient: 'from-gray-500 via-slate-500 to-zinc-500',
    bgLight: 'bg-gray-50',
    bgDark: 'dark:bg-gray-950/30',
    icon: '📄',
    glow: 'shadow-gray-500/20',
  },
}

export function getNewsCategoryDisplay(category: string) {
  return newsCategoryDisplay[category] ?? newsCategoryDisplay.other
}

export function formatNewsCategoryName(category: string): string {
  return category.replace('-', ' ').replace(/\b\w/g, (l) => l.toUpperCase())
}
