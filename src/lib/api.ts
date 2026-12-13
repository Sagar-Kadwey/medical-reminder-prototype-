// Medical Reminder — Firebase Edition (v2.0.0)
import { auth } from './firebase';

// In-memory session token fallback (never persisted to localStorage/sessionStorage).
// Persistent sessions across page reloads are maintained by the server-issued HttpOnly cookie.
let inMemorySessionToken: string | null = null;

export function setSessionToken(token: string | null): void {
  inMemorySessionToken = token;
}

export function getSessionToken(): string | null {
  return inMemorySessionToken;
}

async function buildAuthHeaders(
  initialHeaders: HeadersInit | undefined,
  body: BodyInit | null | undefined,
  forceFirebaseRefresh: boolean,
): Promise<Headers> {
  const headers = new Headers(initialHeaders || {});
  headers.set('X-Requested-With', 'XMLHttpRequest');

  if (inMemorySessionToken) {
    headers.set('Authorization', `Bearer ${inMemorySessionToken}`);
  } else if (auth.currentUser) {
    const token = await auth.currentUser.getIdToken(forceFirebaseRefresh);
    headers.set('Authorization', `Bearer ${token}`);
  }

  if (!(body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  return headers;
}

async function executeAuthorizedFetch(
  path: string,
  options: RequestInit,
  forceFirebaseRefresh: boolean,
): Promise<Response> {
  const headers = await buildAuthHeaders(options.headers, options.body, forceFirebaseRefresh);

  return fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  });
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  let res = await executeAuthorizedFetch(path, options, false);

  if (res.status === 401 && !inMemorySessionToken && auth.currentUser) {
    res = await executeAuthorizedFetch(path, options, true);
  }

  if (!res.ok) {
    let errMsg = `Request failed (${res.status})`;
    try {
      const json = await res.json();
      if (json?.error) errMsg = json.error;
    } catch {
      // ignore parse failure
    }
    throw new Error(errMsg);
  }

  return (await res.json()) as T;
}

export async function fetchPrivatePrescriptionUrl(fileId: number): Promise<string> {
  const fetchWithAuth = async (forceFirebaseRefresh: boolean) => {
    const headers = new Headers({ 'X-Requested-With': 'XMLHttpRequest' });
    if (inMemorySessionToken) {
      headers.set('Authorization', `Bearer ${inMemorySessionToken}`);
    } else if (auth.currentUser) {
      const token = await auth.currentUser.getIdToken(forceFirebaseRefresh);
      headers.set('Authorization', `Bearer ${token}`);
    }
    return fetch(`/api/prescriptions/${fileId}`, {
      headers,
      credentials: 'include',
    });
  };

  let res = await fetchWithAuth(false);
  if (res.status === 401 && !inMemorySessionToken && auth.currentUser) {
    res = await fetchWithAuth(true);
  }

  if (!res.ok) {
    throw new Error('Failed to load private prescription image.');
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}
