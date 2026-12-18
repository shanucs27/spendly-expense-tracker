import { Hono } from 'hono'
import { DEFAULT_CATEGORY_COLOR, categoryColor } from './src/lib/category-color'
import {
  allowsHeaderSession,
  clearLoginFailures,
  clearSessionCookie,
  clientIp,
  createSession,
  destroySession,
  hashPassword,
  isSameOrigin,
  isValidEmail,
  normalizeEmail,
  rateLimitKey,
  rateLimitStatus,
  readSessionToken,
  recordLoginFailure,
  requiresOriginCheck,
  resolveSession,
  sessionTokenBody,
  setSessionCookie,
  validatePassword,
  verifyAgainstDummyHash,
  verifyPassword,
  type SessionUser,
} from './src/lib/auth'
import { prisma } from './src/lib/db'

const app = new Hono<{ Variables: { userId: string; user: SessionUser } }>()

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

async function ensureCategories(userId: string): Promise<boolean> {
  const count = await prisma.category.count({ where: { userId } })
  if (count > 0) return false
  await prisma.category.createMany({
    data: DEFAULT_CATEGORIES.map((category, index) => ({ ...category, sortOrder: index, userId })),
  })
  return true
}

async function seedDemoData(userId: string) {
  const categories = await prisma.category.findMany({ where: { userId } })
  if (categories.length === 0) {
    await ensureCategories(userId)
    categories.push(...(await prisma.category.findMany({ where: { userId } })))
  }
  const byName = new Map(categories.map((category) => [category.name, category]))
  const fallback = categories[0]!
  const now = new Date()
  const rows = DEMO_EXPENSES.map((demo) => {
    const date = new Date(now)
    date.setDate(date.getDate() - demo.daysAgo)
    date.setHours(12, 0, 0, 0)
    return {
      amount: demo.amount,
      description: demo.desc,
      note: demo.note ?? null,
      date,
      categoryId: (byName.get(demo.category) ?? fallback).id,
      userId,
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

function buildWhere(userId: string, query: Record<string, string>) {
  const where: Record<string, unknown> = { userId }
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

const serializeCategory = (c: any) => ({
  id: c.id,
  name: c.name,
  color: c.color,
  emoji: c.emoji,
  sortOrder: c.sortOrder,
})

const serializeUser = (user: SessionUser) => ({ id: user.id, email: user.email, name: user.name })

// Cross-origin guard for every mutating request served by this app.
app.use('*', async (c, next) => {
  if (requiresOriginCheck(c.req.method) && !isSameOrigin(c)) {
    return c.json({ error: 'Cross-origin request rejected.' }, 403)
  }
  await next()
})

/**
 * The public preview gateway forwards only a fixed set of request headers — it
 * strips `Cookie`, `Authorization` and every custom header — and drops
 * `Set-Cookie` from responses (verified 2026-12-18), so neither the cookie nor a
 * header reaches the app there. What does arrive is the request body, so preview
 * traffic carries the session in the body of this one POST and is re-dispatched
 * internally, where the bearer token is read as usual.
 *
 * Gated on the preview marker and restricted to this app's own API paths: on any
 * other deployment it is not routed at all.
 */
app.post('/session-rpc', async (c) => {
  if (!allowsHeaderSession(c)) return c.json({ error: 'Not available.' }, 404)

  const payload = await c.req.json().catch(() => null)
  if (!payload) return c.json({ error: 'Invalid JSON body' }, 400)

  const token = String(payload.sessionToken ?? '')
  if (!token) return c.json({ error: 'Authentication required.' }, 401)

  const method = String(payload.method ?? 'GET').toUpperCase()
  const path = String(payload.path ?? '')
  let target: URL
  try {
    if (/^[a-z][a-z0-9+.-]*:/i.test(path) || path.startsWith('//')) throw new Error('absolute')
    target = new URL(path, 'http://internal.local')
  } catch {
    return c.json({ error: 'Invalid path.' }, 400)
  }
  const allowed =
    /^\/tracker(\/|$)/.test(target.pathname) ||
    target.pathname === '/auth/session' ||
    target.pathname === '/auth/logout'
  if (!allowed) return c.json({ error: 'Path not allowed.' }, 400)

  const headers = new Headers({ 'content-type': 'application/json', authorization: `Bearer ${token}` })
  const marker = c.req.header('x-shogo-runtime-for')
  if (marker) headers.set('x-shogo-runtime-for', marker)

  const url = new URL(`${target.pathname}${target.search}`, c.req.url)
  const body = payload.body === undefined || method === 'GET' ? undefined : JSON.stringify(payload.body)
  const response = await app.fetch(new Request(url, { method, headers, body }))

  return new Response(response.body, {
    status: response.status,
    headers: { 'content-type': response.headers.get('content-type') ?? 'application/json' },
  })
})

app.post('/auth/signup', async (c) => {
  const body = await c.req.json().catch(() => null)
  if (!body) return c.json({ error: 'Invalid JSON body' }, 400)

  const email = normalizeEmail(body.email)
  const password = String(body.password ?? '')
  const name = body.name ? String(body.name).trim() : null

  if (!isValidEmail(email)) return c.json({ error: 'Enter a valid email address.' }, 400)
  const passwordError = validatePassword(password)
  if (passwordError) return c.json({ error: passwordError }, 400)

  const existing = await prisma.user.findUnique({ where: { email } })
  if (existing) return c.json({ error: 'An account with this email already exists.' }, 409)

  const user = await prisma.user.create({
    data: { email, name, passwordHash: await hashPassword(password) },
  })
  await ensureCategories(user.id)
  const token = await createSession(user.id)
  setSessionCookie(c, token)

  return c.json({ user: serializeUser(user), ...sessionTokenBody(c, token) }, 201)
})

app.post('/auth/login', async (c) => {
  const body = await c.req.json().catch(() => null)
  if (!body) return c.json({ error: 'Invalid JSON body' }, 400)

  const email = normalizeEmail(body.email)
  const password = String(body.password ?? '')
  if (!email || !password) return c.json({ error: 'Email and password are required.' }, 400)

  const key = rateLimitKey(clientIp(c), email)
  const limit = rateLimitStatus(key)
  if (limit.blocked) {
    return c.json(
      { error: `Too many sign-in attempts. Try again in ${limit.retryAfter} seconds.` },
      429,
      { 'Retry-After': String(limit.retryAfter) },
    )
  }

  const user = await prisma.user.findUnique({ where: { email } })
  const valid = user ? await verifyPassword(password, user.passwordHash) : await verifyAgainstDummyHash(password)

  if (!user || !valid) {
    recordLoginFailure(key)
    return c.json({ error: 'Email or password is incorrect.' }, 401)
  }

  clearLoginFailures(key)
  const token = await createSession(user.id)
  setSessionCookie(c, token)
  return c.json({ user: serializeUser(user), ...sessionTokenBody(c, token) })
})

app.post('/auth/logout', async (c) => {
  await destroySession(readSessionToken(c))
  clearSessionCookie(c)
  return c.json({ ok: true })
})

app.get('/auth/session', async (c) => {
  const session = await resolveSession(readSessionToken(c))
  if (!session) return c.json({ error: 'Not signed in.' }, 401)
  return c.json({ user: serializeUser(session.user) })
})

app.use('/tracker/*', async (c, next) => {
  const session = await resolveSession(readSessionToken(c))
  if (!session) return c.json({ error: 'Authentication required.' }, 401)
  c.set('userId', session.user.id)
  c.set('user', session.user)
  await next()
})

app.get('/tracker/bootstrap', async (c) => {
  const userId = c.get('userId')
  await ensureCategories(userId)
  const [categories, expenses, legacyExpenseCount] = await Promise.all([
    prisma.category.findMany({ where: { userId }, orderBy: { sortOrder: 'asc' } }),
    prisma.expense.findMany({
      where: { userId },
      include: { category: true },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    }),
    prisma.expense.count({ where: { userId: null } }),
  ])
  return c.json({
    categories: categories.map(serializeCategory),
    expenses: expenses.map(serializeExpense),
    legacyExpenseCount,
  })
})

app.get('/tracker/expenses', async (c) => {
  const userId = c.get('userId')
  const query = c.req.query()
  const where = buildWhere(userId, query)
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
  const userId = c.get('userId')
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

  const category = await prisma.category.findFirst({ where: { id: categoryId, userId } })
  if (!category) return c.json({ error: 'Category not found' }, 404)

  const created = await prisma.expense.create({
    data: {
      amount: Math.round(amount * 100) / 100,
      description,
      note: body.note ? String(body.note).trim() : null,
      date,
      categoryId,
      userId,
    },
    include: { category: true },
  })
  return c.json({ expense: serializeExpense(created) }, 201)
})

app.patch('/tracker/expenses/:id', async (c) => {
  const userId = c.get('userId')
  const id = c.req.param('id')
  const body = await c.req.json().catch(() => null)
  if (!body) return c.json({ error: 'Invalid JSON body' }, 400)
  const existing = await prisma.expense.findFirst({ where: { id, userId } })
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
    const category = await prisma.category.findFirst({ where: { id: String(body.categoryId), userId } })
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
  const userId = c.get('userId')
  const id = c.req.param('id')
  const existing = await prisma.expense.findFirst({ where: { id, userId } })
  if (!existing) return c.json({ error: 'Expense not found' }, 404)
  await prisma.expense.delete({ where: { id } })
  return c.json({ ok: true })
})

app.get('/tracker/stats', async (c) => {
  const userId = c.get('userId')
  const query = c.req.query()
  const where = buildWhere(userId, query)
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
  const userId = c.get('userId')
  await ensureCategories(userId)
  const categories = await prisma.category.findMany({ where: { userId }, orderBy: { sortOrder: 'asc' } })
  return c.json({ categories: categories.map(serializeCategory) })
})

app.post('/tracker/categories', async (c) => {
  const userId = c.get('userId')
  const body = await c.req.json().catch(() => null)
  if (!body) return c.json({ error: 'Invalid JSON body' }, 400)
  const name = String(body.name ?? '').trim()
  if (!name) return c.json({ error: 'Name is required' }, 400)
  const existing = await prisma.category.findFirst({ where: { userId, name } })
  if (existing) return c.json({ error: 'Category already exists' }, 409)
  const max = await prisma.category.aggregate({ where: { userId }, _max: { sortOrder: true } })
  const created = await prisma.category.create({
    data: {
      name,
      color: body.color ? String(body.color) : '#6366f1',
      emoji: body.emoji ? String(body.emoji) : '💸',
      sortOrder: (max._max.sortOrder ?? 0) + 1,
      userId,
    },
  })
  return c.json({ category: serializeCategory(created) }, 201)
})

app.delete('/tracker/categories/:id', async (c) => {
  const userId = c.get('userId')
  const id = c.req.param('id')
  const category = await prisma.category.findFirst({ where: { id, userId } })
  if (!category) return c.json({ error: 'Category not found' }, 404)
  const used = await prisma.expense.count({ where: { categoryId: id, userId } })
  if (used > 0) return c.json({ error: `Category is used by ${used} expense(s)` }, 409)
  await prisma.category.delete({ where: { id } })
  return c.json({ ok: true })
})

app.post('/tracker/data/reset', async (c) => {
  const userId = c.get('userId')
  const body = await c.req.json().catch(() => ({}))
  await prisma.expense.deleteMany({ where: { userId } })
  if (body?.mode === 'all') {
    await prisma.category.deleteMany({ where: { userId } })
    await ensureCategories(userId)
  }
  return c.json({ ok: true })
})

app.post('/tracker/data/demo', async (c) => {
  const userId = c.get('userId')
  await seedDemoData(userId)
  const expenses = await prisma.expense.findMany({
    where: { userId },
    include: { category: true },
    orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
  })
  return c.json({ expenses: expenses.map(serializeExpense) })
})

/**
 * One-time adoption of rows that predate accounts. Rows with `userId = null`
 * are invisible until someone explicitly claims them; the conditional
 * `updateMany` makes sure only the first claimant wins.
 */
app.post('/tracker/data/adopt', async (c) => {
  const userId = c.get('userId')
  const legacy = await prisma.expense.findMany({
    where: { userId: null },
    select: { id: true, categoryId: true },
  })
  if (legacy.length === 0) return c.json({ adopted: 0 })

  const legacyCategoryIds = [...new Set(legacy.map((expense) => expense.categoryId))]
  const [legacyCategories, mine] = await Promise.all([
    prisma.category.findMany({ where: { id: { in: legacyCategoryIds } } }),
    prisma.category.findMany({ where: { userId } }),
  ])
  const mineByName = new Map(mine.map((category) => [category.name, category.id]))
  let adopted = 0

  await prisma.$transaction(async (tx) => {
    const target = new Map<string, string>()
    for (const category of legacyCategories) {
      const existing = mineByName.get(category.name)
      if (existing) {
        target.set(category.id, existing)
        continue
      }
      const claimed = await tx.category.updateMany({
        where: { id: category.id, userId: null },
        data: { userId },
      })
      if (claimed.count === 1) {
        target.set(category.id, category.id)
        mineByName.set(category.name, category.id)
        continue
      }
      const copy = await tx.category.create({
        data: {
          name: category.name,
          color: category.color,
          emoji: category.emoji,
          sortOrder: category.sortOrder,
          userId,
        },
      })
      target.set(category.id, copy.id)
      mineByName.set(category.name, copy.id)
    }

    for (const expense of legacy) {
      const categoryId = target.get(expense.categoryId) ?? expense.categoryId
      const claimed = await tx.expense.updateMany({
        where: { id: expense.id, userId: null },
        data: { userId, categoryId },
      })
      adopted += claimed.count
    }
  })

  return c.json({ adopted })
})

export default app
