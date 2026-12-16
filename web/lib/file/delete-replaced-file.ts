import 'server-only'

import { file } from '@/lib/file'

/**
 * Delete the previous Ring file after a new photo URL is stored.
 * No-ops when the URL is unchanged, empty, or not an http(s) file URL.
 * A failed delete is logged and does not undo the saved photo.
 */
export async function deleteReplacedFileUrl(
  previousUrl: string | null | undefined,
  nextUrl: string | null | undefined,
): Promise<void> {
  const previous = previousUrl?.trim() || ''
  const next = nextUrl?.trim() || ''
  if (!previous || previous === next || !/^https?:\/\//i.test(previous)) return
  // Google and other remote avatars are not RingFileBase objects.
  if (!previous.split('?')[0].includes('/files/')) return
  try {
    const result = await file().delete(previous)
    if (!result.success) {
      console.warn('Previous photo file was not deleted', result.error)
    }
  } catch (error) {
    console.warn('Previous photo file was not deleted', error)
  }
}
