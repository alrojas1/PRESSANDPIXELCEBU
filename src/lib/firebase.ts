import { getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  User,
} from 'firebase/auth';
import {
  doc,
  type Firestore,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.activity',
  'https://www.googleapis.com/auth/drive.activity.readonly',
  'https://www.googleapis.com/auth/drive.appdata',
  'https://www.googleapis.com/auth/drive.apps.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.install',
  'https://www.googleapis.com/auth/drive.meet.readonly',
  'https://www.googleapis.com/auth/drive.metadata',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
  'https://www.googleapis.com/auth/drive.photos.readonly',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.scripts',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/spreadsheets.readonly',
  'https://www.googleapis.com/auth/calendar',
  'https://www.googleapis.com/auth/calendar.acls',
  'https://www.googleapis.com/auth/calendar.acls.readonly',
  'https://www.googleapis.com/auth/calendar.app.created',
  'https://www.googleapis.com/auth/calendar.calendarlist',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/calendar.calendars',
  'https://www.googleapis.com/auth/calendar.calendars.readonly',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.events.freebusy',
  'https://www.googleapis.com/auth/calendar.events.owned',
  'https://www.googleapis.com/auth/calendar.events.owned.readonly',
  'https://www.googleapis.com/auth/calendar.events.public.readonly',
  'https://www.googleapis.com/auth/calendar.events.readonly',
  'https://www.googleapis.com/auth/calendar.freebusy',
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/calendar.settings.readonly',
] as const;

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);

const firestoreDatabaseId =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
  'ai-studio-presspixelcebu-92bfdf60-a0e1-423a-bfb3-0afd0071d816';

function createFirestoreDb(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firestoreDatabaseId);
  }
}

export const db: Firestore = createFirestoreDb();
export const auth = getAuth(app);

const basicProvider = new GoogleAuthProvider();
basicProvider.setCustomParameters({ prompt: 'select_account' });

const workspaceProvider = new GoogleAuthProvider();
for (const scope of WORKSPACE_SCOPES) {
  workspaceProvider.addScope(scope);
}

// Keep Workspace OAuth access tokens strictly in memory (never localStorage/sessionStorage).
let isSigningIn = false;
let cachedAccessToken: string | null = null;
let cachedTokenUid: string | null = null;
const tokenListeners = new Set<(token: string | null) => void>();

function notifyTokenListeners(token: string | null) {
  for (const listener of tokenListeners) {
    listener(token);
  }
}

export function subscribeAccessToken(listener: (token: string | null) => void): () => void {
  tokenListeners.add(listener);
  return () => {
    tokenListeners.delete(listener);
  };
}

export function isFirestoreOfflineError(error: unknown): boolean {
  if (!error) return false;
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  if (code === 'unavailable') return true;
  const rawMessage = error instanceof Error ? error.message : String(error);
  const lower = rawMessage.toLowerCase();
  return (
    lower.includes('the client is offline') ||
    lower.includes('could not reach cloud firestore backend') ||
    lower.includes('code=unavailable') ||
    lower.includes('[unavailable]') ||
    lower.includes('network-request-failed')
  );
}

let pendingConnectionTest: Promise<boolean> | null = null;

async function runConnectionCheck(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code)
        : '';
    const message = error instanceof Error ? error.message : String(error);
    // Security rule denial on the probe path confirms the Cloud Firestore backend is reachable.
    if (code === 'permission-denied' || /missing or insufficient permissions/i.test(message)) {
      return true;
    }
    if (isFirestoreOfflineError(error) || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      console.warn('Cloud Firestore backend currently unreachable; operating in offline-first mode.');
      return false;
    }
    console.error('Please check your Firebase configuration.', error);
    return false;
  }
}

export async function testConnection(forceRefresh = false): Promise<boolean> {
  if (forceRefresh && typeof navigator !== 'undefined' && !navigator.onLine) {
    return false;
  }
  if (!pendingConnectionTest || forceRefresh) {
    pendingConnectionTest = runConnectionCheck().finally(() => {
      pendingConnectionTest = null;
    });
  }
  return pendingConnectionTest;
}

void testConnection();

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
        auth.currentUser?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
        })) || [],
    },
    operationType,
    path,
  };
  if (isFirestoreOfflineError(error)) {
    console.warn('Firestore Offline Notice: ', JSON.stringify(errInfo));
  } else {
    console.error('Firestore Error: ', JSON.stringify(errInfo));
  }
  throw new Error(JSON.stringify(errInfo));
}

export function formatGoogleAuthError(
  error: unknown,
  requestWorkspaceScopes = false
): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  const rawMessage = error instanceof Error ? error.message : String(error ?? '');
  const lower = rawMessage.toLowerCase();

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Google sign-in window was closed before completing.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Pop-up blocked by your browser. Please allow pop-ups for this site and try again.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'This app domain is not yet listed under Firebase Authentication Authorized Domains.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error during Google sign-in. Check your connection and try again.';
  }
  if (code === 'auth/account-exists-with-different-credential') {
    return 'An account already exists with this email using a different sign-in method.';
  }
  if (
    lower.includes('access_denied') ||
    lower.includes('has not completed the google verification') ||
    lower.includes('restricted') ||
    lower.includes('test user')
  ) {
    return requestWorkspaceScopes
      ? 'Google blocked Drive/Sheets/Calendar access for this account. Add this email as a Test user under Google Cloud Console → OAuth consent screen, or use standard Sign in for studio cloud sync.'
      : 'Google blocked sign-in for this account. Make sure this email is added under Google Cloud Console → OAuth consent screen → Test users.';
  }
  return rawMessage || 'Google sign-in was cancelled or failed.';
}

export const initAuth = (
  onUserChange?: (user: User | null, accessToken: string | null) => void
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedTokenUid && cachedTokenUid !== user.uid) {
        cachedAccessToken = null;
        cachedTokenUid = null;
        notifyTokenListeners(null);
      } else if (!isSigningIn && !cachedAccessToken) {
        cachedAccessToken = null;
        cachedTokenUid = null;
      }
      onUserChange?.(user, cachedAccessToken);
    } else {
      cachedAccessToken = null;
      cachedTokenUid = null;
      notifyTokenListeners(null);
      onUserChange?.(null, null);
    }
  });
};

export const googleSignIn = async (
  requestWorkspaceScopes = false,
  loginHint?: string
): Promise<{ user: User; accessToken: string | null }> => {
  try {
    isSigningIn = true;
    const hint = loginHint?.trim();
    if (requestWorkspaceScopes) {
      const params: Record<string, string> = { prompt: 'consent select_account' };
      if (hint) params.login_hint = hint;
      workspaceProvider.setCustomParameters(params);
      const result = await signInWithPopup(auth, workspaceProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (!credential?.accessToken) {
        throw new Error(
          'Signed in, but Google did not grant Drive, Sheets, or Calendar permissions. Try clicking Connect again and approving access.'
        );
      }
      cachedAccessToken = credential.accessToken;
      cachedTokenUid = result.user.uid;
      notifyTokenListeners(cachedAccessToken);
      return { user: result.user, accessToken: cachedAccessToken };
    }

    // Standard Firebase Google Sign-In without 32 Workspace scopes so studio members
    // can sign in immediately without hitting Google Workspace OAuth consent blocks.
    const params: Record<string, string> = { prompt: 'select_account' };
    if (hint) params.login_hint = hint;
    basicProvider.setCustomParameters(params);
    const result = await signInWithPopup(auth, basicProvider);
    if (cachedTokenUid !== result.user.uid) {
      cachedAccessToken = null;
      cachedTokenUid = null;
      notifyTokenListeners(null);
    }
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
};

export const getAccessToken = async (): Promise<string | null> => {
  return cachedAccessToken;
};

export const clearAccessToken = () => {
  cachedAccessToken = null;
  cachedTokenUid = null;
  notifyTokenListeners(null);
};

export const logout = async (): Promise<void> => {
  cachedAccessToken = null;
  cachedTokenUid = null;
  notifyTokenListeners(null);
  await auth.signOut();
};
