import { Timestamp } from 'firebase-admin/firestore';
import type { MediaImageAsset } from '@/lib/file/media-asset';

// News visibility levels
export type NewsVisibility = 'public' | 'subscriber' | 'member' | 'confidential' | 'blog-only' | 'site-wide';

export type NewsContentType = 'official' | 'blog';

export type MainPageStatus =
  | 'draft'
  | 'submitted'
  | 'ai_scored'
  | 'payment_pending'
  | 'awaiting_admin_approval'
  | 'published_main'
  | 'rejected'
  | 'published_blog_only'
  | 'none';

// News status
export type NewsStatus = 'draft' | 'published' | 'archived' | 'deleted';

/**
 * News category slug (URL / filter key).
 * Open string so WP-import clones (e.g. Vikka) can use arbitrary slugs.
 * Platform seed UI still uses PLATFORM_NEWS_CATEGORIES.
 */
export type NewsCategory = string

/** Closed preset slugs for Layer1 seed / admin category pickers. */
export const PLATFORM_NEWS_CATEGORIES = [
  'platform-updates',
  'partnerships',
  'community',
  'industry-news',
  'events',
  'announcements',
  'security',
  'press-releases',
  'tutorials',
  'other',
  'blogs',
] as const

export type PlatformNewsCategory = (typeof PLATFORM_NEWS_CATEGORIES)[number]
// SEO metadata for news articles
export interface NewsSEO {
  metaTitle: string;
  metaDescription: string;
  keywords: string[];
  canonicalUrl?: string;
  ogImage?: string;
  ogTitle?: string;
  ogDescription?: string;
  twitterTitle?: string;
  twitterDescription?: string;
  twitterImage?: string;
}

// News article interface
export interface NewsArticle {
  id: string;
  title: string;
  slug: string;
  content: string;
  excerpt: string;
  authorId: string;
  authorName: string;
  category: NewsCategory;
  tags: string[];
  featuredImage?: string;
  /** RingBase asset with optional derivatives ladder (SSOT: MediaImageAsset). */
  featuredImageAsset?: MediaImageAsset;
  audioUrl?: string;
  gallery?: MediaImageAsset[];
  status: NewsStatus;
  visibility: NewsVisibility;
  featured: boolean;
  views: number;
  likes: number;
  comments: number;
  publishedAt?: Timestamp;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  seo?: NewsSEO;
  // Multilingual support
  locale?: string;
  translationGroupId?: string;
  availableTranslations?: string[]; // List of available locale codes
  contentType?: NewsContentType;
  blogUsername?: string;
  promoteToMainPage?: boolean;
  mainPageStatus?: MainPageStatus;
  mainPageStatusHistory?: NewsStatusHistoryEntry[];
  siteWideSlug?: string;
  siteWideCategory?: string;
  aiScore?: NewsAiScore;
  payment?: NewsPromotionPayment;
  // Soft-delete forensics
  deletedAt?: Timestamp;
  deletedBy?: string;
  /** Author Save history (immutable commits). Orthogonal to community news_revisions. */
  versions?: {
    tipCommitId: string;
    commits: Array<{
      id: string;
      parentId: string | null;
      createdAt: string;
      createdBy: string;
      label?: string;
      content: string;
      contentFormat: 'html' | 'text' | 'json' | 'markdown';
    }>;
  };
}

export interface NewsStatusHistoryEntry {
  status: MainPageStatus;
  at: string;
  by?: string;
  note?: string;
}

export interface NewsAiScore {
  ethics: number;
  spamRisk: number;
  duplicateRisk: number;
  merit: number;
  suggestedPriceUah?: number;
  model?: string;
  scoredAt?: string;
  hardBlock?: boolean;
  blockReason?: string;
}

export interface NewsPromotionPayment {
  provider: 'wayforpay' | 'stripe';
  orderReference?: string;
  amount?: number;
  currency?: string;
  paidAt?: string;
  counterOfferAmount?: number;
}

// News category interface
export interface NewsCategoryInfo {
  id: string;
  name: string;
  description: string;
  color: string;
  icon: string;
  /** URL/filter slug; falls back to id when absent in older docs. */
  slug?: string;
  /** Optional category image (selector widget); absent in most docs. */
  image?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}
// News comment interface
export interface NewsComment {
  id: string;
  articleId: string;
  userId: string;
  userName: string;
  userAvatar?: string;
  content: string;
  parentId?: string; // For nested comments
  likes: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

// News like interface
export interface NewsLike {
  id: string;
  articleId: string;
  userId: string;
  createdAt: Timestamp;
}

// News form data for create/edit
export interface NewsFormData {
  title: string;
  slug?: string;
  content: string;
  excerpt: string;
  category: NewsCategory;
  tags: string[];
  featuredImage?: string;
  featuredImageAsset?: MediaImageAsset;
  audioUrl?: string;
  gallery?: MediaImageAsset[];
  status: NewsStatus;
  visibility: NewsVisibility;
  featured: boolean;
  publishedAt?: Date;
  seo?: NewsSEO;
  contentType?: NewsContentType;
  blogUsername?: string;
  promoteToMainPage?: boolean;
  locale?: string;
  deletedAt?: Date;
  /** Author version history tip + commits (Save-only; not autosave). */
  versions?: NewsArticle['versions'];
}

// News query filters
export interface NewsFilters {
  category?: NewsCategory;
  status?: NewsStatus;
  visibility?: NewsVisibility;
  featured?: boolean;
  mainPageStatus?: MainPageStatus;
  contentType?: NewsContentType;
  authorId?: string;
  tags?: string[];
  search?: string;
  limit?: number;
  offset?: number;
  sortBy?: 'createdAt' | 'publishedAt' | 'views' | 'likes';
  sortOrder?: 'asc' | 'desc';
}

// News analytics data
export interface NewsAnalytics {
  totalArticles: number;
  totalViews: number;
  totalLikes: number;
  totalComments: number;
  popularArticles: NewsArticle[];
  topCategories: { category: NewsCategory; count: number }[];
  recentActivity: {
    date: string;
    views: number;
    likes: number;
    comments: number;
  }[];
}

// Lightweight news statistics for admin sidebar (avoids full NewsAnalytics query)
export interface NewsStatsSummary {
  totalArticles: number;
  publishedArticles: number;
  draftArticles: number;
  archivedArticles: number;
  totalViews: number;
  totalLikes: number;
  totalComments: number;
}

// News RSS feed item
export interface NewsRSSItem {
  title: string;
  description: string;
  link: string;
  pubDate: string;
  category: string;
  author: string;
  guid: string;
}