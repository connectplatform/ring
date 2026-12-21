/** Client-safe field patch the vendor draft assistant writes into the unsaved product form. */
export type VendorDraftPatch = {
  name?: string
  description?: string
  longDescription?: string
  price?: string
  category?: string
}
