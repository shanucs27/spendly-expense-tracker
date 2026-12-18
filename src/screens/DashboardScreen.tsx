import { useCallback, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, Loader2, MoreHorizontal, Plus, Search, Sparkles, Trash2, Wallet, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
  AlertDialog,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '@/components/ui/select'
import { ExpenseDialog } from '@/components/ExpenseDialog'
import { ExpenseList } from '@/components/ExpenseList'
import { SpendingCharts } from '@/components/SpendingCharts'
import { StatsCards } from '@/components/StatsCards'
import {
  ApiError,
  api,
  RANGE_OPTIONS,
  rangeBounds,
  type Category,
  type Expense,
  type RangeKey,
  type Stats,
} from '@/lib/tracker'

type SortKey = 'date-desc' | 'amount-desc' | 'amount-asc'

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'date-desc', label: 'Newest first' },
  { value: 'amount-desc', label: 'Highest amount' },
  { value: 'amount-asc', label: 'Lowest amount' },
]

type DashboardScreenProps = {
  userId: string
  headerActionsHost?: HTMLElement | null
  onNotify: (message: string) => void
  onUnauthorized: () => void
}

type BootstrapResponse = {
  categories: Category[]
  expenses: Expense[]
  legacyExpenseCount: number
}

function dismissalKey(userId: string) {
  return `spendly:legacy-adoption-dismissed:${userId}`
}

export function DashboardScreen({ userId, headerActionsHost, onNotify, onUnauthorized }: DashboardScreenProps) {
  const [categories, setCategories] = useState<Category[]>([])
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [stats, setStats] = useState<Stats | null>(null)
  const [totalCount, setTotalCount] = useState(0)
  const [legacyCount, setLegacyCount] = useState(0)
  const [legacyDismissed, setLegacyDismissed] = useState(() => {
    if (typeof window === 'undefined') return false
    return window.localStorage.getItem(dismissalKey(userId)) === '1'
  })
  const [ready, setReady] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [range, setRange] = useState<RangeKey>('this-month')
  const [customFrom, setCustomFrom] = useState('')
  const [customTo, setCustomTo] = useState('')
  const [categoryId, setCategoryId] = useState('all')
  const [q, setQ] = useState('')
  const [debouncedQ, setDebouncedQ] = useState('')
  const [sort, setSort] = useState<SortKey>('date-desc')

  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<Expense | null>(null)
  const [deleting, setDeleting] = useState<Expense | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)

  const refresh = useCallback(() => setRefreshKey((key) => key + 1), [])

  const reportError = useCallback(
    (err: unknown, fallback: string) => {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized()
        return
      }
      setError(err instanceof Error ? err.message : fallback)
    },
    [onUnauthorized],
  )

  useEffect(() => {
    api<BootstrapResponse>('/bootstrap')
      .then((data) => {
        setCategories(data.categories)
        setTotalCount(data.expenses.length)
        setLegacyCount(data.legacyExpenseCount)
        setReady(true)
      })
      .catch((err) => {
        reportError(err, 'Could not load your data.')
        setLoading(false)
      })
  }, [reportError])

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQ(q.trim()), 300)
    return () => clearTimeout(timer)
  }, [q])

  const params = useMemo(() => {
    const bounds = rangeBounds(range, customFrom, customTo)
    const search = new URLSearchParams()
    if (bounds.from) search.set('from', bounds.from)
    if (bounds.to) search.set('to', bounds.to)
    if (categoryId !== 'all') search.set('categoryId', categoryId)
    if (debouncedQ) search.set('q', debouncedQ)
    return search
  }, [range, customFrom, customTo, categoryId, debouncedQ])

  useEffect(() => {
    if (!ready) return
    let cancelled = false
    setLoading(true)
    const query = params.toString()
    Promise.all([
      api<{ expenses: Expense[]; total: number }>(`/expenses?${query}`),
      api<Stats>(`/stats?${query}`),
    ])
      .then(([list, nextStats]) => {
        if (cancelled) return
        setExpenses(list.expenses)
        setStats(nextStats)
        setError(null)
      })
      .catch((err) => {
        if (!cancelled) reportError(err, 'Could not load your data.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [ready, params, refreshKey, reportError])

  const sortedExpenses = useMemo(() => {
    const list = [...expenses]
    if (sort === 'amount-desc') list.sort((a, b) => b.amount - a.amount)
    else if (sort === 'amount-asc') list.sort((a, b) => a.amount - b.amount)
    else list.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    return list
  }, [expenses, sort])

  const filtersActive = range !== 'this-month' || categoryId !== 'all' || q.trim() !== ''

  function openAdd() {
    setEditing(null)
    setDialogOpen(true)
  }

  function openEdit(expense: Expense) {
    setEditing(expense)
    setDialogOpen(true)
  }

  function handleSaved(_expense: Expense, mode: 'created' | 'updated') {
    onNotify(mode === 'created' ? 'Expense added' : 'Expense updated')
    if (mode === 'created') setTotalCount((count) => count + 1)
    refresh()
  }

  async function handleDelete() {
    if (!deleting) return
    setBusy(true)
    try {
      await api(`/expenses/${deleting.id}`, { method: 'DELETE' })
      setTotalCount((count) => Math.max(0, count - 1))
      onNotify('Expense deleted')
      setDeleting(null)
      refresh()
    } catch (err) {
      reportError(err, 'Could not delete the expense.')
    } finally {
      setBusy(false)
    }
  }

  async function handleClearAll() {
    setBusy(true)
    try {
      await api('/data/reset', { method: 'POST', body: JSON.stringify({ mode: 'expenses' }) })
      setTotalCount(0)
      setConfirmClear(false)
      onNotify('All expenses cleared')
      refresh()
    } catch (err) {
      reportError(err, 'Could not clear your expenses.')
    } finally {
      setBusy(false)
    }
  }

  async function handleLoadSample() {
    setBusy(true)
    try {
      const data = await api<{ expenses: Expense[] }>('/data/demo', { method: 'POST' })
      setTotalCount(data.expenses.length)
      onNotify('Sample data loaded')
      refresh()
    } catch (err) {
      reportError(err, 'Could not load sample data.')
    } finally {
      setBusy(false)
    }
  }

  async function handleAdoptLegacy() {
    setBusy(true)
    try {
      const data = await api<{ adopted: number }>('/data/adopt', { method: 'POST' })
      setLegacyCount(0)
      onNotify(
        data.adopted > 0
          ? `${data.adopted} expense${data.adopted === 1 ? '' : 's'} added to your account`
          : 'Nothing left to add',
      )
      refresh()
    } catch (err) {
      reportError(err, 'Could not add the existing expenses to your account.')
    } finally {
      setBusy(false)
    }
  }

  function dismissLegacyPrompt() {
    setLegacyDismissed(true)
    if (typeof window !== 'undefined') window.localStorage.setItem(dismissalKey(userId), '1')
  }

  function resetFilters() {
    setRange('this-month')
    setCategoryId('all')
    setQ('')
    setCustomFrom('')
    setCustomTo('')
  }

  const rangeLabel = RANGE_OPTIONS.find((option) => option.value === range)?.label ?? 'This month'
  const categoryLabel =
    categoryId === 'all'
      ? 'All categories'
      : categories.find((category) => category.id === categoryId)?.name ?? 'All categories'
  const sortLabel = SORT_OPTIONS.find((option) => option.value === sort)?.label ?? 'Newest first'

  const headerActions = (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label="More actions"
          className="inline-flex h-10 w-10 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <MoreHorizontal className="h-5 w-5" />
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-48">
          <DropdownMenuItem onClick={handleLoadSample} className="gap-2">
            <Sparkles className="h-4 w-4" /> Load sample data
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setConfirmClear(true)} className="gap-2 text-destructive">
            <Trash2 className="h-4 w-4" /> Clear all expenses
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Button onClick={openAdd} className="shadow-sm">
        <Plus className="h-4 w-4" />
        <span className="hidden sm:inline">Add expense</span>
        <span className="sm:hidden">Add</span>
      </Button>
    </>
  )

  return (
    <>
      {headerActionsHost ? createPortal(headerActions, headerActionsHost) : null}

      {error && (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <X className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="flex-1">{error}</span>
          <button onClick={() => setError(null)} className="text-destructive/70 hover:text-destructive" aria-label="Dismiss error">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {legacyCount > 0 && !legacyDismissed && (
        <Card className="mt-4 border-indigo-500/30 bg-indigo-500/5 shadow-sm">
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-indigo-500/15 text-indigo-600">
                <Wallet className="h-4 w-4" />
              </span>
              <div>
                <p className="text-sm font-medium">
                  {legacyCount} existing expense{legacyCount === 1 ? '' : 's'} in this database
                </p>
                <p className="text-xs text-muted-foreground">
                  They were saved before accounts existed, so they are not in any account yet. Add them once to see them here.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 sm:shrink-0">
              <Button onClick={handleAdoptLegacy} disabled={busy} className="h-11 sm:h-9">
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                Add {legacyCount} existing expense{legacyCount === 1 ? '' : 's'} to my account
              </Button>
              <Button variant="ghost" onClick={dismissLegacyPrompt} className="h-11 sm:h-9" aria-label="Dismiss">
                <X className="h-4 w-4" />
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <Card className="mt-5 border-border/70 shadow-sm">
        <CardContent className="flex flex-col gap-2 p-3 sm:p-4">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search expenses…"
                value={q}
                onChange={(event) => setQ(event.target.value)}
                className="h-10 pl-9"
                aria-label="Search expenses"
              />
            </div>

            <Select value={range} onValueChange={(value) => setRange(value as RangeKey)}>
              <SelectTrigger className="h-10">
                <span className="truncate">{rangeLabel}</span>
              </SelectTrigger>
              <SelectContent className="w-full">
                {RANGE_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={categoryId} onValueChange={setCategoryId}>
              <SelectTrigger className="h-10">
                <span className="truncate">{categoryLabel}</span>
              </SelectTrigger>
              <SelectContent className="w-full">
                <SelectItem value="all">All categories</SelectItem>
                {categories.map((category) => (
                  <SelectItem key={category.id} value={category.id}>
                    {category.emoji} {category.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={sort} onValueChange={(value) => setSort(value as SortKey)}>
              <SelectTrigger className="h-10">
                <span className="truncate">{sortLabel}</span>
              </SelectTrigger>
              <SelectContent className="w-full">
                {SORT_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {range === 'custom' && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Input
                type="date"
                value={customFrom}
                onChange={(event) => setCustomFrom(event.target.value)}
                aria-label="From date"
              />
              <Input
                type="date"
                value={customTo}
                onChange={(event) => setCustomTo(event.target.value)}
                aria-label="To date"
              />
            </div>
          )}

          {filtersActive && (
            <div className="flex justify-end">
              <Button variant="ghost" size="sm" onClick={resetFilters} className="text-muted-foreground">
                Clear filters
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="mt-4 flex flex-col gap-4">
        <StatsCards stats={stats} loading={loading} />
        <SpendingCharts stats={stats} loading={loading} />
        <ExpenseList
          expenses={sortedExpenses}
          loading={loading}
          totalCount={totalCount}
          onEdit={openEdit}
          onDelete={setDeleting}
          onAdd={openAdd}
          onLoadSample={handleLoadSample}
        />
      </div>

      <footer className="mt-8 flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
        <Wallet className="h-3.5 w-3.5" />
        Spendly · your expenses are saved locally in this app's database
      </footer>

      <ExpenseDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        categories={categories}
        expense={editing}
        onSaved={handleSaved}
      />

      <AlertDialog open={Boolean(deleting)} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this expense?</AlertDialogTitle>
          <AlertDialogDescription>
            {deleting
              ? `"${deleting.description}" will be removed permanently. This cannot be undone.`
              : ''}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button variant="outline" onClick={() => setDeleting(null)} disabled={busy}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={handleDelete} disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Delete
          </Button>
        </AlertDialogFooter>
      </AlertDialog>

      <AlertDialog open={confirmClear} onOpenChange={setConfirmClear}>
        <AlertDialogHeader>
          <AlertDialogTitle>Clear all expenses?</AlertDialogTitle>
          <AlertDialogDescription>
            This deletes every expense in your account. Your categories stay in place.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button variant="outline" onClick={() => setConfirmClear(false)} disabled={busy}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={handleClearAll} disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Clear everything
          </Button>
        </AlertDialogFooter>
      </AlertDialog>
    </>
  )
}

export default DashboardScreen
