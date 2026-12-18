import { Hono } from 'hono'
import { DEFAULT_CATEGORY_COLOR, categoryColor } from './src/lib/category-color'
import { prisma } from './src/lib/db'

const app = new Hono()

const DEFAULT_CATEGORIES = [
  { name: 'Food & Dining', color: '#f97316', emoji: '🍔' },
  { name: 'Groceries', color: '#22c55e', emoji: '🛒' },
  { name: 'Transport', color: '#3b82f6', emoji: '🚗' },
  { name: 'Housing', color: '#8b5cf6', emoji: '🏠' },
  { name: 'Utilities', color: '#eab308', emoji: '💡' },
  { name: 'Shopping', color: '#ec4899', emoji: '🛍️' },
  { name: 'Health', color: '#ef4444', emoji: '💊' },
  { name: 'Entertainment', color: '#14b8a6', emoji: '🎬' },
  { name: 'Travel', color: '#0ea5e9', emoji: '✈️' },
  { name: 'Other', color: DEFAULT_CATEGORY_COLOR, emoji: '💸' },
]

const DEMO_EXPENSES = [
  { desc: 'Morning coffee', amount: 4.75, category: 'Food & Dining', daysAgo: 0 },
  { desc: 'Team lunch', amount: 23.4, category: 'Food & Dining', daysAgo: 1 },
  { desc: 'Weekly groceries', amount: 86.2, category: 'Groceries', daysAgo: 2 },
  { desc: 'Metro card top-up', amount: 30, category: 'Transport', daysAgo: 3 },
  { desc: 'Electricity bill', amount: 64.9, category: 'Utilities', daysAgo: 4 },
  { desc: 'Running shoes', amount: 119.99, category: 'Shopping', daysAgo: 6, note: 'On sale' },
  { desc: 'Cinema tickets', amount: 27.5, category: 'Entertainment', daysAgo: 7 },
  { desc: 'Pharmacy', amount: 18.35, category: 'Health', daysAgo: 9 },
  { desc: 'Rent', amount: 1250, category: 'Housing', daysAgo: 12 },
  { desc: 'Groceries run', amount: 61.4, category: 'Groceries', daysAgo: 14 },
  { desc: 'Weekend brunch', amount: 34.8, category: 'Food & Dining', daysAgo: 16 },
  { desc: 'Train tickets', amount: 78, category: 'Travel', daysAgo: 19 },
  { desc: 'Streaming subscription', amount: 15.99, category: 'Entertainment', daysAgo: 22 },
  { desc: 'Gym membership', amount: 45, category: 'Health', daysAgo: 26 },
  { desc: 'Coffee beans', amount: 16.5, category: 'Groceries', daysAgo: 30 },
  { desc: 'Internet bill', amount: 54.99, category: 'Utilities', daysAgo: 33 },
  { desc: 'Dinner out', amount: 52.3, category: 'Food & Dining', daysAgo: 38 },
  { desc: 'Rent', amount: 1250, category: 'Housing', daysAgo: 42 },
  { desc: 'Haircut', amount: 32, category: 'Other', daysAgo: 46 },
  { desc: 'Flight booking', amount: 289.4, category: 'Travel', daysAgo: 52 },
]

async function ensureCategories() {
  const count = await prisma.category.count()
  if (count > 0) return false
  await prisma.category.createMany({
    data: DEFAULT_CATEGORIES.map((c, i) => ({ ...c, sortOrder: i })),
  })
  return true
}

async function seedDemoData() {
  const categories = await prisma.category.findMany()
  const byName = new Map(categories.map((c) => [c.name, c]))
  const now = new Date()
  const rows = DEMO_EXPENSES.map((d) => {
    const date = new Date(now)
    date.setDate(date.getDate() - d.daysAgo)
    date.setHours(12, 0, 0, 0)
    return {
      amount: d.amount,
      description: d.desc,
      note: d.note ?? null,
      date,
      categoryId: byName.get(d.category)!.id,
    }
  })
  await prisma.expense.createMany({ data: rows })
}

function parseDate(value: string | undefined, endOfDay = false) {
  if (!value) return undefined
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return undefined
  if (endOfDay) d.setHours(23, 59, 59, 999)
  return d
}

function buildWhere(query: Record<string, string>) {
  const where: Record<string, unknown> = {}
  if (query.categoryId) where.categoryId = query.categoryId
  const from = parseDate(query.from)
  const to = parseDate(query.to, true)
  if (from || to) {
    where.date = {
      ...(from ? { gte: from } : {}),
      ...(to ? { lte: to } : {}),
    }
  }
  if (query.q) {
    where.OR = [
      { description: { contains: query.q } },
      { note: { contains: query.q } },
    ]
  }
  return where
}

const serializeExpense = (e: any) => ({
  id: e.id,
  amount: e.amount,
  description: e.description,
  note: e.note,
  date: e.date instanceof Date ? e.date.toISOString() : e.date,
  categoryId: e.categoryId,
  category: e.category
    ? { id: e.category.id, name: e.category.name, color: e.category.color, emoji: e.category.emoji }
    : undefined,
  createdAt: e.createdAt instanceof Date ? e.createdAt.toISOString() : e.createdAt,
})

app.get('/tracker/bootstrap', async (c) => {
  const created = await ensureCategories()
  let seededDemo = false
  if (created) {
    await seedDemoData()
    seededDemo = true
  }
  const [categories, expenses] = await Promise.all([
    prisma.category.findMany({ orderBy: { sortOrder: 'asc' } }),
    prisma.expense.findMany({
      include: { category: true },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    }),
  ])
  return c.json({
    categories,
    expenses: expenses.map(serializeExpense),
    seededDemo,
  })
})

app.get('/tracker/expenses', async (c) => {
  const query = c.req.query()
  const where = buildWhere(query)
  const limit = Math.min(Number(query.limit) || 500, 1000)
  const offset = Number(query.offset) || 0
  const [expenses, total] = await Promise.all([
    prisma.expense.findMany({
      where,
      include: { category: true },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take: limit,
      skip: offset,
    }),
    prisma.expense.count({ where }),
  ])
  return c.json({ expenses: expenses.map(serializeExpense), total })
})

app.post('/tracker/expenses', async (c) => {
  const body = await c.req.json().catch(() => null)
  if (!body) return c.json({ error: 'Invalid JSON body' }, 400)
  const amount = Number(body.amount)
  const description = String(body.description ?? '').trim()
  const categoryId = String(body.categoryId ?? '')
  const date = body.date ? new Date(body.date) : new Date()

  if (!Number.isFinite(amount) || amount <= 0) return c.json({ error: 'Amount must be greater than 0' }, 400)
  if (!description) return c.json({ error: 'Description is required' }, 400)
  if (!categoryId) return c.json({ error: 'Category is required' }, 400)
  if (Number.isNaN(date.getTime())) return c.json({ error: 'Invalid date' }, 400)

  const category = await prisma.category.findUnique({ where: { id: categoryId } })
  if (!category) return c.json({ error: 'Category not found' }, 404)

  const created = await prisma.expense.create({
    data: {
      amount: Math.round(amount * 100) / 100,
      description,
      note: body.note ? String(body.note).trim() : null,
      date,
      categoryId,
    },
    include: { category: true },
  })
  return c.json({ expense: serializeExpense(created) }, 201)
})

app.patch('/tracker/expenses/:id', async (c) => {
  const id = c.req.param('id')
  const body = await c.req.json().catch(() => null)
  if (!body) return c.json({ error: 'Invalid JSON body' }, 400)
  const existing = await prisma.expense.findUnique({ where: { id } })
  if (!existing) return c.json({ error: 'Expense not found' }, 404)

  const data: Record<string, unknown> = {}
  if (body.amount !== undefined) {
    const amount = Number(body.amount)
    if (!Number.isFinite(amount) || amount <= 0) return c.json({ error: 'Amount must be greater than 0' }, 400)
    data.amount = Math.round(amount * 100) / 100
  }
  if (body.description !== undefined) {
    const description = String(body.description).trim()
    if (!description) return c.json({ error: 'Description is required' }, 400)
    data.description = description
  }
  if (body.categoryId !== undefined) {
    const category = await prisma.category.findUnique({ where: { id: String(body.categoryId) } })
    if (!category) return c.json({ error: 'Category not found' }, 404)
    data.categoryId = category.id
  }
  if (body.date !== undefined) {
    const date = new Date(body.date)
    if (Number.isNaN(date.getTime())) return c.json({ error: 'Invalid date' }, 400)
    data.date = date
  }
  if (body.note !== undefined) data.note = body.note ? String(body.note).trim() : null

  const updated = await prisma.expense.update({ where: { id }, data, include: { category: true } })
  return c.json({ expense: serializeExpense(updated) })
})

app.delete('/tracker/expenses/:id', async (c) => {
  const id = c.req.param('id')
  const existing = await prisma.expense.findUnique({ where: { id } })
  if (!existing) return c.json({ error: 'Expense not found' }, 404)
  await prisma.expense.delete({ where: { id } })
  return c.json({ ok: true })
})

app.get('/tracker/stats', async (c) => {
  const query = c.req.query()
  const where = buildWhere(query)
  const expenses = await prisma.expense.findMany({
    where,
    include: { category: true },
    orderBy: { date: 'asc' },
  })

  const total = expenses.reduce((sum, e) => sum + e.amount, 0)
  const count = expenses.length

  const catMap = new Map()
  for (const e of expenses) {
    const entry = catMap.get(e.categoryId) ?? {
      id: e.categoryId,
      name: e.category?.name ?? 'Unknown',
      color: categoryColor(e.category?.color),
      emoji: e.category?.emoji ?? '💸',
      total: 0,
      count: 0,
    }
    entry.total += e.amount
    entry.count += 1
    catMap.set(e.categoryId, entry)
  }
  const byCategory = Array.from(catMap.values()).sort((a: any, b: any) => b.total - a.total)

  const from = parseDate(query.from)
  const to = parseDate(query.to, true)
  let start: Date
  let end: Date
  if (from && to) {
    start = from
    end = to
  } else if (expenses.length > 0) {
    start = new Date(expenses[0].date)
    end = new Date(expenses[expenses.length - 1].date)
  } else {
    start = new Date()
    end = new Date()
  }
  start.setHours(0, 0, 0, 0)
  end.setHours(0, 0, 0, 0)
  const spanDays = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000) + 1)
  const granularity = spanDays <= 45 ? 'day' : 'month'

  const buckets = new Map<string, number>()
  const cursor = new Date(start)
  if (granularity === 'day') {
    while (cursor <= end) {
      buckets.set(cursor.toISOString().slice(0, 10), 0)
      cursor.setDate(cursor.getDate() + 1)
    }
  } else {
    cursor.setDate(1)
    const endMonth = new Date(end)
    endMonth.setDate(1)
    while (cursor <= endMonth) {
      buckets.set(cursor.toISOString().slice(0, 7), 0)
      cursor.setMonth(cursor.getMonth() + 1)
    }
  }
  for (const e of expenses) {
    const d = new Date(e.date)
    const key = granularity === 'day' ? d.toISOString().slice(0, 10) : d.toISOString().slice(0, 7)
    if (buckets.has(key)) buckets.set(key, (buckets.get(key) ?? 0) + e.amount)
  }
  const byPeriod = Array.from(buckets.entries()).map(([key, value]) => ({
    key,
    total: Math.round(value * 100) / 100,
  }))

  return c.json({
    total: Math.round(total * 100) / 100,
    count,
    average: count > 0 ? Math.round((total / count) * 100) / 100 : 0,
    perDay: Math.round((total / spanDays) * 100) / 100,
    byCategory,
    byPeriod,
    granularity,
    range: { start: start.toISOString(), end: end.toISOString() },
  })
})

app.get('/tracker/categories', async (c) => {
  await ensureCategories()
  const categories = await prisma.category.findMany({ orderBy: { sortOrder: 'asc' } })
  return c.json({ categories })
})

app.post('/tracker/categories', async (c) => {
  const body = await c.req.json().catch(() => null)
  if (!body) return c.json({ error: 'Invalid JSON body' }, 400)
  const name = String(body.name ?? '').trim()
  if (!name) return c.json({ error: 'Name is required' }, 400)
  const existing = await prisma.category.findUnique({ where: { name } })
  if (existing) return c.json({ error: 'Category already exists' }, 409)
  const max = await prisma.category.aggregate({ _max: { sortOrder: true } })
  const created = await prisma.category.create({
    data: {
      name,
      color: body.color ? String(body.color) : '#6366f1',
      emoji: body.emoji ? String(body.emoji) : '💸',
      sortOrder: (max._max.sortOrder ?? 0) + 1,
    },
  })
  return c.json({ category: created }, 201)
})

app.delete('/tracker/categories/:id', async (c) => {
  const id = c.req.param('id')
  const used = await prisma.expense.count({ where: { categoryId: id } })
  if (used > 0) return c.json({ error: `Category is used by ${used} expense(s)` }, 409)
  await prisma.category.delete({ where: { id } }).catch(() => null)
  return c.json({ ok: true })
})

app.post('/tracker/data/reset', async (c) => {
  const body = await c.req.json().catch(() => ({}))
  await prisma.expense.deleteMany({})
  if (body?.mode === 'all') {
    await prisma.category.deleteMany({})
    await ensureCategories()
  }
  return c.json({ ok: true })
})

app.post('/tracker/data/demo', async (c) => {
  await ensureCategories()
  await seedDemoData()
  const expenses = await prisma.expense.findMany({
    include: { category: true },
    orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
  })
  return c.json({ expenses: expenses.map(serializeExpense) })
})

export default app
