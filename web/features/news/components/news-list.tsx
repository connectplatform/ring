'use client';

import React, { useCallback, useMemo, useTransition } from 'react';
import { NewsCard } from './news-card';
import { NewsBrowseChrome } from './news-browse-chrome';
import { useOptionalNewsBrowse } from './news-browse-context';
import { NewsArticle, NewsFilters, NewsCategoryInfo } from '@/features/news/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Search, Filter, Loader2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCursorFeed } from '@/hooks/use-cursor-feed';
import { buildFilterFingerprint } from '@/lib/pagination/filter-fingerprint';
import { normalizePaginatedResponse } from '@/lib/pagination/normalize-paginated-response';

interface NewsListProps {
  initialArticles?: NewsArticle[];
  categories?: NewsCategoryInfo[];
  showFilters?: boolean;
  showSearch?: boolean;
  limit?: number;
  className?: string;
  locale?: string;
}

export function NewsList({ 
  initialArticles = [],
  categories = [],
  showFilters = true,
  showSearch = true,
  limit = 10,
  className = '',
  locale = 'en'
}: NewsListProps) {
  const t = useTranslations('modules.news');
  const browse = useOptionalNewsBrowse();
  const [, startTransition] = useTransition();

  const [internalFilters, setInternalFilters] = React.useState<NewsFilters>({
    status: 'published',
    limit,
    sortBy: 'publishedAt',
    sortOrder: 'desc',
  });
  const [internalSearch, setInternalSearch] = React.useState('');

  const filters = browse?.filters ?? internalFilters;
  const searchTerm = browse?.searchTerm ?? internalSearch;
  const resolvedCategories = browse?.categories?.length ? browse.categories : categories;
  const lockedCategory = browse?.lockedCategory;
  const browseMode = Boolean(browse);

  const filterFingerprint = useMemo(
    () =>
      buildFilterFingerprint('news', {
        ...filters,
        category: lockedCategory || filters.category,
        search: searchTerm,
      } as Record<string, unknown>),
    [filters, lockedCategory, searchTerm],
  );

  const fetchNewsPage = useCallback(
    async (cursor: string | null) => {
      const queryParams = new URLSearchParams();
      queryParams.set('pagination', 'cursor');
      queryParams.set('limit', String(filters.limit ?? limit));

      const requestFilters: NewsFilters = {
        ...filters,
        category: lockedCategory || filters.category,
      };

      Object.entries(requestFilters).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== '' && key !== 'offset') {
          if (Array.isArray(value)) {
            queryParams.set(key, value.join(','));
          } else {
            queryParams.set(key, value.toString());
          }
        }
      });

      if (searchTerm) {
        queryParams.set('search', searchTerm);
      }

      if (cursor) {
        queryParams.set('startAfter', cursor);
      }

      const response = await fetch(`/api/news?${queryParams.toString()}`);
      const data = await response.json();

      if (!data.success) {
        throw new Error(data.error || 'Failed to fetch news articles');
      }

      const items = (data.items ?? data.data ?? []) as NewsArticle[];
      return normalizePaginatedResponse<NewsArticle>(
        { items, cursor: data.cursor, hasMore: data.hasMore },
        filters.limit ?? limit,
      );
    },
    [filters, limit, lockedCategory, searchTerm],
  );

  const {
    items: articles,
    loading,
    hasMore,
    sentinelRef,
  } = useCursorFeed<NewsArticle>({
    moduleId: 'news',
    locale,
    limit: filters.limit ?? limit,
    filterFingerprint,
    initialItems: initialArticles,
    initialCursor: null,
    fetchPage: fetchNewsPage,
  });

  const handleSearchChange = useCallback((value: string) => {
    startTransition(() => {
      if (browse) browse.setSearchTerm(value);
      else setInternalSearch(value);
    });
  }, [browse, startTransition]);

  const handleFilterChange = useCallback((key: keyof NewsFilters, value: unknown) => {
    startTransition(() => {
      const updater = (prev: NewsFilters) => ({
        ...prev,
        [key]: value,
      });
      if (browse) browse.setFilters(updater);
      else setInternalFilters(updater);
    });
  }, [browse, startTransition]);

  const handleSearch = useCallback(() => {
    startTransition(() => {
      const trim = (current: string) => current.trim();
      if (browse) browse.setSearchTerm(trim);
      else setInternalSearch(trim);
    });
  }, [browse, startTransition]);

  return (
    <div className={`space-y-6 ${className}`}>
      {browseMode ? <NewsBrowseChrome /> : null}

      {!browseMode && (showSearch || showFilters) && (
        <div className="space-y-4">
          {showSearch && (
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder={t('filters.searchPlaceholder')}
                  value={searchTerm}
                  onChange={(e) => handleSearchChange(e.target.value)}
                  onKeyPress={(e) => e.key === 'Enter' && handleSearch()}
                  className="pl-10"
                />
              </div>
              <Button onClick={handleSearch} variant="outline">
                <Search className="h-4 w-4" />
              </Button>
            </div>
          )}

          {showFilters && (
            <div className="flex flex-wrap gap-4">
              <Select
                value={filters.category || 'all'}
                onValueChange={(value) => 
                  handleFilterChange('category', value === 'all' ? undefined : value)
                }
              >
                <SelectTrigger className="w-48">
                  <SelectValue placeholder={t('allCategories')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t('allCategories')}</SelectItem>
                  {resolvedCategories.map((category) => (
                    <SelectItem key={category.id} value={category.id}>
                      {category.icon} {t.has(`categories.${category.id}` as 'categories.other') ? t(`categories.${category.id}` as 'categories.other') : category.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={filters.sortBy || 'publishedAt'}
                onValueChange={(value) => handleFilterChange('sortBy', value)}
              >
                <SelectTrigger className="w-48">
                  <SelectValue placeholder={t('filters.sortBy')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="publishedAt">{t('filters.latest')}</SelectItem>
                  <SelectItem value="views">{t('filters.mostViewed')}</SelectItem>
                  <SelectItem value="likes">{t('filters.mostLiked')}</SelectItem>
                  <SelectItem value="createdAt">{t('filters.recentlyAdded')}</SelectItem>
                </SelectContent>
              </Select>

              <Button
                variant="outline"
                onClick={() => handleFilterChange('featured', !filters.featured)}
                className={filters.featured ? 'bg-primary text-primary-foreground' : ''}
              >
                <Filter className="h-4 w-4 mr-2" />
                {t('filters.featuredOnly')}
              </Button>
            </div>
          )}
        </div>
      )}

      {articles.length > 0 ? (
        <div className="flex flex-col gap-6">
          {articles.map((article) => (
            <NewsCard key={article.id} article={article} locale={locale} />
          ))}
        </div>
      ) : (
        <div className="text-center py-12">
          <p className="text-muted-foreground text-lg">
            {loading ? t('filters.loadingArticles') : t('noArticles')}
          </p>
        </div>
      )}

      {loading && articles.length > 0 && (
        <div className="flex justify-center py-6">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      )}

      {hasMore && <div ref={sentinelRef} className="h-10" />}
    </div>
  );
}
