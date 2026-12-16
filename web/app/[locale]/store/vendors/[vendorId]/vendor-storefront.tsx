'use client'

/**
 * Vendor Storefront - Public Page
 * 
 * Public-facing vendor page showing branding, vendor stats, and products.
 * Features:
 * - Vendor header (cover image, avatar, trust badge, stats)
 * - Tabs for Products, About, Reviews, Contact
 * - Product grid display
 * - Vendor branding and theming
 * - "Powered by" localized platform footer
 * 
 * Tech: React 19 + Next 16 + Ring Platform Theme
 */

import React, { useState, useTransition } from 'react'
import Image from 'next/image'
import { useTranslations } from 'next-intl'
import {
  Store,
  Star,
  TrendingUp,
  Calendar,
  Award,
  Heart,
  MessageCircle
} from 'lucide-react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar' // TODO: vendor avatar
import { cn } from '@/lib/utils'
import { useStore } from '@/features/store/context'
import { isStorePromoCodeActive, type StorePromoCode, type VendorFreeShippingPromotion } from '@/features/store/types/promotions'

interface VendorStorefrontProps {
  locale: string
  vendorEntity: any // TODO: Type vendorEntity properly
  products: any[]   // TODO: Type products properly
  freeShipping?: VendorFreeShippingPromotion
  promoCodes?: StorePromoCode[]
}

export default function VendorStorefront({ locale, vendorEntity, products, freeShipping, promoCodes = [] }: VendorStorefrontProps) {
  const t = useTranslations('vendor.storefront')
  const tConfig = useTranslations('config')
  const { setAppliedPromoCode } = useStore()
  const activeCodes = promoCodes.filter((code) => isStorePromoCodeActive(code))
  const showBanner = freeShipping?.mode === 'always' || freeShipping?.mode === 'conditional' || activeCodes.length > 0

  // Non-blocking tab transitions (React 19)
  const [isPending, startTransition] = useTransition()

  // 'products' tab is active by default
  const [activeTab, setActiveTab] = useState('products')

  // Vendor info logic with fallbacks for missing data
  const vendorName = vendorEntity.name || 'Vendor Store'
  const vendorDescription = vendorEntity.description || ''
  const vendorLogo = vendorEntity.storeLogo || '/placeholder-vendor.jpg'
  const vendorTier = vendorEntity.vendorTier || 'NEW'
  const vendorRating = vendorEntity.vendorRating || 0
  const vendorSales = vendorEntity.vendorTotalSales || 0
  const memberSince = new Date(vendorEntity.createdAt || Date.now()).getFullYear()
  const categories = vendorEntity.storeCategories || [] // array of string (category names)

  // Map vendor tier keys to Tailwind color classes
  const tierColors = {
    NEW: 'bg-amber-500/20 text-amber-700 border-amber-500/30',
    BRONZE: 'bg-orange-500/20 text-orange-700 border-orange-500/30',
    SILVER: 'bg-gray-400/20 text-gray-700 border-gray-400/30',
    GOLD: 'bg-yellow-500/20 text-yellow-700 border-yellow-500/30',
    PREMIUM: 'bg-emerald-500/20 text-emerald-700 border-emerald-500/30'
  }

  // TODO: Consider extracting logic-heavy blocks (like vendor header and product grid) into their own components for clarity and to leverage React 19's improved streaming/async capabilities.

  return (
    <div className="min-h-screen bg-background">
      {/* === Header Section: Vendor Hero === */}
      <div className="relative h-64 bg-gradient-to-br from-emerald-500/20 via-green-500/20 to-lime-500/20 border-b">
        {/* Faint gradient background for cover */}
        <div className="absolute inset-0 bg-gradient-to-br from-emerald-600 to-lime-600 opacity-30" />
        
        {/* Overlay containing vendor avatar, info, and actions */}
        <div className="absolute bottom-0 left-0 right-0 pb-6">
          <div className="container mx-auto px-4">
            <div className="flex items-end gap-6">
              {/* === Vendor Avatar + Trust Badge === */}
              <div className="relative">
                {/* Avatar Circle with fallback initials */}
                <div className="w-32 h-32 rounded-full border-4 border-background shadow-2xl overflow-hidden bg-gradient-to-br from-emerald-600 to-lime-600 flex items-center justify-center text-white text-3xl font-bold">
                  {vendorLogo ? (
                    // Logo image
                    <Image src={vendorLogo} alt={vendorName} fill className="object-cover" />
                  ) : (
                    // Fallback: First 2 chars of vendor name
                    vendorName.slice(0, 2).toUpperCase()
                  )}
                </div>
                {/* Trust Badge, colored by tier */}
                <div className="absolute -bottom-2 -right-2">
                  <Badge className={cn(
                    "text-xs px-2 py-1",
                    tierColors[vendorTier as keyof typeof tierColors] || tierColors.NEW
                  )}>
                    <Award className="w-3 h-3 mr-1" />
                    {vendorTier}
                  </Badge>
                </div>
              </div>
              
              {/* === Vendor Info and Stats === */}
              <div className="flex-1 pb-2">
                <h1 className="text-3xl font-bold text-foreground mb-2">{vendorName}</h1>
                <p className="text-muted-foreground max-w-2xl">{vendorDescription}</p>
                <div className="flex items-center gap-6 mt-3 text-sm">
                  {/* Rating */}
                  <div className="flex items-center gap-1.5">
                    <Star className="w-4 h-4 text-amber-500 fill-amber-500" />
                    <span className="font-medium">{vendorRating.toFixed(1)}</span>
                    <span className="text-muted-foreground">{t('rating')}</span>
                  </div>
                  {/* Total Sales */}
                  <div className="flex items-center gap-1.5">
                    <TrendingUp className="w-4 h-4 text-emerald-600" />
                    <span className="font-medium">{vendorSales}</span>
                    <span className="text-muted-foreground">{t('totalSales')}</span>
                  </div>
                  {/* Member Since */}
                  <div className="flex items-center gap-1.5">
                    <Calendar className="w-4 h-4 text-muted-foreground" />
                    <span className="text-muted-foreground">
                      {t('memberSince')} {memberSince}
                    </span>
                  </div>
                </div>
              </div>
              
              {/* === Follow and Message Actions === */}
              <div className="flex items-center gap-3 pb-2">
                {/* Follow Vendor */}
                <Button className="bg-emerald-600 hover:bg-emerald-700">
                  <Heart className="w-4 h-4 mr-2" />
                  {t('followVendor')}
                </Button>
                {/* Message Vendor */}
                <Button variant="outline">
                  <MessageCircle className="w-4 h-4 mr-2" />
                  {t('messageVendor')}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {showBanner ? (
        <div className="border-b bg-muted/40">
          <div className="container mx-auto flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
            {freeShipping?.mode === 'always' ? <span className="font-medium">{t('promo.alwaysFree')}</span> : null}
            {freeShipping?.mode === 'conditional' ? (
              <span className="font-medium">{t('promo.freeOver', { amount: freeShipping.minOrderAmount ?? 0 })}</span>
            ) : null}
            {activeCodes.map((code) => (
              <button
                key={code.id || code.code}
                type="button"
                className="rounded-full border border-border bg-background px-3 py-1 text-xs font-semibold"
                onClick={() => setAppliedPromoCode(code.code)}
              >
                {code.code} · {t('promo.apply')}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {/* === Main Tabs Content === */}
      <div className="container mx-auto px-0 py-0">
        {/* TODO: Consider using React 19 <Tab> components with async streaming for heavy content */}
        <Tabs
          value={activeTab}
          onValueChange={(value) => startTransition(() => setActiveTab(value))}
          className="space-y-6"
        >
          {/* === Tab Navigation === */}
          <TabsList className="bg-muted">
            <TabsTrigger value="products">{t('tabs.products')}</TabsTrigger>
            <TabsTrigger value="about">{t('tabs.about')}</TabsTrigger>
            <TabsTrigger value="reviews">{t('tabs.reviews')}</TabsTrigger>
            <TabsTrigger value="contact">{t('tabs.contact')}</TabsTrigger>
          </TabsList>

          {/* === Products Tab Content === */}
          <TabsContent value="products" className="space-y-6">
            {products.length === 0 ? (
              // No products state
              <Card>
                <CardContent className="flex flex-col items-center justify-center py-16">
                  <Store className="w-16 h-16 text-muted-foreground mb-4" />
                  <p className="text-lg text-muted-foreground">{t('emptyProducts')}</p>
                </CardContent>
              </Card>
            ) : (
              // Products grid (desktop: 3 or 4 columns)
              <div className="grid md:grid-cols-3 lg:grid-cols-4 gap-6">
                {products.map(product => (
                  <Card key={product.id} className="overflow-hidden hover:shadow-xl transition-all">
                    <div className="relative aspect-square bg-muted">
                      <Image
                        src={product.images?.[0] || '/placeholder-product.jpg'}
                        alt={product.name}
                        fill
                        className="object-cover"
                      />
                    </div>
                    <CardContent className="p-4">
                      <h3 className="font-semibold text-sm line-clamp-2 mb-2">{product.name}</h3>
                      <div className="flex items-center justify-between">
                        {/* TODO: Localize pricing per currency/locale */}
                        <p className="font-bold text-emerald-600">
                          {product.price.toFixed(2)} {product.currency}
                        </p>
                        {/* TODO: Add handler for add-to-cart with optimistic update/state */}
                        <Button size="sm">{t('addToCart')}</Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>

          {/* === About Tab Content === */}
          <TabsContent value="about">
            <Card>
              <CardContent className="pt-6 space-y-6">
                {/* Vendor story/description */}
                <div>
                  <h3 className="font-semibold text-lg mb-3">{t('about.story')}</h3>
                  <p className="text-muted-foreground">{vendorDescription}</p>
                </div>
                {/* Categories list (if any) */}
                {categories.length > 0 && (
                  <div>
                    <h3 className="font-semibold text-lg mb-3">{t('about.categories')}</h3>
                    <div className="flex flex-wrap gap-2">
                      {categories.map((cat: string) => (
                        <Badge key={cat} variant="secondary">{cat}</Badge>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* === Reviews Tab Content === */}
          <TabsContent value="reviews">
            <Card>
              <CardContent className="pt-6">
                {/* TODO: Implement fetching and streaming of reviews (React 19 Suspense boundary) */}
                <p className="text-center text-muted-foreground py-8">
                  {t('reviewsEmpty')}
                </p>
              </CardContent>
            </Card>
          </TabsContent>

          {/* === Contact Tab Content === */}
          <TabsContent value="contact">
            <Card>
              <CardContent className="pt-6">
                {/* TODO: Render vendor contact info if available */}
                <p className="text-center text-muted-foreground py-8">
                  Contact information will be displayed here.
                </p>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>

      {/* === Footer with Platform Branding === */}
      <footer className="border-t py-8 mt-16">
        <div className="container mx-auto px-4 text-center text-sm text-muted-foreground">
          <p>
            {t('poweredBy')} <span className="font-semibold text-emerald-600">{tConfig('platform.name')}</span>
          </p>
        </div>
      </footer>
    </div>
  )
}
