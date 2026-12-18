import { clearStoredSessionToken, sessionFetch } from './session-token'

export type Category = {
  id: string
  name: string
  color: string
  emoji: string
  sortOrder: number
}

export type Expense = {
  id: string
  amount: number
  description: string
  note: string | null
  date: string
  categoryId: string
  category?: { id: string; name: string; color: string; emoji: string }
  createdAt: string
}

export type CategoryStat = {
  id: string
  name: string
  color: string
  emoji: string
  total: number
  count: number
}

export type Stats = {
  total: number
  count: number
  average: number
  perDay: number
  byCategory: CategoryStat[]
  byPeriod: { key: string; total: number }[]
  granularity: 'day' | 'month'
  range: { start: string; end: string }
}

export type ExpenseInput = {
  amount: number
  description: string
  categoryId: string
  date: string
  note?: string | null
}

export type RangeKey = 'this-month' | 'last-month' | 'last-3-months' | 'this-year' | 'all' | 'custom'

export const RANGE_OPTIONS: { value: RangeKey; label: string }[] = [
  { value: 'this-month', label: 'This month' },
  { value: 'last-month', label: 'Last month' },
  { value: 'last-3-months', label: 'Last 3 months' },
  { value: 'this-year', label: 'This year' },
  { value: 'all', label: 'All time' },
  { value: 'custom', label: 'Custom range' },
]

const pad = (n: number) => String(n).padStart(2, '0')
const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export function todayIso() {
  return isoDay(new Date())
}

export function rangeBounds(range: RangeKey, from?: string, to?: string) {
  const now = new Date()
  const y = now.getFullYear()
  const m = now.getMonth()
  switch (range) {
    case 'this-month':
      return { from: isoDay(new Date(y, m, 1)), to: isoDay(now) }
    case 'last-month':
      return { from: isoDay(new Date(y, m - 1, 1)), to: isoDay(new Date(y, m, 0)) }
    case 'last-3-months':
      return { from: isoDay(new Date(y, m - 2, 1)), to: isoDay(now) }
    case 'this-year':
      return { from: isoDay(new Date(y, 0, 1)), to: isoDay(now) }
    case 'custom':
      return { from: from || undefined, to: to || undefined }
    default:
      return { from: undefined, to: undefined }
  }
}

export class ApiError extends Error {
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await sessionFetch(`/api/tracker${path}`, {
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
    const message = body && typeof body === 'object' && 'error' in body ? String((body as any).error) : null
    throw new ApiError(message || `Request failed (${res.status})`, res.status)
  }
  return body as T
}

const currencyFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 2,
})

export function formatCurrency(value: number) {
  return currencyFormatter.format(Number.isFinite(value) ? value : 0)
}

export function formatCompactCurrency(value: number) {
  if (Math.abs(value) >= 10000) {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(value)
  }
  return formatCurrency(value)
}

export function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

export function formatShortDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
  })
}

export function formatPeriodLabel(key: string, granularity: 'day' | 'month') {
  if (granularity === 'month') {
    return new Date(`${key}-01T00:00:00Z`).toLocaleDateString('en-US', {
      timeZone: 'UTC',
      month: 'short',
      year: '2-digit',
    })
  }
  return new Date(`${key}T00:00:00Z`).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
  })
}

export function toDateInputValue(iso: string) {
  return new Date(iso).toISOString().slice(0, 10)
}
