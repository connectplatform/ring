'use client'

import { apiClient, ApiClientError } from '@/lib/api-client'
import type { CallMedia } from '@/features/calls/lib/call-types'

export type CallRoomJoin = {
  token: string
  url: string
  room: string
  media: CallMedia
  /** Class students publish a camera only. Conversation members publish. */
  canPublish: boolean
  role: 'teacher' | 'student' | 'member'
  publishAudio: boolean
  publishVideo: boolean
}

type RoomPayload = {
  token: string
  url: string
  room: string
  canPublish?: boolean
  role?: 'teacher' | 'student' | 'member'
  publishAudio?: boolean
  publishVideo?: boolean
}

async function postRoom(
  body: { conversationId: string } | { classId: string },
  media: CallMedia,
): Promise<CallRoomJoin | null> {
  try {
    const res = await apiClient.post<RoomPayload>('/api/calls/rooms', body)
    if (!res.data?.token || !res.data.url || !res.data.room) return null
    return {
      token: res.data.token,
      url: res.data.url,
      room: res.data.room,
      media,
      canPublish: res.data.canPublish !== false,
      role: res.data.role ?? 'member',
      publishAudio: res.data.publishAudio !== false,
      publishVideo: res.data.publishVideo !== false,
    }
  } catch (error) {
    if (error instanceof ApiClientError && error.statusCode === 503) return null
    throw error
  }
}

/** Null means LiveKit is not configured. The caller keeps the 1:1 peer connection. */
export function requestConversationRoom(
  conversationId: string,
  media: CallMedia,
): Promise<CallRoomJoin | null> {
  return postRoom({ conversationId }, media)
}

export function requestClassRoom(classId: string): Promise<CallRoomJoin | null> {
  return postRoom({ classId }, 'video')
}
