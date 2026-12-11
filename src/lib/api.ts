import { auth } from './firebase';

async function executeAuthorizedFetch(
  path: string,
  options: RequestInit,
  forceRefresh: boolean,
): Promise<Response> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Not signed in');
  }
  const token = await user.getIdToken(forceRefresh);

  const headers = new Headers(options.headers || {});
  headers.set('Authorization', `Bearer ${token}`);
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  return fetch(path, {
    ...options,
    headers,
  });
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  let res = await executeAuthorizedFetch(path, options, false);

  if (res.status === 401 && auth.currentUser) {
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
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Not signed in');
  }
  const fetchWithToken = async (forceRefresh: boolean) => {
    const token = await user.getIdToken(forceRefresh);
    return fetch(`/api/prescriptions/${fileId}`, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
  };

  let res = await fetchWithToken(false);
  if (res.status === 401 && auth.currentUser) {
    res = await fetchWithToken(true);
  }

  if (!res.ok) {
    throw new Error('Failed to load private prescription image.');
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}
