import Link from 'next/link'
import { Music2 } from 'lucide-react'
import { davinciGlassSurface } from '@/lib/ui/davinci'
import { cn } from '@/lib/utils'
import { ROUTES } from '@/constants/routes'
import type { Locale } from '@/i18n/shared'
import type { MoodPlaylist } from '@/features/mood-player/schemas'

type PublicProfilePlaylistsProps = {
  playlists: MoodPlaylist[]
  username: string
  locale: Locale
  title: string
  songCountLabel: (count: number) => string
}

export function PublicProfilePlaylists({
  playlists,
  username,
  locale,
  title,
  songCountLabel,
}: PublicProfilePlaylistsProps) {
  if (playlists.length === 0) return null

  return (
    <section className={cn(davinciGlassSurface, 'mt-8 p-4 sm:p-5')}>
      <h2 className="text-lg font-semibold">{title}</h2>
      <ul className="mt-3 space-y-2">
        {playlists.map((playlist) => {
          const href = `${ROUTES.PUBLIC_PROFILE_PLAYER(username, locale)}?p=${encodeURIComponent(playlist.id)}`
          const count = playlist.songs?.length ?? 0
          return (
            <li key={playlist.id}>
              <Link
                href={href}
                className="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-white/5"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Music2 className="h-4 w-4 shrink-0 text-[var(--davinci-beam)]" aria-hidden />
                  <span className="truncate font-medium">{playlist.title}</span>
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {songCountLabel(count)}
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
