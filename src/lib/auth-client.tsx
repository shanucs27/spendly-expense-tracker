import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

export type AuthUser = { id: string; email: string; name: string | null }
export type AuthSession = { user: AuthUser }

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
  const res = await fetch(`/api/auth${path}`, {
    credentials: 'include',
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  })
  const body = await res.json().catch(() => null)
  if (!res.ok) {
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
   * session back so a browser (or proxy) that dropped the cookie shows an error
   * instead of silently bouncing to the form.
   */
  const adoptSession = useCallback(async () => {
    try {
      setSession(await authRequest<AuthSession>('/session'))
    } catch {
      setSession(null)
      throw new Error(
        'Signed in, but this browser did not keep the session cookie. If you are viewing Spendly through a proxy that strips cookies, open it on its own origin.',
      )
    }
  }, [])

  const signIn = useCallback(
    async (email: string, password: string) => {
      await authRequest<AuthSession>('/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      })
      await adoptSession()
    },
    [adoptSession],
  )

  const signUp = useCallback(
    async (email: string, password: string, name?: string) => {
      await authRequest<AuthSession>('/signup', {
        method: 'POST',
        body: JSON.stringify({ email, password, name }),
      })
      await adoptSession()
    },
    [adoptSession],
  )

  const signOut = useCallback(async () => {
    try {
      await authRequest('/logout', { method: 'POST' })
    } finally {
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
