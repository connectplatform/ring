import type { MoodPlaylist } from './schemas'

/**
 * A playlist appears on the public profile and public player when it is
 * public and the owner set "Show list on my page" to Yes.
 * Documents saved before that toggle have no `showOnPage` — those public
 * playlists stay listed until the owner saves an explicit No.
 */
export function playlistListedOnProfile(
  playlist: Pick<MoodPlaylist, 'visibility' | 'showOnPage'>,
): boolean {
  if (playlist.visibility !== 'public') return false
  if (typeof playlist.showOnPage === 'boolean') return playlist.showOnPage
  return true
}
