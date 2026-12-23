import { auth } from '../firebase';

/**
 * Authenticated fetch wrapper that automatically attaches the active Firebase
 * ID token (`Authorization: Bearer ...`) and preserves caller headers safely.
 */
export async function authorizedFetch(
  input: RequestInfo | URL,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(init.headers || {});
  try {
    const user = auth?.currentUser;
    if (user) {
      const token = await user.getIdToken();
      if (token && !headers.has('Authorization')) {
        headers.set('Authorization', `Bearer ${token}`);
      }
    }
  } catch {
    // Allow call to proceed so offline / fallback handlers or 401 responses behave cleanly
  }

  return fetch(input, {
    ...init,
    headers,
  });
}
