const STORAGE_KEY = 'spendly.session-token'

/**
 * Only the public preview gateway strips `Set-Cookie`, and only there does the
 * sign-in response carry the session token for this store. On any other origin
 * nothing is ever written, so the cookie stays the single (HttpOnly) transport.
 */
export function readStoredSessionToken(): string | null {
  try {
    return sessionStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

export function storeSessionToken(token: string): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, token)
  } catch {
    // Storage can be blocked (private mode, third-party context); the cookie path still works.
  }
}

export function clearStoredSessionToken(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    // Nothing stored, nothing to clear.
  }
}

/**
 * The preview gateway strips every request header it does not recognise, so a
 * stored token cannot travel as `Authorization` there. It does forward request
 * bodies, so those requests go through `/api/session-rpc`, which re-dispatches
 * them with the token. Nothing is stored outside the preview, so a browser with
 * a working cookie never takes this path.
 */
export function sessionFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const token = readStoredSessionToken()
  if (!token) return fetch(path, init)

  const method = (init.method ?? 'GET').toUpperCase()
  const rawBody = typeof init.body === 'string' ? init.body : null

  return fetch('/api/session-rpc', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionToken: token,
      method,
      path: path.replace(/^\/api/, ''),
      body: rawBody === null ? undefined : (JSON.parse(rawBody) as unknown),
    }),
  })
}
