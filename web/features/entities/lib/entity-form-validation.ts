/**
 * Shared validation for entity profile fields.
 *
 * Used by both the member edit action (`app/_actions/entities.ts`) and the admin
 * upsert service, so the two forms cannot drift apart.
 */

export interface EntityFieldValidationInput {
  name?: string | null
  type?: string | null
  shortDescription?: string | null
  website?: string | null
  contactEmail?: string | null
  /** `missing` is produced by `submittedEntityLocation` for the member edit flow. */
  locationMissing?: boolean
}

/** Returns a `field → message` map; empty when the input is valid. */
export function validateEntityFields(input: EntityFieldValidationInput): Record<string, string> {
  const fieldErrors: Record<string, string> = {}

  if (!input.name?.trim()) {
    fieldErrors.name = 'Name is required'
  }
  if (!input.type) {
    fieldErrors.type = 'Type is required'
  }
  if (!input.shortDescription?.trim()) {
    fieldErrors.shortDescription = 'Short description is required'
  }
  if (input.locationMissing) {
    fieldErrors.location = 'Location is required'
  }
  if (input.website && !/^https?:\/\/.+/.test(input.website)) {
    fieldErrors.website = 'Website must be a valid URL'
  }
  if (input.contactEmail && !/\S+@\S+\.\S+/.test(input.contactEmail)) {
    fieldErrors.contactEmail = 'Please enter a valid email address'
  }

  return fieldErrors
}
