import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import app from '../custom-routes'
import { prisma } from '../src/lib/db'

const createdExpenseIds: string[] = []
const createdCategoryIds: string[] = []
let categoryId = ''

beforeAll(async () => {
  const existing = await prisma.category.findFirst({ orderBy: { sortOrder: 'asc' } })
  if (existing) {
    categoryId = existing.id
    return
  }
  const category = await prisma.category.create({
    data: { name: `Test ${Date.now()}`, color: '#111111', emoji: '🧪' },
  })
  categoryId = category.id
  createdCategoryIds.push(category.id)
})

afterAll(async () => {
  if (createdExpenseIds.length > 0) {
    await prisma.expense.deleteMany({ where: { id: { in: createdExpenseIds } } })
  }
  if (createdCategoryIds.length > 0) {
    await prisma.category.deleteMany({ where: { id: { in: createdCategoryIds } } })
  }
  await prisma.$disconnect()
})

async function json(response: Response) {
  return (await response.json()) as any
}

describe('expense API', () => {
  test('creates, updates, filters and deletes an expense', async () => {
    const createRes = await app.request('/tracker/expenses', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        amount: 42.129,
        description: 'Regression test coffee',
        categoryId,
        date: '2026-03-04',
        note: 'test row',
      }),
    })
    expect(createRes.status).toBe(201)
    const created = await json(createRes)
    createdExpenseIds.push(created.expense.id)
    expect(created.expense.amount).toBe(42.13)
    expect(created.expense.date.slice(0, 10)).toBe('2026-03-04')

    const patchRes = await app.request(`/tracker/expenses/${created.expense.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ amount: 55 }),
    })
    expect(patchRes.status).toBe(200)
    expect((await json(patchRes)).expense.amount).toBe(55)

    const searchRes = await app.request('/tracker/expenses?q=Regression%20test%20coffee')
    const found = await json(searchRes)
    expect(found.expenses.some((expense: any) => expense.id === created.expense.id)).toBe(true)

    const statsRes = await app.request(
      `/tracker/stats?from=2026-03-01&to=2026-03-31&categoryId=${categoryId}`,
    )
    const stats = await json(statsRes)
    expect(stats.count).toBeGreaterThan(0)
    expect(stats.byCategory[0].id).toBe(categoryId)
    expect(stats.byPeriod.some((point: any) => point.key === '2026-03-04')).toBe(true)

    const deleteRes = await app.request(`/tracker/expenses/${created.expense.id}`, { method: 'DELETE' })
    expect(deleteRes.status).toBe(200)
    createdExpenseIds.pop()

    const missingRes = await app.request(`/tracker/expenses/${created.expense.id}`, { method: 'DELETE' })
    expect(missingRes.status).toBe(404)
  })

  test('rejects invalid payloads', async () => {
    const negative = await app.request('/tracker/expenses', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ amount: -1, description: 'bad', categoryId }),
    })
    expect(negative.status).toBe(400)

    const noDescription = await app.request('/tracker/expenses', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ amount: 10, description: '   ', categoryId }),
    })
    expect(noDescription.status).toBe(400)

    const unknownCategory = await app.request('/tracker/expenses', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ amount: 10, description: 'x', categoryId: 'does-not-exist' }),
    })
    expect(unknownCategory.status).toBe(404)
  })

  test('stats bucket by day for short ranges and by month for long ones', async () => {
    const short = await json(await app.request('/tracker/stats?from=2026-01-01&to=2026-01-10'))
    expect(short.granularity).toBe('day')
    expect(short.byPeriod.length).toBe(10)

    const long = await json(await app.request('/tracker/stats?from=2025-01-01&to=2026-12-31'))
    expect(long.granularity).toBe('month')
    expect(long.byPeriod.length).toBe(24)
  })
})
