import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { clearStoredSessionToken, sessionFetch, storeSessionToken } from './session-token'

export type AuthUser = { id: string; email: string; name: string | null }
export type AuthSession = { user: AuthUser }
type AuthResponse = AuthSession & { sessionToken?: string }

type AuthContextValue = {
  session: AuthSession | null
  loading: boolean
  signIn: (email: string, password: string) => Promise<void>
  signUp: (email: string, password: string, name?: string) => Promise<void>
  signOut: () => Promise<void>
  refresh: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

async function authRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await sessionFetch(`/api/auth${path}`, {
    credentials: 'include',
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  })
  const body = await res.json().catch(() => null)
  if (!res.ok) {
    if (res.status === 401) clearStoredSessionToken()
    const message =
      body && typeof body === 'object' && 'error' in body
        ? String((body as { error: unknown }).error)
        : `Request failed (${res.status})`
    throw new Error(message)
  }
  return body as T
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    try {
      setSession(await authRequest<AuthSession>('/session'))
    } catch {
      setSession(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  /**
   * The sign-in response only proves the server accepted the password. Read the
   * session back so a browser (or proxy) that dropped the cookie is handled
   * explicitly: when the server handed us a token (preview host only), keep it
   * and retry over the header; otherwise the session is genuinely lost.
   */
  const adoptSession = useCallback(async (token?: string) => {
    try {
      setSession(await authRequest<AuthSession>('/session'))
      clearStoredSessionToken()
      return
    } catch {
      if (!token) {
        setSession(null)
        throw new Error(
          'Signed in, but this browser did not keep the session cookie. If you are viewing Spendly through a proxy that strips cookies, open it on its own origin.',
        )
      }
    }

    storeSessionToken(token)
    try {
      setSession(await authRequest<AuthSession>('/session'))
    } catch {
      clearStoredSessionToken()
      setSession(null)
      throw new Error('Signed in, but the session could not be restored. Please try again.')
    }
  }, [])

  const signIn = useCallback(
    async (email: string, password: string) => {
      clearStoredSessionToken()
      const { sessionToken } = await authRequest<AuthResponse>('/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      })
      await adoptSession(sessionToken)
    },
    [adoptSession],
  )

  const signUp = useCallback(
    async (email: string, password: string, name?: string) => {
      clearStoredSessionToken()
      const { sessionToken } = await authRequest<AuthResponse>('/signup', {
        method: 'POST',
        body: JSON.stringify({ email, password, name }),
      })
      await adoptSession(sessionToken)
    },
    [adoptSession],
  )

  const signOut = useCallback(async () => {
    try {
      await authRequest('/logout', { method: 'POST' })
    } finally {
      clearStoredSessionToken()
      setSession(null)
    }
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({ session, loading, signIn, signUp, signOut, refresh }),
    [session, loading, signIn, signUp, signOut, refresh],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>')
  return context
}
