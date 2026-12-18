import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { ExpenseList } from '../src/components/ExpenseList'
import { SpendingCharts } from '../src/components/SpendingCharts'
import { StatsCards } from '../src/components/StatsCards'
import type { Expense, Stats } from '../src/lib/tracker'

const noop = () => {}

const stats: Stats = {
  total: 3555.47,
  count: 20,
  average: 177.77,
  perDay: 67.08,
  granularity: 'day',
  range: { start: '2026-12-01', end: '2026-12-18' },
  byCategory: [
    { id: 'c1', name: 'Housing', color: '#8b5cf6', emoji: '🏠', total: 2500, count: 2 },
    { id: 'c2', name: 'Groceries', color: '#22c55e', emoji: '🛒', total: 164.1, count: 4 },
  ],
  byPeriod: [
    { key: '2026-12-16', total: 1200 },
    { key: '2026-12-17', total: 355.47 },
  ],
}

const expenses: Expense[] = [
  {
    id: 'e1',
    amount: 86.2,
    description: 'Weekly groceries',
    note: null,
    date: '2026-12-16T00:00:00.000Z',
    categoryId: 'c2',
    category: { id: 'c2', name: 'Groceries', color: '#22c55e', emoji: '🛒' },
    createdAt: '2026-12-16T00:00:00.000Z',
  },
  {
    id: 'e2',
    amount: 12,
    description: 'Coffee',
    note: 'cash',
    date: '2026-12-15T00:00:00.000Z',
    categoryId: 'c1',
    category: { id: 'c1', name: 'Housing', color: '#8b5cf6', emoji: '🏠' },
    createdAt: '2026-12-15T00:00:00.000Z',
  },
]

function renderStats() {
  return renderToStaticMarkup(<StatsCards stats={stats} loading={false} />)
}

function renderList() {
  return renderToStaticMarkup(
    <ExpenseList
      expenses={expenses}
      loading={false}
      totalCount={expenses.length}
      onEdit={noop}
      onDelete={noop}
      onAdd={noop}
      onLoadSample={noop}
    />,
  )
}

function renderCharts() {
  return renderToStaticMarkup(<SpendingCharts stats={stats} loading={false} />)
}

describe('APP-10 stat cards', () => {
  test('every stat card is a labelled section under its own h2 heading', () => {
    const html = renderStats()
    const labels = ['Total spent', 'Average expense', 'Daily average', 'Top category']
    for (const label of labels) {
      expect(html).toContain(`>${label}</h2>`)
    }
    const sections = html.match(/<section aria-labelledby="([^"]+)"/g) ?? []
    expect(sections).toHaveLength(4)
    const ids = [...html.matchAll(/<section aria-labelledby="([^"]+)"/g)].map((m) => m[1])
    for (const id of ids) {
      expect(html).toContain(`id="${id}"`)
    }
  })

  test('the value carries an accessible name with the spoken amount and count', () => {
    const html = renderStats()
    expect(html).toContain('Total spent: 3,555 dollars and 47 cents. 20 transactions.')
    expect(html).toContain('Average expense: 177 dollars and 77 cents per transaction.')
    expect(html).toContain('Top category: Housing, 2,500 dollars, 70 percent of spend.')
    expect(html).toContain('class="sr-only"')
  })
})

describe('APP-10 transaction rows', () => {
  test('row actions are 44x44 with 8px spacing and a name that includes the transaction', () => {
    const html = renderList()
    expect(html).toContain('class="flex shrink-0 items-center gap-2"')
    expect(html).toContain('h-11 w-11 text-muted-foreground')
    expect(html).toContain('aria-label="Edit Weekly groceries, Dec 16, 2026"')
    expect(html).toContain('aria-label="Delete Weekly groceries, Dec 16, 2026"')
    expect(html).toContain('aria-label="Edit Coffee, Dec 15, 2026"')
    expect(html).toContain('aria-label="Delete Coffee, Dec 15, 2026"')
    expect(html).toContain('role="group" aria-label="Actions for Weekly groceries, Dec 16, 2026"')
  })

  test('the list is labelled by the Transactions heading and each value has a text label', () => {
    const html = renderList()
    expect(html).toContain('id="transactions-heading"')
    expect(html).toContain('aria-labelledby="transactions-heading"')
    expect(html).toContain('<span class="sr-only">Amount: </span>')
    expect(html).toContain('<span class="sr-only">Date: </span>')
    expect(html).toContain('<span class="sr-only">Category: </span>')
  })
})

describe('APP-10 charts', () => {
  test('each chart has an accessible name and a text equivalent of its values', () => {
    const html = renderCharts()
    expect(html).toContain('role="img"')
    expect(html).toContain('aria-label="Bar chart. Daily spending over 2 periods, $3,555.47 in total.')
    expect(html).toContain('aria-label="Donut chart. Spending by category, $3,555.47 in total')
    expect(html).toContain('<caption>Daily spending totals</caption>')
    expect(html).toContain('<caption>Spending by category</caption>')
    expect(html).toContain('<th scope="col">Period</th>')
    expect(html).toContain('<th scope="row">Housing</th>')
    expect(html).toContain('$2,500.00')
  })
})
