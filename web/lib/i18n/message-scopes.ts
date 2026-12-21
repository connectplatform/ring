import 'server-only'

export {
  MESSAGE_SCOPES,
  getLocaleFileIdsForScope,
  isMessageScope,
  isPrivateMessageScope,
  isPublicDirectoryPath,
  resolveMessageScope,
  scopeCovers,
  scopesCover,
  type LocaleFileId,
  type MessageScope,
} from '@/lib/i18n/message-scope-resolver'
