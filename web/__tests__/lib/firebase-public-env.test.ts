import { readFirebaseWebConfig } from '@/lib/firebase-public-env'

describe('readFirebaseWebConfig', () => {
  const full = {
    apiKey: 'k-real',
    authDomain: 'clone.firebaseapp.com',
    projectId: 'clone-project',
    storageBucket: 'clone.firebasestorage.app',
    messagingSenderId: '123',
    appId: '1:123:web:abc',
    measurementId: 'G-CLONE',
  }

  it('returns the clone config when required fields are present', () => {
    expect(readFirebaseWebConfig(full)).toEqual(full)
  })

  it('omits optional fields that are empty or placeholders', () => {
    const cfg = readFirebaseWebConfig({ ...full, measurementId: '', storageBucket: 'your_bucket' })
    expect(cfg).not.toBeNull()
    expect(cfg).not.toHaveProperty('measurementId')
    expect(cfg).not.toHaveProperty('storageBucket')
  })

  it.each(['apiKey', 'projectId', 'appId', 'messagingSenderId'] as const)(
    'returns null (no fallback project) when %s is missing',
    (field) => {
      expect(readFirebaseWebConfig({ ...full, [field]: undefined })).toBeNull()
      expect(readFirebaseWebConfig({ ...full, [field]: '  ' })).toBeNull()
      expect(readFirebaseWebConfig({ ...full, [field]: 'your_value' })).toBeNull()
    },
  )

  it('returns null for an empty source', () => {
    expect(readFirebaseWebConfig({})).toBeNull()
  })
})
