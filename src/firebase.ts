import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
} from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const storage = getStorage(app);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration (client is offline).');
      return false;
    }
    // Permission denied on default-deny test doc confirms server reachability
    return true;
  }
}

export const firebaseProjectId = firebaseConfig.projectId;
export const firebaseDatabaseId = firebaseConfig.firestoreDatabaseId;
export const firebaseUpgradeDialogUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data?openUpgradeDialog=true`;
export const firebasePricingUrl = 'https://firebase.google.com/pricing#cloud-firestore';

export function isFirestoreQuotaError(error: unknown): boolean {
  const raw = (
    error instanceof Error
      ? `${(error as { code?: string }).code || ''} ${error.message}`
      : String(error || '')
  ).toLowerCase();
  return (
    raw.includes('quota limit exceeded') ||
    raw.includes('quota exceeded') ||
    raw.includes('free daily read units') ||
    raw.includes('resource-exhausted') ||
    raw.includes('quota-exceeded') ||
    raw.includes('الحد اليومي المجاني') ||
    raw.includes('firestore free tier') ||
    raw.includes('daily free-tier firestore')
  );
}

export function formatFirestoreQuotaError(): {
  messageAr: string;
  messageEn: string;
  upgradeUrl: string;
  pricingUrl: string;
} {
  return {
    messageAr:
      'تم استهلاك الحد اليومي المجاني لقراءات قاعدة بيانات السحابة (Firestore Free Tier) لليوم. بياناتك ومحفوظات الموبايل والكمبيوتر آمنة وتعمل بالكامل محلياً، وستعود المزامنة تلقائياً عند إعادة تعيين الحصة غداً أو بعد الترقية.',
    messageEn:
      'Daily free-tier Firestore read quota exceeded. Your local PC & Mobile data remains safe and fully functional offline; quota resets automatically tomorrow or upon upgrading.',
    upgradeUrl: firebaseUpgradeDialogUrl,
    pricingUrl: firebasePricingUrl,
  };
}

export interface ParsedAuthError {
  code: string;
  isUnauthorizedDomain: boolean;
  isPopupBlocked: boolean;
  isCancelledPopup?: boolean;
  hostname: string;
  authorizedDomainsUrl: string;
  messageAr: string;
  messageEn: string;
}

export function formatFirebaseAuthError(err: unknown): ParsedAuthError {
  const raw = err instanceof Error ? err.message : String(err || 'Auth error');
  const code = (err as { code?: string } | null)?.code || '';
  const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
  const authorizedDomainsUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/settings`;

  const isUnauthorizedDomain =
    code === 'auth/unauthorized-domain' || raw.includes('auth/unauthorized-domain');
  const isPopupBlocked =
    code === 'auth/popup-blocked' || raw.includes('auth/popup-blocked');
  const isCancelledPopup =
    code === 'auth/cancelled-popup-request' ||
    raw.includes('auth/cancelled-popup-request') ||
    code === 'auth/popup-closed-by-user' ||
    raw.includes('auth/popup-closed-by-user');

  if (isUnauthorizedDomain) {
    return {
      code: 'auth/unauthorized-domain',
      isUnauthorizedDomain: true,
      isPopupBlocked: false,
      isCancelledPopup: false,
      hostname,
      authorizedDomainsUrl,
      messageAr:
        hostname === '127.0.0.1'
          ? 'العنوان الحالي (127.0.0.1) غير معتمد لتسجيل دخول جوجل — اضغط الزر المجاور لفتح البرنامج على (localhost) لتعمل المزامنة فوراً.'
          : `النطاق الحالي (${hostname}) غير مضاف في النطاقات المعتمدة في Firebase Auth. أضفه من إعدادات Firebase أو استخدم نسخة localhost / الرابط المعتمد.`,
      messageEn:
        hostname === '127.0.0.1'
          ? '127.0.0.1 is not authorized by Firebase Auth. Switch to localhost to sign in and sync immediately.'
          : `Domain "${hostname}" is not in Firebase Auth Authorized Domains.`,
    };
  }

  if (isPopupBlocked) {
    return {
      code: 'auth/popup-blocked',
      isUnauthorizedDomain: false,
      isPopupBlocked: true,
      isCancelledPopup: false,
      hostname,
      authorizedDomainsUrl,
      messageAr: 'المتصفح حظر نافذة تسجيل دخول جوجل — يرجى السماح بالنوافذ المنبثقة (Pop-ups) لهذا الموقع والمحاولة مرة أخرى.',
      messageEn: 'Browser blocked the Google Sign-In popup. Please allow pop-ups and retry.',
    };
  }

  if (isCancelledPopup) {
    return {
      code: code || 'auth/cancelled-popup-request',
      isUnauthorizedDomain: false,
      isPopupBlocked: false,
      isCancelledPopup: true,
      hostname,
      authorizedDomainsUrl,
      messageAr: 'تم إلغاء أو إغلاق نافذة تسجيل الدخول قبل إتمامها. يمكنك المحاولة مرة أخرى.',
      messageEn: 'Google Sign-In popup was closed or superseded before completion.',
    };
  }

  return {
    code: code || 'auth/unknown',
    isUnauthorizedDomain: false,
    isPopupBlocked: false,
    isCancelledPopup: false,
    hostname,
    authorizedDomainsUrl,
    messageAr: raw,
    messageEn: raw,
  };
}

let pendingGoogleSignIn: Promise<User> | null = null;

export async function signInWithGooglePopup(): Promise<User> {
  if (pendingGoogleSignIn) {
    return pendingGoogleSignIn;
  }
  pendingGoogleSignIn = signInWithPopup(auth, googleProvider)
    .then((result) => result.user)
    .finally(() => {
      pendingGoogleSignIn = null;
    });
  return pendingGoogleSignIn;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

if (typeof window !== 'undefined' && typeof navigator !== 'undefined' && navigator.onLine) {
  void testConnection();
}

