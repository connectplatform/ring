// Import Firebase scripts
importScripts('https://www.gstatic.com/firebasejs/12.9.0/firebase-app-compat.js')
importScripts('https://www.gstatic.com/firebasejs/12.9.0/firebase-messaging-compat.js')

// Per-clone Firebase web config.
// A service worker cannot read process.env, so each clone serves its own config from
// GET /api/firebase-messaging-config (app/api/firebase-messaging-config/route.ts), which
// assigns self.RING_FIREBASE_CONFIG from that clone's NEXT_PUBLIC_FIREBASE_* build values.
// There is intentionally NO hardcoded fallback: a clone must never run on another project's
// Firebase. If the config is missing the worker skips Firebase init and stays a safe no-op.
try {
  importScripts('/api/firebase-messaging-config')
} catch (error) {
  console.warn('FCM SW: Firebase config script unavailable:', error)
}

const getFirebaseConfig = () => {
  const config = self.RING_FIREBASE_CONFIG
  if (config && config.apiKey && config.projectId && config.appId && config.messagingSenderId) {
    return config
  }
  return null
};

// Initialize Firebase conditionally
let messaging = null;
try {
  const firebaseConfig = getFirebaseConfig();
  if (firebaseConfig) {
    firebase.initializeApp(firebaseConfig);
    messaging = firebase.messaging();
    console.log('FCM SW: Firebase initialized successfully');
  } else {
    console.warn('FCM SW: no per-clone Firebase config; FCM disabled in this worker');
  }
} catch (error) {
  console.warn('FCM SW: Firebase initialization failed:', error);
  // Service worker will still register but FCM features won't work
}

// Data-only CALL_INVITE / GAME_REQUEST: this handler shows the OS banner.
// Generic FCM payloads include `notification` — the browser already displayed those; do not show again.
if (messaging) {
  messaging.onBackgroundMessage((payload) => {
    console.log('Background message received:', payload)
    const type = payload.data?.type
    const alreadyDisplayed = Boolean(payload.notification?.title)

    if (type === 'call_invite') {
      return showCallInviteNotification(payload)
    }
    if (type === 'go_to_class') {
      return showGoToClassNotification(payload)
    }
    if (type === 'game_request') {
      return showGameRequestNotification(payload)
    }
    if (alreadyDisplayed) {
      return
    }
    return showDefaultNotification(payload)
  })
}

// Enhanced notification click handler with React 19 navigation
self.addEventListener('notificationclick', (event) => {
  console.log('Notification clicked:', event)

  event.notification.close()

  if (event.action === 'dismiss') {
    return
  }

  // Enhanced click action handling
  const clickAction = event.notification.data?.clickAction || 
                     event.notification.data?.url || 
                     getActionUrlByType(event.notification.data?.type) ||
                     '/'
  
  event.waitUntil(
    clients.matchAll({ 
      type: 'window', 
      includeUncontrolled: true 
    }).then((clientList) => {
        // Enhanced window matching logic
        for (const client of clientList) {
          // Check for exact URL match or same origin
          if (client.url === clickAction && 'focus' in client) {
            return client.focus()
          }
          
          // If we have a Ring app window open, navigate to the action
          if (client.url.includes(self.location.origin) && 'navigate' in client) {
            client.focus()
            return client.navigate(clickAction)
          }
        }

        // Open new window if no suitable client found
        if (clients.openWindow) {
          return clients.openWindow(clickAction)
        }
      })
  )

  // Track notification engagement
  trackNotificationEngagement(event.notification, 'click', event.action)
})

// Enhanced notification close handler
self.addEventListener('notificationclose', (event) => {
  console.log('Notification closed:', event)
  
  // Track notification dismissal
  trackNotificationEngagement(event.notification, 'dismiss')
  
  // Optional: Send dismissal analytics to server
  if (event.notification.data?.trackDismissal) {
    event.waitUntil(
      fetch('/api/notifications/track', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'dismiss',
          notificationId: event.notification.data.notificationId,
          timestamp: Date.now(),
          type: event.notification.data.type
        })
      }).catch(error => {
        console.error('Error tracking notification dismissal:', error)
      })
    )
  }
})

// FCM SDK already consumes `push` when messaging initialized. A second listener
// would duplicate OS banners on Chrome. Keep this only as a fallback if Firebase init failed.
if (!messaging) {
self.addEventListener('push', (event) => {
  if (!event.data) return

  console.log('Push event received:', event.data.text())
  
  try {
    const payload = event.data.json()
    
    // Custom handling for different notification types
    const notificationPromise = handleNotificationByType(payload)
    
    if (notificationPromise) {
      event.waitUntil(notificationPromise)
    }
    
  } catch (error) {
    console.error('Error handling push event:', error)
    
    // Fallback notification
    event.waitUntil(
      self.registration.showNotification('Ring Notification', {
        body: 'You have a new notification',
        icon: '/icons/notification-icon.png',
        tag: 'fallback'
      })
    )
  }
})
}

// Helper function to handle different notification types
function handleNotificationByType(payload) {
  const type = payload.type || payload.data?.type

  switch (type) {
    case 'chat':
      return showChatNotification(payload)
    case 'opportunity':
      return showOpportunityNotification(payload)
    case 'news':
      return showNewsNotification(payload)
    case 'entity':
      return showEntityNotification(payload)
    case 'admin':
      return showAdminNotification(payload)
    case 'call_invite':
      return showCallInviteNotification(payload)
    case 'go_to_class':
      return showGoToClassNotification(payload)
    case 'game_request':
      return showGameRequestNotification(payload)
    default:
      return showDefaultNotification(payload)
  }
}

function showGoToClassNotification(payload) {
  const data = payload.data || payload
  const clickAction = data.clickAction || data.actionUrl || '/school'
  const tag = data.tag || `go_to_class-${data.classId || Date.now()}`
  return self.registration.showNotification(
    payload.title || payload.notification?.title || data.title || 'Go to class',
    {
      body: payload.body || payload.notification?.body || data.body || 'Your class is open',
      icon: payload.icon || '/icons/notification-icon.png',
      badge: payload.badge || '/icons/badge-icon.png',
      data: { ...data, clickAction, type: 'go_to_class' },
      requireInteraction: true,
      tag,
      renotify: true,
    },
  )
}

function showCallInviteNotification(payload) {
  const data = payload.data || payload
  const clickAction = data.clickAction || data.actionUrl || '/messages'
  const tag = data.tag || `call_invite-${data.callId || Date.now()}`
  return self.registration.showNotification(
    payload.title || payload.notification?.title || data.title || 'Incoming call',
    {
      body: payload.body || payload.notification?.body || data.body || 'Open Messages to answer',
      icon: payload.icon || '/icons/notification-icon.png',
      badge: payload.badge || '/icons/badge-icon.png',
      data: { ...data, clickAction, type: 'call_invite' },
      requireInteraction: true,
      tag,
      renotify: true,
    },
  )
}

function showGameRequestNotification(payload) {
  const data = payload.data || payload
  const clickAction = data.clickAction || data.actionUrl || '/games'
  const tag = data.tag || `game_request-${data.sessionId || Date.now()}`
  return self.registration.showNotification(
    payload.title || payload.notification?.title || data.title || 'Game challenge',
    {
      body: payload.body || payload.notification?.body || data.body || 'Open Games to accept',
      icon: payload.icon || '/icons/notification-icon.png',
      badge: payload.badge || '/icons/badge-icon.png',
      data: { ...data, clickAction, type: 'game_request' },
      requireInteraction: true,
      tag,
    },
  )
}

// Enhanced notification handlers for different types
function showChatNotification(payload) {
  const options = {
    body: `New message from ${payload.senderName}`,
    icon: '/icons/chat-icon.png',
    badge: '/icons/badge-icon.png',
    data: payload,
    actions: [
      { action: 'reply', title: 'Reply', icon: '/icons/reply-icon.png' },
      { action: 'view', title: 'View Chat', icon: '/icons/view-icon.png' }
    ],
    requireInteraction: true,
    tag: `chat-${payload.chatId}`,
    vibrate: [100, 50, 100]
  }
  
  return self.registration.showNotification('New Message', options)
}

function showOpportunityNotification(payload) {
  const options = {
    body: payload.message || 'New opportunity available',
    icon: '/icons/opportunity-icon.png',
    badge: '/icons/badge-icon.png',
    data: payload,
    actions: [
      { action: 'view', title: 'View Opportunity', icon: '/icons/view-icon.png' },
      { action: 'apply', title: 'Apply Now', icon: '/icons/apply-icon.png' }
    ],
    requireInteraction: payload.priority === 'urgent',
    tag: `opportunity-${payload.opportunityId}`,
    image: payload.image
  }
  
  return self.registration.showNotification('New Opportunity', options)
}

function showNewsNotification(payload) {
  const options = {
    body: payload.excerpt || payload.message,
    icon: '/icons/news-icon.png',
    badge: '/icons/badge-icon.png',
    data: payload,
    actions: [
      { action: 'view', title: 'Read Article', icon: '/icons/read-icon.png' }
    ],
    tag: `news-${payload.newsId}`,
    image: payload.featured_image
  }
  
  return self.registration.showNotification('Breaking News', options)
}

function showEntityNotification(payload) {
  const options = {
    body: payload.message || 'Entity update available',
    icon: '/icons/entity-icon.png',
    badge: '/icons/badge-icon.png',
    data: payload,
    actions: [
      { action: 'view', title: 'View Entity', icon: '/icons/view-icon.png' }
    ],
    tag: `entity-${payload.entityId}`
  }
  
  return self.registration.showNotification('Entity Update', options)
}

function showAdminNotification(payload) {
  const options = {
    body: payload.message || 'Admin action required',
    icon: '/icons/admin-icon.png',
    badge: '/icons/badge-icon.png',
    data: payload,
    actions: [
      { action: 'view', title: 'View Admin Panel', icon: '/icons/admin-icon.png' }
    ],
    requireInteraction: true,
    tag: `admin-${payload.id}`,
    vibrate: [200, 100, 200, 100, 200]
  }
  
  return self.registration.showNotification('Admin Alert', options)
}

function showDefaultNotification(payload) {
  const data = payload.data || payload
  const clickAction = data.clickAction || data.url || '/'
  const options = {
    body: payload.body || payload.notification?.body || payload.message || 'You have a new notification',
    icon: payload.icon || '/icons/notification-icon.png',
    badge: payload.badge || '/icons/badge-icon.png',
    data: { ...data, clickAction },
    actions: [
      { action: 'view', title: 'View', icon: '/icons/view-icon.png' }
    ],
    tag: payload.tag || data.tag || 'default',
    requireInteraction: data.type === 'call_invite' || data.type === 'go_to_class',
  }
  
  return self.registration.showNotification(
    payload.title || payload.notification?.title || 'Ring Notification',
    options,
  )
}

// Helper function to get action URL by notification type
function getActionUrlByType(type) {
  const typeUrls = {
    chat: '/messages',
    call_invite: '/messages',
    go_to_class: '/school',
    game_request: '/games',
    opportunity: '/opportunities',
    news: '/news',
    entity: '/entities',
    admin: '/admin',
    notification: '/notifications'
  }
  
  return typeUrls[type] || '/notifications'
}

// Enhanced tracking function
function trackNotificationEngagement(notification, action, actionType = null) {
  const trackingData = {
    action,
    actionType,
    notificationId: notification.data?.notificationId,
    type: notification.data?.type,
    timestamp: Date.now(),
    userAgent: navigator.userAgent
  }
  
  // Store in IndexedDB for offline tracking
  storeEngagementData(trackingData).catch(console.error)
}

// Enhanced sync events for offline functionality
self.addEventListener('sync', (event) => {
  switch (event.tag) {
    case 'background-sync':
      event.waitUntil(syncPendingActions())
      break
    case 'notification-engagement':
      event.waitUntil(syncEngagementTracking())
      break
    default:
      console.log('Unknown sync event:', event.tag)
  }
})

// Enhanced sync functions
async function syncPendingActions() {
  try {
    console.log('Syncing pending actions...')
    
    // Get pending actions from IndexedDB
    const pendingActions = await getPendingActions()
    
    for (const action of pendingActions) {
      try {
        await processPendingAction(action)
        await removePendingAction(action.id)
      } catch (error) {
        console.error('Error processing pending action:', error)
      }
    }
    
  } catch (error) {
    console.error('Error syncing pending actions:', error)
  }
}

async function syncEngagementTracking() {
  try {
    console.log('Syncing engagement tracking...')
    
    const pendingEngagement = await getPendingEngagement()
    
    if (pendingEngagement.length > 0) {
      await fetch('/api/notifications/engagement', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ events: pendingEngagement })
      })
      
      await clearPendingEngagement()
    }
    
  } catch (error) {
    console.error('Error syncing engagement tracking:', error)
  }
}

// IndexedDB helper functions for offline support
async function storeEngagementData(data) {
  // Implementation for storing engagement data in IndexedDB
  console.log('Storing engagement data:', data)
}

async function getPendingActions() {
  // Implementation for retrieving pending actions from IndexedDB
  return []
}

async function processPendingAction(action) {
  // Implementation for processing pending actions
  console.log('Processing pending action:', action)
}

async function removePendingAction(actionId) {
  // Implementation for removing processed actions
  console.log('Removing pending action:', actionId)
}

async function getPendingEngagement() {
  // Implementation for retrieving pending engagement data
  return []
}

async function clearPendingEngagement() {
  // Implementation for clearing processed engagement data
  console.log('Clearing pending engagement data')
} 