'use client'

/**
 * Product Details Client — server props SSOT (no React.use(fetch) promises).
 */

import { useState, useCallback, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronLeft, Package, Truck, Shield, Heart } from 'lucide-react'
import { WikiMarkdownPreview } from '@/features/wiki/wiki-markdown'
import { useStore } from '@/features/store/context'
import { useStoreHrefs } from '@/features/store/context/store-surface-context'
import { useStorePaymentMethods } from '@/features/store/currency-context'
import type { Locale } from '@/i18n/shared'
import { useProductFavorite } from '@/features/favorites/use-product-favorite'
import { useToast } from '@/hooks/use-toast'
import { useTranslations } from 'next-intl'
import {
  prettifyCategorySlug,
  useStoreCategoryName,
} from '@/lib/store-category-display'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { RingBreadcrumbs } from '@/components/common/ring-breadcrumbs'
import ProductImageGallery from '@/components/store/product-image-gallery'
import ProductVariantSelector from '@/components/store/product-variant-selector'
import AddToCartButton from '@/components/store/add-to-cart-button'
import NicheProductDetailSection from '@/components/store/niche-product-detail-section'
import { nicheSuppressesCart } from '@/features/store/niche/niche-commerce'
import ProductReviews from '@/components/store/product-reviews'
import RelatedProductsCarousel from '@/components/store/related-products-carousel'
import ProductSellerInfoCard from '@/components/store/product-seller-info-card'
import FloatingButtons from '@/components/store/floating-buttons'
import { ShareEarnButton } from '@/features/auth/components/share-earn-widget'
import { clearStoreListPendingBack, readStoreListReturn } from '@/lib/pagination/store-list-return'
import type { StoreProduct } from '@/features/store/types'
import type { ProductReviewView } from '@/features/store/services/product-reviews'
import type { ProductDetailsRailData } from '@/features/store/services/product-details-rail'
import {
  pickGalleryDisplayUrl,
  type GalleryItem,
  type GenerativeGalleryValue,
} from '@/features/generative-media/types'
import { applyProductPromotionToLine, formatPromotionBadge, isPromotionActive } from '@/features/store/types/promotions'
import { cn } from '@/lib/utils'

function calcRatingDistribution(reviews: { rating: number }[]): number[] {
  const stars = [0, 0, 0, 0, 0]
  for (const r of reviews) {
    if (r.rating >= 1 && r.rating <= 5) stars[5 - r.rating]++
  }
  return stars.reverse()
}

function orderGalleryItems(gallery: GenerativeGalleryValue | undefined): GalleryItem[] {
  const enabled = gallery?.items?.filter((item) => item.enabled !== false) || []
  const primary = enabled.find((item) => item.isPrimary)
  const rest = enabled.filter((item) => item.id !== primary?.id)
  return primary ? [primary, ...rest] : enabled
}

function galleryItemToProductImage(item: GalleryItem, productName: string, index: number) {
  const fallback = item.webpUrl || item.originalUrl

  return {
    url:
      pickGalleryDisplayUrl(item, 'mobile') ||
      pickGalleryDisplayUrl(item, 'card') ||
      fallback,
    originalUrl:
      pickGalleryDisplayUrl(item, 'lightbox') ||
      item.originalUrl ||
      fallback,
    thumbnail:
      pickGalleryDisplayUrl(item, 'thumb') ||
      pickGalleryDisplayUrl(item, 'card') ||
      fallback,
    alt: `${productName}${index > 0 ? ` - View ${index + 1}` : ''}`,
  }
}

export type ProductDetailsClientProps = {
  locale: Locale
  id: string
  product: StoreProduct
  reviews: ProductReviewView[]
  averageRating: number
  /** Right-rail data (vendor / category / seller products) — rendered in the center pane. */
  railData: ProductDetailsRailData
  maxShippable?: number
}

export default function ProductDetailsClient({
  locale,
  id,
  product,
  reviews,
  averageRating,
  railData,
  maxShippable,
}: ProductDetailsClientProps) {
  const { addToCart, products, cartItems } = useStore()
  const storeHrefs = useStoreHrefs(locale)
  const { favorited: isFavorite, toggle } = useProductFavorite(id)
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>({})
  const [finalPrice, setFinalPrice] = useState(0)
  const [activeTab, setActiveTab] = useState('overview')

  useEffect(() => {
    const openReviews = () => setActiveTab('reviews')
    window.addEventListener('store:open-product-reviews', openReviews)
    return () => window.removeEventListener('store:open-product-reviews', openReviews)
  }, [])

  const { success } = useToast()
  const t = useTranslations('modules.store')
  const router = useRouter()

  const backToList = useCallback(() => {
    const saved = readStoreListReturn()
    clearStoreListPendingBack()
    if (saved.fromList && window.history.length > 1) {
      router.back()
      return
    }
    router.push(saved.href || storeHrefs.store)
  }, [router, storeHrefs])
  const storeCurrencyContext = useStorePaymentMethods()
  const categoryName = useStoreCategoryName(product.category ?? null)

  const convertPrice = storeCurrencyContext?.convertPrice || ((price: number) => price)
  const formatPrice =
    storeCurrencyContext?.formatPrice || ((price: number) => `${price.toFixed(2)} ₴`)

  const toggleFavorite = () => {
    void toggle().then((saved) => {
      if (saved) success({ title: t('product.addedToFavorites', { name: product.name }) })
    })
  }

  const variants = product.variants && product.variants.length > 0 ? product.variants : []

  const galleryMeta: GenerativeGalleryValue | undefined =
    product.generativeGallery ||
    (product as { data?: { generativeGallery?: GenerativeGalleryValue } }).data
      ?.generativeGallery

  const galleryImages = orderGalleryItems(galleryMeta).map((item, index) =>
    galleryItemToProductImage(item, product.name, index),
  )

  const legacyImages =
    product.images
      ?.filter((url): url is string => Boolean(url))
      .map((url: string, index: number) => {
          const meta = galleryMeta?.items?.find(
            (i) => i.originalUrl === url || i.webpUrl === url,
          )
          const thumb =
            (meta && pickGalleryDisplayUrl(meta, 'thumb')) ||
            meta?.derivatives?.thumb ||
            meta?.webpUrl ||
            url
          const mobile =
            (meta && pickGalleryDisplayUrl(meta, 'mobile')) ||
            meta?.derivatives?.mobile ||
            meta?.webpUrl ||
            url
          const lightbox =
            (meta && pickGalleryDisplayUrl(meta, 'lightbox')) ||
            meta?.originalUrl ||
            url
          return {
            url: mobile,
            originalUrl: lightbox,
            thumbnail: thumb,
            alt: `${product.name}${index > 0 ? ` - View ${index + 1}` : ''}`,
          }
        }) || []

  const productImages =
    galleryImages.length > 0
      ? galleryImages
      : legacyImages.length > 0
        ? legacyImages
        : [{ url: '/placeholder-product.svg', alt: product.name || 'Product' }]

  const handleAddToCart = useCallback(
    async (quantity: number) => {
      const current = cartItems.find((item) => item.product.id === product.id)?.quantity ?? 0
      const next = quantity > 1 ? quantity : current + 1
      const result = await addToCart(product, { next })
      if (!result.ok) {
        success({
          title: t('fulfillment.oneWarehouse'),
          description: result.max != null ? t('fulfillment.shortfall', { max: result.max }) : undefined,
        })
        return
      }
      success({
        title: t('product.addedToCart', { name: product.name }),
        description: t('quantityCount', { count: next }),
      })
    },
    [product, addToCart, success, t, cartItems],
  )

  const handleVariantChange = useCallback(
    (variantsMap: Record<string, string>, price: string | number) => {
      setSelectedVariants(variantsMap)
      setFinalPrice(typeof price === 'string' ? parseFloat(price) : price)
    },
    [],
  )

  const handleQuickAdd = useCallback(
    async (productId: string) => {
      const productToAdd = products.find((p) => p.id === productId)
      if (productToAdd) {
        const result = await addToCart(productToAdd)
        if (!result.ok) {
          success({
            title: t('fulfillment.oneWarehouse'),
            description: result.max != null ? t('fulfillment.shortfall', { max: result.max }) : undefined,
          })
          return
        }
        success({ title: t('product.addedToCart', { name: productToAdd.name }) })
      }
    },
    [products, addToCart, success, t],
  )

  const breadcrumbItems = [
    { label: t('title', { defaultValue: 'Store' }), href: storeHrefs.store },
    ...(product.category
      ? [
          {
            label: categoryName ?? prettifyCategorySlug(product.category),
            href: storeHrefs.category(product.category),
          },
        ]
      : []),
    { label: product.name },
  ]

  // Keep selectedVariants for future variant summary UI
  void selectedVariants

  const overviewBlock = (
    <div className="prose prose-lg max-w-none">
      {product.description ? (
        <p className="text-lg leading-relaxed text-muted-foreground">{product.description}</p>
      ) : (
        <p className="text-muted-foreground">{t('product.noOverview')}</p>
      )}
    </div>
  )
  const descriptionBlock = (
    <div className="prose prose-lg max-w-none">
      {product.longDescription ? (
        <WikiMarkdownPreview markdown={product.longDescription} vaultKey="tenant" />
      ) : (
        <p className="text-muted-foreground">{t('product.noDescription')}</p>
      )}
    </div>
  )
  const reviewsBlock = (
    <div className="space-y-6">
      {railData.vendor ? <ProductSellerInfoCard vendor={railData.vendor} /> : null}
      <ProductReviews
        reviews={reviews.map((r) => ({
          id: r.id,
          author: r.author,
          rating: r.rating,
          title: r.title ?? '',
          content: r.content,
          verifiedPurchase: r.verifiedPurchase,
          helpful: r.helpful,
          date: r.date,
          images: Array.isArray(r.images)
            ? (r.images as Array<string | { url: string }>).map((img) =>
                typeof img === 'string' ? { url: img } : { url: img.url },
              )
            : undefined,
          sellerResponse:
            r.sellerResponse &&
            typeof r.sellerResponse === 'object' &&
            'content' in (r.sellerResponse as object)
              ? (r.sellerResponse as { content: string; date: string })
              : undefined,
        }))}
        averageRating={averageRating}
        totalReviews={reviews.length}
        ratingDistribution={calcRatingDistribution(reviews)}
      />
    </div>
  )
  const reassurance = nicheSuppressesCart(product) ? null : (
    <div className="grid grid-cols-3 gap-4 border-t pt-6">
      <div className="text-center">
        <Package className="mx-auto mb-2 h-8 w-8 text-primary" />
        <div className="text-xs font-medium">{t('freeShipping')}</div>
      </div>
      <div className="text-center">
        <Truck className="mx-auto mb-2 h-8 w-8 text-primary" />
        <div className="text-xs font-medium">{t('fastDelivery')}</div>
      </div>
      <div className="text-center">
        <Shield className="mx-auto mb-2 h-8 w-8 text-primary" />
        <div className="text-xs font-medium">{t('securePayment')}</div>
      </div>
    </div>
  )

  return (
    <div className="relative mx-auto w-full min-w-0 max-w-7xl space-y-8">
      <div className="mb-2 space-y-2">
        <button
          type="button"
          onClick={backToList}
          className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden />
          {t('backToList')}
        </button>
        <RingBreadcrumbs items={breadcrumbItems} />
      </div>

      <div className="mb-12 grid min-w-0 grid-cols-1 gap-8 lg:grid-cols-2">
        <div className="flex min-w-0 justify-center lg:justify-start">
          <ProductImageGallery images={productImages} productName={product.name} />
        </div>

        <div className="min-w-0 space-y-6">
          <div>
            <h1 className="mb-2 break-words text-xl font-bold sm:text-2xl md:text-4xl">{product.name}</h1>
            <div className="mb-4 flex flex-wrap items-baseline gap-3">
              {(() => {
                const base = finalPrice || parseFloat(product.price)
                const active = (product.promotions || []).filter((promo) => isPromotionActive(promo))
                const unitPromo = active.find((promo) => promo.type === 'percent_off' || promo.type === 'amount_off')
                const payable = unitPromo ? applyProductPromotionToLine(base, 1, [unitPromo]).lineTotal : base
                return (
                  <>
                    <span className="text-2xl font-bold text-primary md:text-4xl">
                      {formatPrice(
                        convertPrice(payable, product.currency, storeCurrencyContext.currency),
                        storeCurrencyContext.currency,
                      )}
                    </span>
                    {unitPromo && payable < base ? (
                      <span className="text-lg text-muted-foreground line-through">
                        {formatPrice(
                          convertPrice(base, product.currency, storeCurrencyContext.currency),
                          storeCurrencyContext.currency,
                        )}
                      </span>
                    ) : null}
                    {active.map((promo) => (
                      <span
                        key={promo.id}
                        className="rounded-full bg-destructive px-2.5 py-0.5 text-xs font-semibold text-destructive-foreground"
                      >
                        {formatPromotionBadge(promo)}
                      </span>
                    ))}
                  </>
                )
              })()}
            </div>
          </div>

          {variants.length > 0 && (
            <ProductVariantSelector
              variants={variants}
              basePrice={parseFloat(product.price)}
              currency={product.currency}
              onVariantChange={handleVariantChange}
            />
          )}

          {nicheSuppressesCart(product) ? null : (
          <AddToCartButton
            productId={product.id}
            productName={product.name}
            price={finalPrice || parseFloat(product.price)}
            currency={product.currency}
            stock={maxShippable ?? (product.stock || 25)}
            maxQuantity={maxShippable}
            allowPreorder={product.allowPreorder || false}
            onAddToCart={handleAddToCart}
            showQuantitySelector={true}
            quantityEmphasis
          />
          )}

          <div className="flex items-stretch gap-2">
            <button
              type="button"
              onClick={toggleFavorite}
              className="flex min-w-0 flex-1 items-center justify-center gap-2 rounded-xl border-2 px-4 py-3 font-medium transition-all hover:scale-[1.02]"
            >
              <Heart className={cn('shrink-0', isFavorite ? 'fill-red-500 text-red-500' : '')} />
              <span className="truncate">
                {isFavorite ? t('favorites.savedToFavorites') : t('favorites.saveToFavorites')}
              </span>
            </button>
            <ShareEarnButton />
          </div>

          {/* Shipping / payment reassurance only makes sense when the product can be bought here. */}
          <div className="hidden md:block">{reassurance}</div>

          {product.vendorName ? (
            <div className="rounded-lg border bg-muted/50 p-4">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium">{t('product.soldBy')}:</span>
                <span className="text-sm font-semibold text-primary">{product.vendorName}</span>
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {/* Full-width pack block (vehicle listing info, etc.). Renders nothing on bare Layer1. */}
      <NicheProductDetailSection product={product} />

      {product.specifications && Object.keys(product.specifications).length > 0 ? (
        <div className="mb-12">
          <h2 className="mb-6 text-2xl font-bold">{t('product.specifications')}</h2>
          <div className="grid grid-cols-1 gap-4 rounded-xl border bg-card p-6 md:grid-cols-2">
            {Object.entries(product.specifications).map(([key, value]) => (
              <div key={key} className="flex justify-between border-b py-2 last:border-b-0">
                <span className="font-medium capitalize">
                  {key.replace(/([A-Z])/g, ' $1').trim()}:
                </span>
                <span className="text-muted-foreground">{String(value)}</span>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div id="product-reviews" className="mb-12 scroll-mt-24 space-y-10 md:hidden">
        <section>
          <h2 className="mb-3 text-lg font-semibold">{t('product.overview')}</h2>
          {overviewBlock}
        </section>
        <section>
          <h2 className="mb-3 text-lg font-semibold">{t('product.description')}</h2>
          {descriptionBlock}
        </section>
        <section>
          <h2 className="mb-3 text-lg font-semibold">
            {t('product.reviews')} ({reviews.length})
          </h2>
          {reviewsBlock}
        </section>
      </div>
      <div className="mb-12 hidden scroll-mt-24 md:block">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="overview">{t('product.overview')}</TabsTrigger>
            <TabsTrigger value="description">{t('product.description')}</TabsTrigger>
            <TabsTrigger value="reviews">
              {t('product.reviews')} ({reviews.length})
            </TabsTrigger>
          </TabsList>
          <TabsContent value="overview" className="mt-6">{overviewBlock}</TabsContent>
          <TabsContent value="description" className="mt-6">{descriptionBlock}</TabsContent>
          <TabsContent value="reviews" className="mt-6">{reviewsBlock}</TabsContent>
        </Tabs>
      </div>

      <div className="mb-12 md:hidden">{reassurance}</div>

      {/* Similar products (same category) + more from this seller — center pane rails */}
      {railData.categoryProducts.length > 0 ? (
        <RelatedProductsCarousel
          products={railData.categoryProducts}
          title={t('relatedProducts', { defaultValue: 'Related Products' })}
          onQuickAdd={handleQuickAdd}
          aiPowered={false}
        />
      ) : null}

      {railData.featuredSellerProducts.length > 0 ? (
        <RelatedProductsCarousel
          products={railData.featuredSellerProducts}
          title={t('featuredSellerProducts', { defaultValue: 'From this seller' })}
          onQuickAdd={handleQuickAdd}
          aiPowered={false}
        />
      ) : null}

      {/* Cart FAB after add-to-cart (no sort on PDP) */}
      <FloatingButtons locale={locale} showSort={false} showAgent />
    </div>
  )
}
