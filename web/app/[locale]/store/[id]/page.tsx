import type { Metadata } from 'next'
import { setRequestLocale } from 'next-intl/server'
import type { Locale } from '@/i18n/shared'
import { routing } from '@/i18n/routing'
import ProductDetailsWrapper from '@/components/wrappers/product-details-wrapper'
import ProductDetailsClient from './productDetailsClient'
import { buildLocalizedMetadata } from '@/lib/seo-metadata'
import { PostgreSQLStoreAdapter } from '@/features/store/postgresql-adapter'
import { generateProductEmbedding } from '@/lib/vector-search'
import { getProductReviews } from '@/features/store/services/product-reviews'
import { loadProductDetailsRailData } from '@/features/store/services/product-details-rail'
import { notFound } from 'next/navigation'
import { shouldSkipPhysicalStock } from '@/features/store/constants/stock'
import { maxShippableQuantity } from '@/features/store/services/warehouse-fulfillment'
import { JsonLd } from '@/components/seo/json-ld'
import { getSiteBaseUrl } from '@/lib/ring-config-core'
import { withLocalePath } from '@/lib/hreflang'

async function loadProduct(id: string) {
  try {
    const pgAdapter = new PostgreSQLStoreAdapter()
    return await pgAdapter.getProductById(id)
  } catch (error) {
    console.error('PostgreSQL fetch failed:', error)
    return null
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; id: string }>
}): Promise<Metadata> {
  const { locale: localeParam, id } = await params

  const locale = routing.locales.includes(localeParam as Locale)
    ? (localeParam as Locale)
    : routing.defaultLocale

  setRequestLocale(locale)

  let product = await loadProduct(id)

  if (!product) {
    try {
      const { MockStoreAdapter } = await import('@/features/store/mock-adapter')
      const mockAdapter = new MockStoreAdapter()
      const mockProducts = await mockAdapter.listProducts()
      product = mockProducts.find((p) => p.id === id) ?? null
    } catch {
      product = null
    }
  }

  if (!product) {
    return { title: 'Product - Ring Store' }
  }

  return buildLocalizedMetadata({
    locale,
    path: 'store.product',
    variables: {
      name: product.name,
      description: product.description || 'Product details',
    },
    pathname: `/store/${id}`,
  })
}

export default async function ProductDetailsPage({
  params,
}: {
  params: Promise<{ locale: Locale; id: string }>
}) {
  const { locale, id } = await params
  const validLocale = routing.locales.includes(locale as Locale) ? locale : routing.defaultLocale

  setRequestLocale(validLocale)

  let currentProduct = await loadProduct(id)

  if (!currentProduct) {
    try {
      const { MockStoreAdapter } = await import('@/features/store/mock-adapter')
      const mockAdapter = new MockStoreAdapter()
      const mockProducts = await mockAdapter.listProducts()
      currentProduct = mockProducts.find((p) => p.id === id) ?? null
    } catch (mockError) {
      console.error('Mock data fallback also failed:', mockError)
    }
  }

  if (!currentProduct) {
    notFound()
  }

  if (!currentProduct.embedding) {
    currentProduct.embedding = generateProductEmbedding({
      name: currentProduct.name,
      description: currentProduct.description,
      category: currentProduct.category,
      tags: currentProduct.tags,
    })
  }

  const shippable = shouldSkipPhysicalStock({ product: currentProduct })
    ? null
    : await maxShippableQuantity(id)
  const reviewsResult = await getProductReviews(id)
  const railData = await loadProductDetailsRailData({
    product: currentProduct,
    locale: validLocale,
    reviews: reviewsResult,
  })

  const productUrl = `${getSiteBaseUrl()}${withLocalePath(validLocale, `/store/${id}`)}`
  const productJsonLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: currentProduct.name,
    description: currentProduct.description || currentProduct.name,
    sku: currentProduct.sku || currentProduct.id,
    image: currentProduct.images?.[0],
    offers: {
      '@type': 'Offer',
      url: productUrl,
      priceCurrency: currentProduct.currency,
      price: currentProduct.price,
      availability: currentProduct.inStock
        ? 'https://schema.org/InStock'
        : 'https://schema.org/OutOfStock',
    },
  }

  return (
    <>
    <JsonLd id={`ring-store-product-jsonld-${id}`} data={productJsonLd} />
    <ProductDetailsWrapper
      locale={validLocale}
      productId={id}
      currentProduct={currentProduct}
    >
      <ProductDetailsClient
        locale={validLocale}
        id={id}
        product={currentProduct}
        reviews={reviewsResult.reviews}
        averageRating={reviewsResult.averageRating}
        railData={railData}
        maxShippable={shippable?.max}
      />
    </ProductDetailsWrapper>
    </>
  )
}
