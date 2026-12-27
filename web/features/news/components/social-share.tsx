'use client'

import React from 'react'
import { Button } from '@/components/ui/button'
import { Send, Copy } from 'lucide-react'
import { TwitterIcon } from '@/components/ui/icons/twitter-icon'
import { FacebookIcon } from '@/components/ui/icons/facebook-icon'
import { LinkedinIcon } from '@/components/ui/icons/linkedin-icon'

import { useToast } from '@/hooks/use-toast'

/**
 * Which share networks the current user has activated (linked) in their
 * communication channels. Computed server-side from the user document:
 * - telegram: `communication.telegramId` present (verified link SSOT)
 * - x: `socialMedia.twitter` handle present
 * - linkedin: `socialMedia.linkedin` profile present
 * Unlisted networks are hidden; "copy link" is always available.
 */
export interface SocialShareChannels {
  telegram?: boolean
  x?: boolean
  linkedin?: boolean
  facebook?: boolean
}

interface SocialShareProps {
  title: string
  url: string
  description?: string
  hashtags?: string[]
  /** Linked communication channels; omit to show all networks (legacy callers). */
  channels?: SocialShareChannels
  className?: string
}

export function SocialShare({ title, url, description, hashtags = [], channels, className = '' }: SocialShareProps) {
  const { toast } = useToast()

  const encodedTitle = encodeURIComponent(title)
  const encodedUrl = encodeURIComponent(url)
  const encodedDescription = encodeURIComponent(description || '')
  const encodedHashtags = hashtags.map(tag => encodeURIComponent(tag)).join(',')

  const shareLinks = {
    twitter: `https://twitter.com/intent/tweet?text=${encodedTitle}&url=${encodedUrl}&hashtags=${encodedHashtags}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
    linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`,
    telegram: `https://t.me/share/url?url=${encodedUrl}&text=${encodedTitle}`
  }

  // Gated network list: only channels activated in the user's communication
  // settings. Legacy callers without `channels` keep the full set.
  const networkButtons = [
    { key: 'x' as const, icon: TwitterIcon, sr: 'Share on X', enabled: channels ? channels.x === true : true },
    { key: 'facebook' as const, icon: FacebookIcon, sr: 'Share on Facebook', enabled: channels ? channels.facebook === true : true },
    { key: 'linkedin' as const, icon: LinkedinIcon, sr: 'Share on LinkedIn', enabled: channels ? channels.linkedin === true : true },
    { key: 'telegram' as const, icon: Send, sr: 'Share on Telegram', enabled: channels ? channels.telegram === true : true },
  ].filter((network) => network.enabled)

  const copyToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(url)
      toast({
        title: "Link copied!",
        description: "Article link has been copied to your clipboard.",
      })
    } catch (err) {
      toast({
        title: "Failed to copy",
        description: "Please copy the URL manually.",
        variant: "destructive"
      })
    }
  }

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      {networkButtons.length > 0 && (
        <span className="text-sm font-medium text-muted-foreground mr-2">Share:</span>
      )}

      {networkButtons.map((network) => (
        <Button
          key={network.key}
          variant="outline"
          size="sm"
          onClick={() => window.open(shareLinks[network.key], '_blank', 'width=600,height=400')}
          className="hover:bg-blue-50 hover:border-blue-200"
        >
          <network.icon className="h-4 w-4 text-blue-500" />
          <span className="sr-only">{network.sr}</span>
        </Button>
      ))}

      <Button
        variant="outline"
        size="sm"
        onClick={copyToClipboard}
        className="hover:bg-gray-50 hover:border-gray-200"
      >
        <Copy className="h-4 w-4 text-gray-600" />
        <span className="sr-only">Copy link</span>
      </Button>
    </div>
  )
}
