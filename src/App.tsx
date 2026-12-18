import { useCallback, useEffect, useMemo, useState } from 'react'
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

export default function App() {
  const [categories, setCategories] = useState<Category[]>([])
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [stats, setStats] = useState<Stats | null>(null)
  const [totalCount, setTotalCount] = useState(0)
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
  const [toast, setToast] = useState<string | null>(null)

  const refresh = useCallback(() => setRefreshKey((key) => key + 1), [])

  useEffect(() => {
    api<{ categories: Category[]; expenses: Expense[] }>('/bootstrap')
      .then((data) => {
        setCategories(data.categories)
        setTotalCount(data.expenses.length)
        setReady(true)
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Could not load your data.')
        setLoading(false)
      })
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQ(q.trim()), 300)
    return () => clearTimeout(timer)
  }, [q])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 2600)
    return () => clearTimeout(timer)
  }, [toast])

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
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load your data.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [ready, params, refreshKey])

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
    setToast(mode === 'created' ? 'Expense added' : 'Expense updated')
    if (mode === 'created') setTotalCount((count) => count + 1)
    refresh()
  }

  async function handleDelete() {
    if (!deleting) return
    setBusy(true)
    try {
      await api(`/expenses/${deleting.id}`, { method: 'DELETE' })
      setTotalCount((count) => Math.max(0, count - 1))
      setToast('Expense deleted')
      setDeleting(null)
      refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete the expense.')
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
      setToast('All expenses cleared')
      refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not clear your expenses.')
    } finally {
      setBusy(false)
    }
  }

  async function handleLoadSample() {
    setBusy(true)
    try {
      const data = await api<{ expenses: Expense[] }>('/data/demo', { method: 'POST' })
      setTotalCount(data.expenses.length)
      setToast('Sample data loaded')
      refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load sample data.')
    } finally {
      setBusy(false)
    }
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
            <DropdownMenu>
              <DropdownMenuTrigger className="inline-flex h-10 w-10 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
                <MoreHorizontal className="h-5 w-5" />
              </DropdownMenuTrigger>
              <DropdownMenuContent className="w-48">
                <DropdownMenuItem onClick={handleLoadSample} className="gap-2">
                  <Sparkles className="h-4 w-4" /> Load sample data
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => setConfirmClear(true)}
                  className="gap-2 text-destructive"
                >
                  <Trash2 className="h-4 w-4" /> Clear all expenses
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <Button onClick={openAdd} className="shadow-sm">
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">Add expense</span>
              <span className="sm:hidden">Add</span>
            </Button>
          </div>
        </header>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            <X className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="flex-1">{error}</span>
            <button onClick={() => setError(null)} className="text-destructive/70 hover:text-destructive">
              <X className="h-4 w-4" />
            </button>
          </div>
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
      </div>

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
            This deletes every expense in the tracker. Your categories stay in place.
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

      {toast && (
        <div className="fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full border bg-popover px-4 py-2 text-sm shadow-lg">
          <span className="grid h-5 w-5 place-items-center rounded-full bg-emerald-500/15 text-emerald-600">
            <Check className="h-3.5 w-3.5" />
          </span>
          {toast}
        </div>
      )}
    </div>
  )
}
