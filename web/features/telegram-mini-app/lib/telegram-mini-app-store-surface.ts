/** Store surface for the Telegram Mini App: catalog, cart and checkout stay under /tg-mini-app. */
import type { StoreSurface } from '@/features/store/lib/store-surface'
import { TG_MINI_APP_ORDERS_BASE, TG_MINI_APP_STORE_BASE } from './telegram-mini-app-paths'

export const TG_MINI_APP_STORE_SURFACE: StoreSurface = {
  id: 'tg-mini-app',
  basePath: TG_MINI_APP_STORE_BASE,
  ordersPath: TG_MINI_APP_ORDERS_BASE,
}
