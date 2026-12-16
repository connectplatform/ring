'use client'

import { useActionState, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createMoodPlaylistAction, type MoodPlayerActionState } from '@/app/_actions/mood-player'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Loader2 } from 'lucide-react'
import { PlaylistVisibilityFields } from '@/features/mood-player/components/playlist-visibility-fields'
import type { MoodPlaylist } from '@/features/mood-player/schemas'
import { ROUTES } from '@/constants/routes'
import { useLocale } from 'next-intl'

type NewPlaylistFormProps = {
  /** When set, navigate here with ?p=id instead of legacy edit URL */
  redirectBase?: string
  onCreated?: (playlistId: string) => void
  /** Hide outer page title when embedded in shell */
  embedded?: boolean
}

export function NewPlaylistForm({
  redirectBase,
  onCreated,
  embedded = false,
}: NewPlaylistFormProps) {
  const locale = useLocale()
  const router = useRouter()
  const [visibility, setVisibility] = useState<MoodPlaylist['visibility']>('private')
  const [showOnPage, setShowOnPage] = useState(false)
  const [state, action, pending] = useActionState(
    createMoodPlaylistAction,
    null as MoodPlayerActionState | null
  )

  useEffect(() => {
    if (!state?.success || !state.playlistId) return
    if (onCreated) {
      onCreated(state.playlistId)
      return
    }
    if (redirectBase) {
      router.push(`${redirectBase}?p=${encodeURIComponent(state.playlistId)}`)
      return
    }
    router.push(ROUTES.PROFILE_SONGS_EDIT(state.playlistId, locale as 'en'))
  }, [state, router, locale, redirectBase, onCreated])

  return (
    <form action={action} className={embedded ? 'space-y-4' : 'mx-auto max-w-lg space-y-4 px-4 py-10'}>
      {!embedded ? <h1 className="text-2xl font-semibold">New mood playlist</h1> : null}
      {state?.error ? <p className="text-sm text-destructive">{state.error}</p> : null}
      <div className="space-y-2">
        <Label htmlFor="title">Title</Label>
        <Input id="title" name="title" required placeholder="Healing songs" />
      </div>
      <div className="space-y-2">
        <Label htmlFor="description">Description</Label>
        <Textarea id="description" name="description" rows={3} />
      </div>
      <PlaylistVisibilityFields
        visibility={visibility}
        onVisibilityChange={setVisibility}
        showOnPage={showOnPage}
        onShowOnPageChange={setShowOnPage}
      />
      <input type="hidden" name="visibility" value={visibility} />
      <input
        type="hidden"
        name="showOnPage"
        value={visibility === 'public' && showOnPage ? 'true' : 'false'}
      />
      <input
        type="hidden"
        name="isPrimary"
        value={visibility === 'public' && showOnPage ? 'true' : 'false'}
      />
      <Button type="submit" disabled={pending}>
        {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        Create
      </Button>
    </form>
  )
}
