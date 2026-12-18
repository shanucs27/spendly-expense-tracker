import { useState, type FormEvent } from 'react'
import { AlertCircle, Loader2, Wallet } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/cn'
import { useAuth } from '@/lib/auth-client'

type Mode = 'sign-in' | 'sign-up'

export function LoginScreen() {
  const { signIn, signUp } = useAuth()
  const [mode, setMode] = useState<Mode>('sign-in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const isSignUp = mode === 'sign-up'

  function switchMode(next: Mode) {
    if (next === mode) return
    setMode(next)
    setError(null)
    setPassword('')
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setError(null)

    if (!email.trim() || !password) {
      setError('Enter your email and password.')
      return
    }

    setBusy(true)
    try {
      if (isSignUp) await signUp(email.trim(), password, name.trim() || undefined)
      else await signIn(email.trim(), password)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[oklch(0.985_0.004_250)] px-4 py-10">
      <div className="pointer-events-none fixed inset-x-0 top-0 h-72 bg-gradient-to-b from-indigo-500/10 via-violet-500/5 to-transparent" />

      <div className="relative w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <span className="grid h-12 w-12 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-500/25">
            <Wallet className="h-6 w-6" />
          </span>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Spendly</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Your expenses, private to your account.
            </p>
          </div>
        </div>

        <Card className="border-border/70 shadow-sm">
          <CardContent className="p-4 sm:p-6">
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1" role="tablist" aria-label="Sign in or create an account">
              <button
                type="button"
                role="tab"
                aria-selected={!isSignUp}
                onClick={() => switchMode('sign-in')}
                className={cn(
                  'h-10 rounded-md text-sm font-medium transition-colors',
                  !isSignUp ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={isSignUp}
                onClick={() => switchMode('sign-up')}
                className={cn(
                  'h-10 rounded-md text-sm font-medium transition-colors',
                  isSignUp ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                Create account
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-4" noValidate>
              {isSignUp && (
                <div className="flex flex-col gap-2">
                  <Label htmlFor="login-name">Name (optional)</Label>
                  <Input
                    id="login-name"
                    name="name"
                    autoComplete="name"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    className="h-11"
                    placeholder="Alex"
                  />
                </div>
              )}

              <div className="flex flex-col gap-2">
                <Label htmlFor="login-email">Email</Label>
                <Input
                  id="login-email"
                  name="email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="h-11"
                  placeholder="you@example.com"
                  aria-invalid={Boolean(error)}
                />
              </div>

              <div className="flex flex-col gap-2">
                <Label htmlFor="login-password">Password</Label>
                <Input
                  id="login-password"
                  name="password"
                  type="password"
                  autoComplete={isSignUp ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="h-11"
                  placeholder={isSignUp ? 'At least 8 characters' : 'Your password'}
                  aria-invalid={Boolean(error)}
                />
                {isSignUp && (
                  <p className="text-xs text-muted-foreground">Use at least 8 characters and avoid common passwords.</p>
                )}
              </div>

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span className="flex-1">{error}</span>
                </div>
              )}

              <Button type="submit" className="h-11 w-full shadow-sm" disabled={busy}>
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                {isSignUp ? 'Create account' : 'Sign in'}
              </Button>
            </form>
          </CardContent>
        </Card>

        <p className="mt-6 text-center text-xs text-muted-foreground">
          Spendly · your expenses are saved in this app's database and only visible to your account
        </p>
      </div>
    </div>
  )
}

export default LoginScreen
