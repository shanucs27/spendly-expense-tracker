import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { ExpenseList } from '../src/components/ExpenseList'
import { DEFAULT_CATEGORY_COLOR } from '../src/lib/category-color'
import type { Expense } from '../src/lib/tracker'

const expenses: Expense[] = [
  {
    id: 'e1',
    amount: 86.2,
    description: 'Weekly groceries',
    note: null,
    date: '2026-12-16T00:00:00.000Z',
    categoryId: 'c1',
    category: { id: 'c1', name: 'Groceries', color: '#22c55e', emoji: '🛒' },
    createdAt: '2026-12-16T00:00:00.000Z',
  },
  {
    id: 'e2',
    amount: 12,
    description: 'Unlabelled purchase',
    note: 'cash',
    date: '2026-12-15T00:00:00.000Z',
    categoryId: 'c2',
    category: undefined,
    createdAt: '2026-12-15T00:00:00.000Z',
  },
]

const noop = () => {}

function render() {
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

describe('ExpenseList category chip', () => {
  test('renders each row category as a chip in the colour stored on the category', () => {
    const html = render()
    expect(html).toContain('Weekly groceries')
    expect(html).toContain('background-color:#22c55e1f;color:#22c55e')
    expect(html.match(/Groceries/g)).toHaveLength(1)
    expect(html).not.toContain('Groceries · ')
  })

  test('renders an Uncategorized chip in the default colour and keeps date and note', () => {
    const html = render()
    expect(html).toContain('Uncategorized')
    expect(html).toContain(`background-color:${DEFAULT_CATEGORY_COLOR}1f;color:${DEFAULT_CATEGORY_COLOR}`)
    expect(html).toContain('cash')
    expect(html).toContain('Dec 15, 2026')
  })
})
