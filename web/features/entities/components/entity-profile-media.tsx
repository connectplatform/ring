'use client'

import { useEffect, useState } from 'react'

function CoverFallback() {
  return (
    <div
      className="absolute inset-0 bg-[color-mix(in_oklch,var(--davinci-beam)_16%,var(--card))]"
      aria-hidden
    >
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,color-mix(in_oklch,var(--davinci-beam)_28%,transparent),transparent_58%)]" />
    </div>
  )
}

/** Shared 1200:630 cover and overlapping round logo for directory cards and the detail hero. */
export function EntityProfileMedia({
  cover,
  coverOriginal,
  logo,
  initial,
  typeLabel,
  membersOnlyLabel,
}: {
  cover: string
  coverOriginal: string
  logo: string
  initial: string
  typeLabel?: string
  membersOnlyLabel?: string
}) {
  const [coverFailed, setCoverFailed] = useState(false)
  const [coverSrc, setCoverSrc] = useState(cover)
  const [logoFailed, setLogoFailed] = useState(false)

  useEffect(() => {
    setCoverSrc(cover)
    setCoverFailed(false)
    setLogoFailed(false)
  }, [cover, logo])

  const showCover = Boolean(coverSrc) && !coverFailed
  const showLogo = Boolean(logo) && !logoFailed

  return (
    <div className="relative">
      <div className="relative aspect-[1200/630] overflow-hidden rounded-t-2xl bg-muted">
        {showCover ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={coverSrc}
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
            onError={() => {
              if (coverOriginal && coverSrc !== coverOriginal) {
                setCoverSrc(coverOriginal)
                return
              }
              setCoverFailed(true)
            }}
          />
        ) : (
          <CoverFallback />
        )}
        {membersOnlyLabel ? (
          <span className="absolute left-3 top-3 z-10 rounded-full bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground shadow-sm">
            {membersOnlyLabel}
          </span>
        ) : null}
        {typeLabel ? (
          <span className="absolute right-3 top-3 z-10 max-w-[58%] truncate rounded-full bg-background/95 px-3 py-1 text-xs font-medium text-foreground shadow-sm">
            {typeLabel}
          </span>
        ) : null}
      </div>
      <div className="absolute bottom-0 left-5 z-10 translate-y-1/2">
        <div className="flex h-32 w-32 items-center justify-center overflow-hidden rounded-full border-4 border-card bg-primary text-primary-foreground shadow-md">
          {showLogo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={logo}
              alt=""
              className="h-full w-full object-cover"
              onError={() => setLogoFailed(true)}
            />
          ) : (
            <span className="text-5xl font-semibold leading-none" aria-hidden>
              {initial}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
