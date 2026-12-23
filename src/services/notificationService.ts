import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { createUuid } from '../domain/domainState';
import { V6_STORE_KEYS, idbGet, idbSet } from '../utils/storageEngine';

export type NotificationCategory =
  | 'publish'
  | 'status_change'
  | 'comment'
  | 'sla_overdue'
  | 'ir_update'
  | 'sync'
  | 'team';

export interface AppNotification {
  id: string;
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
  category: NotificationCategory;
  targetId?: string;
  targetTab?: 'table' | 'ir' | 'plan' | 'dashboard';
  read: boolean;
  createdAt: string;
}

const MAX_NOTIFICATIONS = 80;
const NOTIF_EVENT = 'gem-notifications-updated';

export function loadNotificationsSync(): AppNotification[] {
  try {
    const raw = localStorage.getItem(V6_STORE_KEYS.NOTIFICATIONS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function loadNotificationsAsync(): Promise<AppNotification[]> {
  const idbList = await idbGet<AppNotification[]>(V6_STORE_KEYS.NOTIFICATIONS);
  if (Array.isArray(idbList) && idbList.length > 0) return idbList;
  return loadNotificationsSync();
}

function saveNotificationsList(list: AppNotification[]): void {
  const trimmed = list.slice(0, MAX_NOTIFICATIONS);
  try {
    localStorage.setItem(V6_STORE_KEYS.NOTIFICATIONS, JSON.stringify(trimmed));
  } catch {
    // ignore quota error
  }
  void idbSet(V6_STORE_KEYS.NOTIFICATIONS, trimmed);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(NOTIF_EVENT, { detail: trimmed }));
  }
}

export function subscribeNotifications(listener: (list: AppNotification[]) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (ev: Event) => {
    const custom = ev as CustomEvent<AppNotification[]>;
    if (Array.isArray(custom.detail)) {
      listener(custom.detail);
    } else {
      listener(loadNotificationsSync());
    }
  };
  window.addEventListener(NOTIF_EVENT, handler);
  return () => window.removeEventListener(NOTIF_EVENT, handler);
}

export async function requestBrowserNotificationPermission(): Promise<'granted' | 'denied' | 'default' | 'unsupported'> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function getBrowserNotificationPermission(): 'granted' | 'denied' | 'default' | 'unsupported' {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

async function triggerBrowserPush(title: string, body: string, tag?: string): Promise<void> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
  if (Notification.permission !== 'granted') return;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag: tag || 'gem-alert',
        });
        return;
      }
    }
    new Notification(title, { body, icon: '/pwa-192x192.png', tag: tag || 'gem-alert' });
  } catch {
    // Non-fatal in sandboxed iframes
  }
}

export async function dispatchNotification(params: {
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
  category: NotificationCategory;
  targetId?: string;
  targetTab?: 'table' | 'ir' | 'plan' | 'dashboard';
  language?: 'ar' | 'en';
  pushDesktop?: boolean;
}): Promise<AppNotification> {
  const id = `notif-${createUuid().replace(/-/g, '').slice(0, 14)}`;
  const entry: AppNotification = {
    id,
    titleAr: params.titleAr,
    titleEn: params.titleEn,
    bodyAr: params.bodyAr,
    bodyEn: params.bodyEn,
    category: params.category,
    targetId: params.targetId,
    targetTab: params.targetTab,
    read: false,
    createdAt: new Date().toISOString(),
  };

  const existing = loadNotificationsSync();
  saveNotificationsList([entry, ...existing]);

  if (params.pushDesktop !== false) {
    const isAr = params.language !== 'en';
    void triggerBrowserPush(
      isAr ? entry.titleAr : entry.titleEn,
      isAr ? entry.bodyAr : entry.bodyEn,
      entry.targetId || entry.category
    );
  }

  const uid = auth.currentUser?.uid;
  if (uid && typeof navigator !== 'undefined' && navigator.onLine) {
    try {
      await setDoc(doc(db, 'users', uid, 'notifications', id), {
        id,
        ownerId: uid,
        titleAr: entry.titleAr.slice(0, 200),
        titleEn: entry.titleEn.slice(0, 200),
        bodyAr: entry.bodyAr.slice(0, 600),
        bodyEn: entry.bodyEn.slice(0, 600),
        category: entry.category,
        targetId: entry.targetId ? entry.targetId.slice(0, 120) : '',
        read: false,
        createdAt: serverTimestamp(),
      });
    } catch {
      // Non-fatal if rules/network aren't ready
    }
  }

  return entry;
}

export async function markNotificationRead(id: string): Promise<AppNotification[]> {
  const existing = loadNotificationsSync();
  const next = existing.map((n) => (n.id === id ? { ...n, read: true } : n));
  saveNotificationsList(next);

  const uid = auth.currentUser?.uid;
  if (uid && typeof navigator !== 'undefined' && navigator.onLine) {
    try {
      await updateDoc(doc(db, 'users', uid, 'notifications', id), { read: true });
    } catch {
      // ignore
    }
  }
  return next;
}

export function markAllNotificationsRead(): AppNotification[] {
  const existing = loadNotificationsSync();
  const next = existing.map((n) => ({ ...n, read: true }));
  saveNotificationsList(next);
  return next;
}

export function clearAllNotifications(): AppNotification[] {
  saveNotificationsList([]);
  return [];
}
