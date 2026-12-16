/**
 * Notification List Component
 * Full-page notification management with filtering, search, and bulk actions
 * List feed via useCursorFeed (cursor pagination SSOT); stats/actions via useNotifications
 */

'use client';

import React, { useState, useMemo, useTransition, useCallback } from 'react';
import {
  Search,
  Check,
  CheckCheck,
  Bell,
  Moon,
  Settings,
  Trash2,
  X,
  Loader2,
  Mail,
  Target,
  Building2,
  Wallet,
  Gift,
  Cog,
} from 'lucide-react';
import { useNotifications } from '@/hooks/use-notifications';
import { useNotificationNavigation } from '@/hooks/use-notification-navigation';
import { useTunnelChannel } from '@/hooks/use-tunnel-channel';
import { NotificationItem } from './notification-item';
import { NotificationType, NotificationPriority } from '@/features/notifications/types';
import { applyInboxToFeed } from '@/features/notifications/lib/apply-inbox-to-feed';
import { NotificationErrorBoundary } from './notification-error-boundary';
import { cn } from '@/lib/utils';
import { useLocale, useTranslations } from 'next-intl';
import { useCursorFeed } from '@/hooks/use-cursor-feed';
import { toast } from '@/hooks/use-toast';
import { ToastAction } from '@/components/ui/toast';
import { buildFilterFingerprint } from '@/lib/pagination/filter-fingerprint';
import { normalizePaginatedResponse } from '@/lib/pagination/normalize-paginated-response';
import { apiClient, type ApiResponse } from '@/lib/api-client';
import type { Notification, NotificationListResponse } from '@/features/notifications/types';
import { useSession } from 'next-auth/react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Switch } from '@/components/ui/switch';
import { davinciGlassSurface } from '@/lib/ui/davinci';
import { SelectorChip, SelectorToggle } from '@/components/ring-widgets/selector-toggle';

interface NotificationListProps {
  className?: string;
}

type TypeSelection =
  | { mode: 'all' }
  | { mode: 'unread' }
  | { mode: 'types'; types: NotificationType[] }

const TYPE_CHIPS: Array<{ value: NotificationType; labelKey: 'opportunity' | 'entity' | 'wallet' | 'reward' | 'system'; icon: typeof Target }> = [
  { value: NotificationType.OPPORTUNITY_CREATED, labelKey: 'opportunity', icon: Target },
  { value: NotificationType.ENTITY_VERIFIED, labelKey: 'entity', icon: Building2 },
  { value: NotificationType.WALLET_TRANSACTION, labelKey: 'wallet', icon: Wallet },
  { value: NotificationType.REWARD_CREDIT_RECEIVED, labelKey: 'reward', icon: Gift },
  { value: NotificationType.SYSTEM_MAINTENANCE, labelKey: 'system', icon: Cog },
]

export function NotificationList({ className }: NotificationListProps) {
  // React 19 useTransition for non-blocking filter updates
  const [, startTransition] = useTransition();

  // State
  const [searchQuery, setSearchQuery] = useState('');
  const [typeSelection, setTypeSelection] = useState<TypeSelection>({ mode: 'all' });
  const [selectedPriority, setSelectedPriority] = useState<'all' | NotificationPriority>('all');
  const [selectedNotifications, setSelectedNotifications] = useState<Set<string>>(new Set());

  // i18n
  const t = useTranslations('modules.notifications.list');
  const tItem = useTranslations('modules.notifications.item');
  const tTitle = useTranslations('modules.notifications');
  const tRail = useTranslations('modules.notifications.rail');
  const locale = useLocale();

  // Hooks — actions/stats from useNotifications; list pagination via useCursorFeed SSOT
  const { data: session } = useSession();
  const {
    unreadCount,
    totalCount,
    markingAllAsRead,
    error: statsError,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    restoreNotification,
    preferences,
    updatePreferences,
    updatingPreferences,
    refresh,
  } = useNotifications({
    unreadOnly: typeSelection.mode === 'unread',
    types: typeSelection.mode === 'types' ? typeSelection.types : undefined,
    autoRefresh: false,
    listEnabled: false,
  });

  const typesParam = typeSelection.mode === 'types' ? typeSelection.types : undefined;

  const filterFingerprint = useMemo(
    () =>
      buildFilterFingerprint('notifications', {
        unreadOnly: typeSelection.mode === 'unread',
        types: typesParam?.join(',') || '',
        search: searchQuery,
        priority: selectedPriority,
      }),
    [typeSelection.mode, typesParam, searchQuery, selectedPriority],
  );

  const fetchPage = useCallback(
    async (cursor: string | null) => {
      const params = new URLSearchParams({ limit: '20' });
      if (cursor) params.set('startAfter', cursor);
      if (typeSelection.mode === 'unread') params.set('unreadOnly', 'true');
      if (typesParam?.length) params.set('types', typesParam.join(','));

      const response: ApiResponse<NotificationListResponse> = await apiClient.get(
        `/api/notifications?${params.toString()}`,
        { timeout: 8000, retries: 1 },
      );

      if (!response.success || !response.data) {
        throw new Error(response.error || t('errorTitle'));
      }

      const data = response.data;
      return normalizePaginatedResponse<Notification>(
        {
          notifications: data.notifications,
          items: data.notifications,
          lastVisible: data.lastVisible,
          cursor: data.lastVisible,
          hasMore: data.hasMore,
        },
        20,
      );
    },
    [typeSelection.mode, typesParam, t],
  );

  const {
    items: feedNotifications,
    setItems,
    loading,
    hasMore,
    error: feedError,
    sentinelRef,
    reload,
  } = useCursorFeed<Notification>({
    moduleId: 'notifications',
    locale,
    limit: 20,
    filterFingerprint,
    initialItems: [],
    initialCursor: null,
    enabled: Boolean(session?.user),
    fetchPage,
    restoreScroll: false,
  });

  // Same channel the layout already uses. This handler only patches the open
  // feed. The unread badge stays on notifications:unread.
  useTunnelChannel<Record<string, unknown>>({
    channel: 'notifications:inbox',
    enabled: Boolean(session?.user),
    onMessage: (payload) => {
      setItems((prev) =>
        applyInboxToFeed(prev, payload, {
          unreadOnly: typeSelection.mode === 'unread',
          types: typeSelection.mode === 'types' ? typeSelection.types : [],
        }),
      )
    },
  })

  // Prefer feed list; keep refresh wired to both
  const notifications = feedNotifications;
  const refreshing = loading && notifications.length > 0;
  const displayError = feedError ?? statsError;
  const refreshAll = useCallback(async () => {
    await reload();
    await refresh();
  }, [reload, refresh]);

  // Mark-all-read must visibly clear the CURSOR FEED list — useNotifications'
  // optimistic update touches its own (hidden) array only, so without a feed
  // reload the page kept showing the old notifications after the action.
  const handleMarkAllAsRead = useCallback(async () => {
    const ok = await markAllAsRead();
    if (ok) {
      await reload();
    }
  }, [markAllAsRead, reload]);

  // React 19 Enhanced Navigation
  const { navigateToSettings, isNavigating } = useNotificationNavigation();

  // Search and filter change handlers - wrapped in useTransition for non-blocking updates
  const handleSearchChange = useCallback((value: string) => {
    startTransition(() => {
      setSearchQuery(value);
    });
  }, [startTransition]);

  const handleSelectAllTypes = useCallback(() => {
    startTransition(() => {
      setTypeSelection({ mode: 'all' });
    });
  }, [startTransition]);

  const handleSelectUnread = useCallback(() => {
    startTransition(() => {
      setTypeSelection({ mode: 'unread' });
    });
  }, [startTransition]);

  const handleToggleType = useCallback((type: NotificationType) => {
    startTransition(() => {
      setTypeSelection((prev) => {
        const current = prev.mode === 'types' ? prev.types : [];
        const next = current.includes(type)
          ? current.filter((item) => item !== type)
          : [...current, type];
        if (next.length === 0) return { mode: 'all' };
        return { mode: 'types', types: next };
      });
    });
  }, [startTransition]);

  const handlePriorityChange = useCallback((priority: 'all' | NotificationPriority) => {
    startTransition(() => {
      setSelectedPriority(priority);
    });
  }, [startTransition]);

  const handleClearFilters = useCallback(() => {
    startTransition(() => {
      setSearchQuery('');
      setTypeSelection({ mode: 'all' });
      setSelectedPriority('all');
    });
  }, [startTransition]);

  // Quiet Hours (SD — migrated from the removed right rail; persisted server-side)
  const quietHoursPref = preferences?.quietHours;
  const quietHoursEnabled = quietHoursPref?.enabled ?? false;
  const quietHoursStart = quietHoursPref?.startTime || '22:00';
  const quietHoursEnd = quietHoursPref?.endTime || '08:00';

  const handleQuietHoursToggle = useCallback(
    (value: boolean) => {
      void updatePreferences({
        quietHours: {
          enabled: value,
          startTime: quietHoursPref?.startTime || '22:00',
          endTime: quietHoursPref?.endTime || '08:00',
          timezone: quietHoursPref?.timezone || 'UTC',
        },
      });
    },
    [updatePreferences, quietHoursPref],
  );

  const handleQuietHoursTime = useCallback(
    (field: 'startTime' | 'endTime', value: string) => {
      void updatePreferences({
        quietHours: {
          enabled: quietHoursPref?.enabled ?? false,
          startTime: field === 'startTime' ? value : quietHoursPref?.startTime || '22:00',
          endTime: field === 'endTime' ? value : quietHoursPref?.endTime || '08:00',
          timezone: quietHoursPref?.timezone || 'UTC',
        },
      });
    },
    [updatePreferences, quietHoursPref],
  );

  // Filter and sort notifications — single order: by time received (newest first)
  const filteredAndSortedNotifications = useMemo(() => {
    let filtered = notifications.filter(notification => {
      // Search filter (client-side over loaded pages)
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        if (!notification.title.toLowerCase().includes(query) &&
            !notification.body.toLowerCase().includes(query)) {
          return false;
        }
      }

      // Priority filter
      if (selectedPriority !== 'all' && notification.priority !== selectedPriority) {
        return false;
      }

      return true;
    });

    filtered.sort((a, b) =>
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );

    return filtered;
  }, [notifications, searchQuery, selectedPriority]);

  // Selection handlers
  const handleSelectAll = () => {
    if (selectedNotifications.size === filteredAndSortedNotifications.length) {
      setSelectedNotifications(new Set());
    } else {
      setSelectedNotifications(new Set(filteredAndSortedNotifications.map(n => n.id)));
    }
  };

  const handleSelectNotification = (id: string) => {
    const newSelected = new Set(selectedNotifications);
    if (newSelected.has(id)) {
      newSelected.delete(id);
    } else {
      newSelected.add(id);
    }
    setSelectedNotifications(newSelected);
  };

  // Bulk actions (only working actions are exposed)
  const handleBulkMarkAsRead = async () => {
    const promises = Array.from(selectedNotifications).map(id => markAsRead(id));
    await Promise.all(promises);
    setSelectedNotifications(new Set());
  };

  // Bulk delete — per-id DELETE; tunnel delete events patch the open feed live.
  const handleBulkDelete = async () => {
    const ids = Array.from(selectedNotifications);
    await Promise.all(ids.map(id => deleteNotification(id)));
    setSelectedNotifications(new Set());
    if (ids.length > 0) {
      // SD5: 30s grace window — one Undo restores all deleted rows.
      toast({
        title: t('deletedCount', { count: ids.length }),
        duration: 30000,
        action: (
          <ToastAction altText={t('undo')} onClick={() => {
            void Promise.all(ids.map(id => restoreNotification(id)));
          }}>
            {t('undo')}
          </ToastAction>
        ),
      });
    }
  };

  // SD5: per-row delete with 30s undo grace toast.
  const handleDeleteWithUndo = useCallback(async (id: string) => {
    const ok = await deleteNotification(id);
    if (ok) {
      toast({
        title: t('deleted'),
        duration: 30000,
        action: (
          <ToastAction altText={t('undo')} onClick={() => {
            void restoreNotification(id);
          }}>
            {t('undo')}
          </ToastAction>
        ),
      });
    }
  }, [deleteNotification, restoreNotification, t]);

  const handleSettings = () => {
    navigateToSettings();
  };

  const allTypesOn = typeSelection.mode === 'all' || typeSelection.mode === 'unread';
  const unreadOn = typeSelection.mode === 'unread';
  const filtersActive = typeSelection.mode !== 'all' || selectedPriority !== 'all';

  const withCount = (label: string, count?: number) =>
    typeof count === 'number' && count > 0 ? `${label} (${count})` : label;

  return (
    <NotificationErrorBoundary>
    <div className={cn('w-full min-w-0 max-w-4xl mx-auto', className)}>
      {/* Title + stats + controls row (full-page layout — no right rail) */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <Bell className="h-5 w-5" aria-hidden />
            {tTitle('title')}
          </h1>
          <p className="text-sm text-muted-foreground tabular-nums">
            {t('totalUnread', { total: totalCount, unread: unreadCount })}
          </p>
        </div>

        <div className="flex items-center space-x-2">
          {/* Refresh button */}
          <Button
            onClick={refreshAll}
            disabled={refreshing}
            variant="outline"
            size="icon"
            aria-label={t('refresh')}
          >
            <Loader2 className={cn('w-4 h-4', refreshing && 'animate-spin')} />
          </Button>

          {/* Settings button */}
          <Button
            onClick={handleSettings}
            variant="outline"
            size="icon"
            aria-label={t('settings')}
            disabled={isNavigating}
          >
            <Settings className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {/* Search and Filters */}
      <div className={cn(davinciGlassSurface, 'p-4 mb-4')}>
        {/* Search bar + quiet hours (migrated from the removed right rail) */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 mb-4">
          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" aria-hidden />
            <Input
              type="text"
              placeholder={t('searchPlaceholder')}
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              className="w-full pl-9 pr-9"
              aria-label={t('searchPlaceholder')}
            />
            {searchQuery && (
              <button
                onClick={() => handleSearchChange('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                aria-label={t('clearFilters')}
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Quiet Hours — persisted via notification preferences (PUT /api/notifications/preferences) */}
          <div className={cn(davinciGlassSurface, 'flex items-center gap-2 px-3 py-2 shrink-0')}>
            <Moon className={cn('h-4 w-4', quietHoursEnabled ? 'text-primary' : 'text-muted-foreground')} aria-hidden />
            <Switch
              checked={quietHoursEnabled}
              onCheckedChange={handleQuietHoursToggle}
              disabled={updatingPreferences}
              aria-label={tRail('quietHours')}
            />
            <span className="text-sm text-muted-foreground whitespace-nowrap hidden md:inline">
              {tRail('quietHours')}
            </span>
            {quietHoursEnabled && (
              <div className="flex items-center gap-1">
                <input
                  type="time"
                  value={quietHoursStart}
                  onChange={(e) => handleQuietHoursTime('startTime', e.target.value)}
                  disabled={updatingPreferences}
                  className="border border-input rounded-md px-2 py-1 text-xs bg-transparent"
                  aria-label={tRail('quietHoursStart')}
                />
                <span className="text-muted-foreground text-xs">–</span>
                <input
                  type="time"
                  value={quietHoursEnd}
                  onChange={(e) => handleQuietHoursTime('endTime', e.target.value)}
                  disabled={updatingPreferences}
                  className="border border-input rounded-md px-2 py-1 text-xs bg-transparent"
                  aria-label={tRail('quietHoursEnd')}
                />
              </div>
            )}
          </div>
        </div>

        {/* Quick stats + bulk actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="text-sm text-muted-foreground tabular-nums">
            {t('showing', { shown: filteredAndSortedNotifications.length, total: totalCount })}
          </div>

          {selectedNotifications.size > 0 && (
            <div className="flex items-center space-x-2">
              <span className="text-sm text-muted-foreground tabular-nums">
                {t('selectedCount', { count: selectedNotifications.size })}
              </span>
              <Button
                onClick={handleBulkMarkAsRead}
                variant="outline"
                size="sm"
              >
                <Check className="w-4 h-4" />
                <span>{t('markSelectedRead')}</span>
              </Button>
              <Button
                onClick={handleBulkDelete}
                variant="outline"
                size="sm"
                className="text-destructive hover:text-destructive"
              >
                <Trash2 className="w-4 h-4" />
                <span>{t('deleteSelected')}</span>
              </Button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 mb-3" role="group" aria-label={t('type')}>
          <SelectorChip
            selected={allTypesOn}
            onClick={handleSelectAllTypes}
            label={withCount(t('allTypes'), totalCount)}
          />
          <SelectorChip
            selected={unreadOn}
            onClick={handleSelectUnread}
            icon={Mail}
            label={withCount(t('unread'), unreadCount)}
          />
          {TYPE_CHIPS.map((chip) => (
            <SelectorChip
              key={chip.value}
              selected={typeSelection.mode === 'types' && typeSelection.types.includes(chip.value)}
              onClick={() => handleToggleType(chip.value)}
              icon={chip.icon}
              label={tItem(`categories.${chip.labelKey}`)}
            />
          ))}
        </div>

        <SelectorToggle
          size="sm"
          equalWidth
          className="w-full"
          ariaLabel={t('priority')}
          value={selectedPriority}
          onValueChange={handlePriorityChange}
          options={[
            { value: 'all', label: t('allPriorities') },
            { value: NotificationPriority.URGENT, label: t('priorities.urgent') },
            { value: NotificationPriority.HIGH, label: t('priorities.high') },
            { value: NotificationPriority.NORMAL, label: t('priorities.normal') },
            { value: NotificationPriority.LOW, label: t('priorities.low') },
          ]}
        />
      </div>

      {/* Actions bar */}
      {unreadCount > 0 && (
        <div className="flex items-center justify-between bg-primary/5 border border-primary/20 rounded-lg p-4 mb-4">
          <div className="flex items-center space-x-3">
            <Bell className="w-5 h-5 text-primary" aria-hidden />
            <span className="text-primary font-medium">
              {t('unreadBanner', { count: unreadCount })}
            </span>
          </div>
          <Button
            onClick={handleMarkAllAsRead}
            disabled={markingAllAsRead}
            size="sm"
          >
            {markingAllAsRead ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <CheckCheck className="w-4 h-4" />
            )}
            <span>{t('markAllAsRead')}</span>
          </Button>
        </div>
      )}

      {/* Notifications list */}
      <div className={cn(davinciGlassSurface, 'rounded-lg overflow-hidden')}>
        {/* Select all header */}
        {filteredAndSortedNotifications.length > 0 && (
          <div className="px-4 py-3 border-b border-border bg-muted/30">
            <label className="flex items-center space-x-3 cursor-pointer">
              <Checkbox
                checked={
                  selectedNotifications.size === 0 || filteredAndSortedNotifications.length === 0
                    ? false
                    : selectedNotifications.size === filteredAndSortedNotifications.length
                      ? true
                      : 'indeterminate'
                }
                onCheckedChange={handleSelectAll}
                aria-label={t('selectAll')}
              />
              <span className="text-sm font-medium text-muted-foreground">
                {t('selectAll')}
              </span>
            </label>
          </div>
        )}

        {/* Content */}
        {loading && notifications.length === 0 ? (
          <div className="flex items-center justify-center p-12">
            <Loader2 className="w-6 h-6 animate-spin text-primary" aria-hidden />
            <span className="ml-3 text-muted-foreground">{t('loading')}</span>
          </div>
        ) : displayError ? (
          <div className="text-center p-12">
            <div className="text-destructive mb-4">
              <Bell className="w-12 h-12 mx-auto mb-3" aria-hidden />
              <p className="text-lg font-medium">{t('errorTitle')}</p>
              <p className="text-sm text-muted-foreground">{displayError}</p>
            </div>
            <Button onClick={refreshAll} variant="outline">
              {t('retry')}
            </Button>
          </div>
        ) : filteredAndSortedNotifications.length === 0 ? (
          <div className="text-center p-12">
            <Bell className="w-12 h-12 text-muted-foreground/60 mx-auto mb-4" aria-hidden />
            <h3 className="text-lg font-medium text-foreground mb-2">
              {searchQuery || filtersActive
                ? t('emptyFilteredTitle')
                : t('emptyTitle')
              }
            </h3>
              <p className="text-muted-foreground">
              {searchQuery || filtersActive
                ? t('emptyFilteredDescription')
                : t('emptyDescription')
              }
            </p>
            {(searchQuery || filtersActive) && (
              <Button
                onClick={handleClearFilters}
                variant="ghost"
                className="mt-3 text-primary"
              >
                {t('clearFilters')}
              </Button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-border">
            {filteredAndSortedNotifications.map((notification) => (
              <div key={notification.id} className="relative">
                {/* Selection checkbox */}
                <div className="absolute left-4 top-4 z-10">
                  <Checkbox
                    checked={selectedNotifications.has(notification.id)}
                    onCheckedChange={() => handleSelectNotification(notification.id)}
                    aria-label={t('selectNotification')}
                  />
                </div>

                {/* Notification item */}
                <div className="pl-12">
                  <NotificationItem
                    notification={notification}
                    onMarkAsReadAction={markAsRead}
                    onDeleteAction={handleDeleteWithUndo}
                    showActions={true}
                  />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Infinite scroll sentinel (useCursorFeed) */}
        {loading && notifications.length > 0 && (
          <div className="p-4 border-t border-border flex items-center justify-center gap-2 text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
            <span className="text-sm">{t('loadMore')}</span>
          </div>
        )}
        {hasMore && <div ref={sentinelRef} className="h-10" aria-hidden />}
      </div>
    </div>
    </NotificationErrorBoundary>
  );
}
