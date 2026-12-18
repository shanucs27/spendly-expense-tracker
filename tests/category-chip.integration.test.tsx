import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import app from '../custom-routes'
import { ExpenseList } from '../src/components/ExpenseList'
import { DEFAULT_CATEGORY_COLOR } from '../src/lib/category-color'
import { prisma } from '../src/lib/db'
import type { Expense } from '../src/lib/tracker'
import { authed, deleteUsers, signUp, type TestUser } from './auth-helpers'

const createdCategoryIds: string[] = []
const createdExpenseIds: string[] = []
const categoryName = `QA chip ${Date.now()}`
const categoryColor = '#a855f7'
let categoryId = ''
let user: TestUser

const noop = () => {}

async function json(response: Response) {
  return (await response.json()) as any
}

beforeAll(async () => {
  user = await signUp({ name: 'Chip test' })
  const category = await prisma.category.create({
    data: { name: categoryName, color: categoryColor, emoji: '🧪', userId: user.id },
  })
  categoryId = category.id
  createdCategoryIds.push(category.id)

  const createRes = await app.request(
    '/tracker/expenses',
    authed(user.cookie, {
      method: 'POST',
      body: JSON.stringify({
        amount: 12.5,
        description: 'QA chip integration coffee',
        categoryId,
        date: '2026-05-02',
        note: 'integration row',
      }),
    }),
  )
  const created = await json(createRes)
  createdExpenseIds.push(created.expense.id)
})

afterAll(async () => {
  if (createdExpenseIds.length > 0) {
    await prisma.expense.deleteMany({ where: { id: { in: createdExpenseIds } } })
  }
  if (createdCategoryIds.length > 0) {
    await prisma.category.deleteMany({ where: { id: { in: createdCategoryIds } } })
  }
  await deleteUsers([user.id])
  await prisma.$disconnect()
})

describe('category chip end to end', () => {
  test('the stats rollup returns the colour stored on the category', async () => {
    const stats = await json(
      await app.request(
        `/tracker/stats?from=2026-05-01&to=2026-05-31&categoryId=${categoryId}`,
        authed(user.cookie),
      ),
    )
    const entry = stats.byCategory.find((row: any) => row.id === categoryId)
    expect(entry).toBeDefined()
    expect(entry.color).toBe(categoryColor)
    expect(entry.name).toBe(categoryName)
    expect(entry.total).toBe(12.5)
  })

  test('a row served by the expenses API renders its category as a chip in that colour', async () => {
    const list = await json(
      await app.request('/tracker/expenses?q=QA%20chip%20integration%20coffee', authed(user.cookie)),
    )
    const expenses = list.expenses.filter((expense: Expense) =>
      createdExpenseIds.includes(expense.id),
    ) as Expense[]
    expect(expenses).toHaveLength(1)
    expect(expenses[0].category?.color).toBe(categoryColor)

    const html = renderToStaticMarkup(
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

    expect(html).toContain(`background-color:${categoryColor}1f;color:${categoryColor}`)
    expect(html.match(new RegExp(categoryName, 'g'))).toHaveLength(1)
    expect(html).toContain('May 2, 2026')
    expect(html).toContain('integration row')
  })

  test('an uncategorised row still renders a chip in the shared default colour', async () => {
    const [expense] = await prisma.expense.findMany({
      where: { id: { in: createdExpenseIds } },
      include: { category: true },
    })
    const uncategorised: Expense = {
      id: expense.id,
      amount: expense.amount,
      description: 'No category',
      note: null,
      date: expense.date.toISOString(),
      categoryId: expense.categoryId,
      category: undefined,
      createdAt: expense.createdAt.toISOString(),
    }

    const html = renderToStaticMarkup(
      <ExpenseList
        expenses={[uncategorised]}
        loading={false}
        totalCount={1}
        onEdit={noop}
        onDelete={noop}
        onAdd={noop}
        onLoadSample={noop}
      />,
    )

    expect(html).toContain(
      `background-color:${DEFAULT_CATEGORY_COLOR}1f;color:${DEFAULT_CATEGORY_COLOR}`,
    )
    expect(html).toContain('Uncategorized')
  })

  test('a long category name truncates inside the row instead of widening it', async () => {
    const [expense] = await prisma.expense.findMany({
      where: { id: { in: createdExpenseIds } },
      include: { category: true },
    })
    const longName: Expense = {
      id: expense.id,
      amount: expense.amount,
      description: 'Long category',
      note: null,
      date: expense.date.toISOString(),
      categoryId: expense.categoryId,
      category: {
        id: categoryId,
        name: 'Household repairs and maintenance sinking fund',
        color: categoryColor,
        emoji: '🧪',
      },
      createdAt: expense.createdAt.toISOString(),
    }

    const html = renderToStaticMarkup(
      <ExpenseList
        expenses={[longName]}
        loading={false}
        totalCount={1}
        onEdit={noop}
        onDelete={noop}
        onAdd={noop}
        onLoadSample={noop}
      />,
    )

    expect(html).toContain('Household repairs and maintenance sinking fund')
    expect(html).toContain('inline-flex max-w-full min-w-0')
    expect(html).toContain('<span class="min-w-0 truncate">Household repairs and maintenance sinking fund</span>')
    expect(html).not.toMatch(/style="[^"]*width:\s*\d/)
  })
})
