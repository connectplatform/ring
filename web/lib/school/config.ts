export type SchoolConfig = {
  enabled: boolean
  allowEntityAdminAuthors: boolean
  defaultPassPercent: number
}

/** Defaults match the evolvement pack. A pack no longer has to shadow this file. */
export function getSchoolConfig(): SchoolConfig {
  return {
    enabled: true,
    allowEntityAdminAuthors: true,
    defaultPassPercent: 70,
  }
}
