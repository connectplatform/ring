const ROOM_ID = /^[A-Za-z0-9_-]{8,128}$/

function roomId(id: string): string {
  if (!ROOM_ID.test(id)) {
    throw new Error('Invalid conversation id')
  }
  return id
}

/** One LiveKit room per conversation, direct or group. */
export function conversationRoomName(conversationId: string): string {
  return `conv-${roomId(conversationId)}`
}

/** Classroom room. Office hours stay on the conversation room. */
export function classRoomName(classId: string): string {
  return `class-${roomId(classId)}`
}

/** @deprecated Use conversationRoomName. Kept so existing tests and imports stay valid. */
export function groupRoomName(conversationId: string): string {
  return conversationRoomName(conversationId)
}
