import { classRoomName, conversationRoomName, groupRoomName } from '@/features/calls/livekit/room-name'

describe('conversation and class room names', () => {
  it('prefixes a conversation id', () => {
    expect(conversationRoomName('abcd1234-ef')).toBe('conv-abcd1234-ef')
    expect(groupRoomName('abcd1234-ef')).toBe('conv-abcd1234-ef')
  })

  it('prefixes a class id', () => {
    expect(classRoomName('classid-1')).toBe('class-classid-1')
  })

  it('rejects ids that are not room-safe', () => {
    expect(() => conversationRoomName('short')).toThrow('Invalid conversation id')
    expect(() => classRoomName('has space!!')).toThrow('Invalid conversation id')
  })
})
