import { useEffect, useState } from 'react'
import { Check, Loader2, LogOut, Wallet } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { LoginScreen } from '@/components/LoginScreen'
import { DashboardScreen } from '@/screens/DashboardScreen'
import { AuthProvider, useAuth } from '@/lib/auth-client'

function SplashScreen() {
  return (
    <div className="grid min-h-screen place-items-center bg-[oklch(0.985_0.004_250)]">
      <div className="flex flex-col items-center gap-3 text-muted-foreground" role="status">
        <span className="grid h-12 w-12 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-500/25">
          <Wallet className="h-6 w-6" />
        </span>
        <span className="flex items-center gap-2 text-sm">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading Spendly…
        </span>
      </div>
    </div>
  )
}

function AppShell() {
  const { session, loading, signOut, refresh } = useAuth()
  const [headerActionsHost, setHeaderActionsHost] = useState<HTMLDivElement | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 2600)
    return () => clearTimeout(timer)
  }, [toast])

  if (loading) return <SplashScreen />
  if (!session) return <LoginScreen />

  const { user } = session
  const initial = (user.name?.trim() || user.email).slice(0, 1).toUpperCase()

  return (
    <div className="min-h-screen bg-[oklch(0.985_0.004_250)] text-foreground">
      <div className="pointer-events-none fixed inset-x-0 top-0 h-72 bg-gradient-to-b from-indigo-500/10 via-violet-500/5 to-transparent" />

      <div className="relative mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-500/25">
              <Wallet className="h-5 w-5" />
            </span>
            <div>
              <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Spendly</h1>
              <p className="text-xs text-muted-foreground sm:text-sm">Personal expense tracker</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <nav aria-label="Primary" />
            <div ref={setHeaderActionsHost} className="flex items-center gap-2" />

            <DropdownMenu>
              <DropdownMenuTrigger
                aria-label="Account menu"
                className="grid h-10 w-10 place-items-center rounded-full border bg-background text-sm font-semibold text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                {initial}
              </DropdownMenuTrigger>
              <DropdownMenuContent className="w-56">
                <div className="flex flex-col px-2 py-1.5">
                  <span className="truncate text-sm font-medium">{user.name || 'Your account'}</span>
                  <span className="truncate text-xs text-muted-foreground">{user.email}</span>
                </div>
                <div className="my-1 h-px bg-border" />
                <DropdownMenuItem onClick={() => void signOut()} className="gap-2">
                  <LogOut className="h-4 w-4" /> Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main>
          <DashboardScreen
            userId={user.id}
            headerActionsHost={headerActionsHost}
            onNotify={setToast}
            onUnauthorized={() => void refresh()}
          />
        </main>
      </div>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full border bg-popover px-4 py-2 text-sm shadow-lg"
        >
          <span className="grid h-5 w-5 place-items-center rounded-full bg-emerald-500/15 text-emerald-600">
            <Check className="h-3.5 w-3.5" />
          </span>
          {toast}
        </div>
      )}
    </div>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  )
}
