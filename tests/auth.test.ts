import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { Hono } from 'hono'
import app from '../custom-routes'
import { resetLoginFailures } from '../src/lib/auth'
import { createAllRoutes } from '../src/generated'
import { prisma } from '../src/lib/db'
import {
  authed,
  deleteRows,
  deleteUsers,
  json,
  sessionCookie,
  signUp,
  type TestUser,
} from './auth-helpers'

const createdUserIds: string[] = []
const createdExpenseIds: string[] = []
const createdCategoryIds: string[] = []

const fullApp = new Hono()
fullApp.route('/api', createAllRoutes(prisma))
fullApp.route('/api', app)

async function makeUser(): Promise<TestUser> {
  const user = await signUp()
  createdUserIds.push(user.id)
  return user
}

beforeAll(() => {
  resetLoginFailures()
})

afterAll(async () => {
  await deleteUsers(createdUserIds)
  await deleteRows(createdExpenseIds, createdCategoryIds)
  resetLoginFailures()
  await prisma.$disconnect()
})

describe('unauthenticated access', () => {
  test('every tracker endpoint answers 401 without a session cookie', async () => {
    const user = await makeUser()
    const bootstrap = await json<{ categories: { id: string }[] }>(
      await app.request('/tracker/bootstrap', authed(user.cookie)),
    )
    const categoryId = bootstrap.categories[0]!.id

    const cases: { method: string; path: string; body?: unknown }[] = [
      { method: 'GET', path: '/tracker/bootstrap' },
      { method: 'GET', path: '/tracker/expenses' },
      { method: 'GET', path: '/tracker/stats' },
      { method: 'GET', path: '/tracker/categories' },
      { method: 'POST', path: '/tracker/expenses', body: { amount: 5, description: 'x', categoryId } },
      { method: 'PATCH', path: '/tracker/expenses/anything', body: { amount: 6 } },
      { method: 'DELETE', path: '/tracker/expenses/anything' },
      { method: 'POST', path: '/tracker/categories', body: { name: 'Sneaky' } },
      { method: 'DELETE', path: '/tracker/categories/anything' },
      { method: 'POST', path: '/tracker/data/reset', body: { mode: 'all' } },
      { method: 'POST', path: '/tracker/data/demo' },
      { method: 'POST', path: '/tracker/data/adopt' },
    ]

    for (const request of cases) {
      const init: RequestInit = { method: request.method }
      if (request.body) {
        init.headers = { 'content-type': 'application/json' }
        init.body = JSON.stringify(request.body)
      }
      const res = await app.request(request.path, init)
      expect({ path: request.path, status: res.status }).toEqual({ path: request.path, status: 401 })
    }
  })

  test('an unauthenticated reset deletes nothing', async () => {
    const user = await makeUser()
    const bootstrap = await json<{ categories: { id: string }[] }>(
      await app.request('/tracker/bootstrap', authed(user.cookie)),
    )
    const created = await json<{ expense: { id: string } }>(
      await app.request(
        '/tracker/expenses',
        authed(user.cookie, {
          method: 'POST',
          body: JSON.stringify({
            amount: 9.5,
            description: 'Survives an anonymous reset',
            categoryId: bootstrap.categories[0]!.id,
          }),
        }),
      ),
    )
    createdExpenseIds.push(created.expense.id)

    const reset = await app.request('/tracker/data/reset', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ mode: 'all' }),
    })
    expect(reset.status).toBe(401)

    const after = await json<{ expenses: { id: string }[] }>(
      await app.request('/tracker/bootstrap', authed(user.cookie)),
    )
    expect(after.expenses.map((expense) => expense.id)).toContain(created.expense.id)
  })

  test('an unknown or expired cookie is not a session', async () => {
    const unknown = await app.request('/tracker/bootstrap', authed('session=deadbeef'))
    expect(unknown.status).toBe(401)

    const user = await makeUser()
    const token = user.cookie.replace('session=', '')
    await prisma.session.updateMany({
      where: { id: token },
      data: { expiresAt: new Date(Date.now() - 1000) },
    })
    const expired = await app.request('/tracker/bootstrap', authed(user.cookie))
    expect(expired.status).toBe(401)
  })

  test('the SDK-generated CRUD routes are closed', async () => {
    for (const path of ['/api/users', '/api/expenses', '/api/categories', '/api/sessions']) {
      const res = await fullApp.request(path)
      expect({ path, status: res.status }).toEqual({ path, status: 401 })
    }
  })
})

describe('accounts', () => {
  test('sign-up stores an argon2id hash and never returns it', async () => {
    const user = await makeUser()
    const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } })
    expect(stored.passwordHash.startsWith('$argon2id$')).toBe(true)
    expect(stored.passwordHash).not.toContain(user.password)

    const login = await app.request('/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: user.email, password: user.password }),
    })
    expect(login.status).toBe(200)

    const bodies = await Promise.all([
      login.text(),
      (await app.request('/auth/session', authed(user.cookie))).text(),
      (await app.request('/tracker/bootstrap', authed(user.cookie))).text(),
      (await app.request('/tracker/categories', authed(user.cookie))).text(),
    ])
    for (const body of bodies) {
      expect(body).not.toContain('passwordHash')
      expect(body).not.toContain('$argon2id$')
      expect(body).not.toContain(user.password)
    }
  })

  test('the session cookie is HttpOnly and SameSite=Lax', async () => {
    const res = await app.request('/auth/signup', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: `dev2-cookie-${Date.now()}@example.test`,
        password: 'correct-horse-battery',
      }),
    })
    expect(res.status).toBe(201)
    const created = await json<{ user: { id: string } }>(res)
    createdUserIds.push(created.user.id)

    const header = res.headers.get('set-cookie') ?? ''
    expect(header).toContain('HttpOnly')
    expect(header.toLowerCase()).toContain('samesite=lax')
    expect(header).toContain('Path=/')
    expect(sessionCookie(res)).toBe(header.match(/session=[^;]+/)![0])
  })

  test('sign-out invalidates the session server-side', async () => {
    const user = await makeUser()
    expect((await app.request('/tracker/bootstrap', authed(user.cookie))).status).toBe(200)

    const logout = await app.request('/auth/logout', authed(user.cookie, { method: 'POST' }))
    expect(logout.status).toBe(200)

    expect((await app.request('/tracker/bootstrap', authed(user.cookie))).status).toBe(401)
    const remaining = await prisma.session.count({
      where: { id: user.cookie.replace('session=', '') },
    })
    expect(remaining).toBe(0)
  })

  test('weak and common passwords are rejected', async () => {
    for (const password of ['short', 'password123', '12345678']) {
      const res = await app.request('/auth/signup', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: `dev2-weak-${Date.now()}@example.test`, password }),
      })
      expect({ password, status: res.status }).toEqual({ password, status: 400 })
    }
  })

  test('login failures back off after five attempts without revealing the email', async () => {
    resetLoginFailures()
    const user = await makeUser()
    const attempt = (password: string, email = user.email) =>
      app.request('/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })

    for (let index = 0; index < 5; index += 1) {
      const res = await attempt('definitely-wrong')
      expect(res.status).toBe(401)
      expect((await json<{ error: string }>(res)).error).toBe('Email or password is incorrect.')
    }

    const blocked = await attempt('definitely-wrong')
    expect(blocked.status).toBe(429)
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0)

    const unknownEmail = await attempt('definitely-wrong', `nobody-${Date.now()}@example.test`)
    expect(unknownEmail.status).toBe(401)
    expect((await json<{ error: string }>(unknownEmail)).error).toBe('Email or password is incorrect.')

    resetLoginFailures()
  })

  test('cross-origin mutations are rejected, same-origin ones are allowed', async () => {
    const user = await makeUser()
    const bootstrap = await json<{ categories: { id: string }[] }>(
      await app.request('/tracker/bootstrap', authed(user.cookie)),
    )

    const crossOrigin = await app.request(
      '/tracker/expenses',
      authed(user.cookie, {
        method: 'POST',
        headers: { origin: 'https://evil.example' },
        body: JSON.stringify({
          amount: 5,
          description: 'Cross-origin write',
          categoryId: bootstrap.categories[0]!.id,
        }),
      }),
    )
    expect(crossOrigin.status).toBe(403)

    const sameOrigin = await app.request(
      '/tracker/expenses',
      authed(user.cookie, {
        method: 'POST',
        headers: { origin: 'http://localhost', host: 'localhost' },
        body: JSON.stringify({
          amount: 5,
          description: 'Same-origin write',
          categoryId: bootstrap.categories[0]!.id,
        }),
      }),
    )
    expect(sameOrigin.status).toBe(201)
    createdExpenseIds.push((await json<{ expense: { id: string } }>(sameOrigin)).expense.id)
  })
})

describe('preview session transport', () => {
  const PREVIEW_HOST = 'd115c50e-1708-4935-9e40-8891e9e0b807.preview.shogo.ai'
  const previousPreviewUrl = process.env.PUBLIC_PREVIEW_URL
  const previousPreviewUrlAlt = process.env.PREVIEW_URL

  const tokenOf = (user: TestUser) => user.cookie.replace('session=', '')

  /** `undefined` = this deployment is not the preview, whatever the request carries. */
  const asDeployment = (url: string | undefined) => {
    if (url === undefined) delete process.env.PUBLIC_PREVIEW_URL
    else process.env.PUBLIC_PREVIEW_URL = url
  }

  beforeAll(() => {
    asDeployment(undefined)
  })

  afterAll(() => {
    if (previousPreviewUrl === undefined) delete process.env.PUBLIC_PREVIEW_URL
    else process.env.PUBLIC_PREVIEW_URL = previousPreviewUrl
    if (previousPreviewUrlAlt === undefined) delete process.env.PREVIEW_URL
    else process.env.PREVIEW_URL = previousPreviewUrlAlt
  })

  test('a bearer token is refused on any host that is not the preview gateway', async () => {
    asDeployment(undefined)
    const user = await makeUser()
    const token = tokenOf(user)

    for (const host of [
      'spendly.example.com',
      'localhost:8080',
      'preview.shogo.ai',
      'preview.shogo.ai.evil.example',
      'evilpreview.shogo.ai',
    ]) {
      const res = await app.request('/tracker/bootstrap', {
        headers: { authorization: `Bearer ${token}`, host },
      })
      expect({ host, status: res.status }).toEqual({ host, status: 401 })
    }

    const noBearer = await app.request('/tracker/bootstrap', { headers: { host: PREVIEW_HOST } })
    expect(noBearer.status).toBe(401)

    const malformed = await app.request('/tracker/bootstrap', {
      headers: { authorization: `Token ${token}`, host: PREVIEW_HOST },
    })
    expect(malformed.status).toBe(401)
  })

  test('no request header can turn the fallback on in a non-preview deployment', async () => {
    asDeployment(undefined)
    const user = await makeUser()
    const token = tokenOf(user)

    for (const marker of ['ws:proj:d115c50e-1708-4935-9e40-8891e9e0b807', 'ws:proj:someone-else', '']) {
      const res = await app.request('/tracker/bootstrap', {
        headers: {
          authorization: `Bearer ${token}`,
          host: '67.213.118.79:20331',
          'x-shogo-runtime-for': marker,
          'x-forwarded-host': 'spoofed.example',
        },
      })
      expect({ marker, status: res.status }).toEqual({ marker, status: 401 })
    }

    const rpc = await app.request('/session-rpc', {
      method: 'POST',
      headers: { 'content-type': 'application/json', host: '67.213.118.79:20331' },
      body: JSON.stringify({ sessionToken: token, path: '/tracker/bootstrap' }),
    })
    expect(rpc.status).toBe(404)
  })

  test('a published deployment URL does not enable the fallback', async () => {
    asDeployment('https://spendly.example.com')
    const user = await makeUser()

    const res = await app.request('/tracker/bootstrap', {
      headers: { authorization: `Bearer ${tokenOf(user)}`, host: 'spendly.example.com' },
    })
    expect(res.status).toBe(401)

    process.env.PREVIEW_URL = 'https://preview.shogo.ai'
    const bare = await app.request('/tracker/bootstrap', {
      headers: { authorization: `Bearer ${tokenOf(user)}`, host: 'spendly.example.com' },
    })
    expect(bare.status).toBe(401)

    asDeployment(undefined)
    delete process.env.PREVIEW_URL
  })

  test('a bearer token is accepted on the preview gateway', async () => {
    const user = await makeUser()
    const token = tokenOf(user)

    asDeployment(`https://${PREVIEW_HOST}`)
    const onPodAddress = await app.request('/tracker/bootstrap', {
      headers: { authorization: `Bearer ${token}`, host: '67.213.118.79:20331' },
    })
    expect(onPodAddress.status).toBe(200)
    const body = await json<{ categories: unknown[] }>(onPodAddress)
    expect(body.categories.length).toBeGreaterThan(0)

    asDeployment(undefined)
    const viaHost = await app.request('/tracker/bootstrap', {
      headers: { authorization: `Bearer ${token}`, host: PREVIEW_HOST },
    })
    expect(viaHost.status).toBe(200)

    const viaForwardedHost = await app.request('/tracker/bootstrap', {
      headers: { authorization: `Bearer ${token}`, 'x-forwarded-host': PREVIEW_HOST, host: 'internal:3101' },
    })
    expect(viaForwardedHost.status).toBe(200)

    process.env.PREVIEW_URL = `https://${PREVIEW_HOST}`
    const viaAltEnv = await app.request('/tracker/bootstrap', {
      headers: { authorization: `Bearer ${token}`, host: '67.213.118.79:20331' },
    })
    expect(viaAltEnv.status).toBe(200)
    delete process.env.PREVIEW_URL
  })

  test('the cookie still wins when both a cookie and a header are present', async () => {
    const alice = await makeUser()
    const bob = await makeUser()

    const aliceCategories = (
      await json<{ categories: { id: string }[] }>(
        await app.request('/tracker/bootstrap', authed(alice.cookie)),
      )
    ).categories.map((category) => category.id)
    const bobCategories = (
      await json<{ categories: { id: string }[] }>(
        await app.request('/tracker/bootstrap', authed(bob.cookie)),
      )
    ).categories.map((category) => category.id)

    const res = await app.request(
      '/tracker/bootstrap',
      authed(alice.cookie, {
        headers: { authorization: `Bearer ${tokenOf(bob)}`, host: PREVIEW_HOST },
      }),
    )
    expect(res.status).toBe(200)
    const returned = (await json<{ categories: { id: string }[] }>(res)).categories.map((c) => c.id)
    expect(returned.sort()).toEqual(aliceCategories.sort())
    expect(returned).not.toContain(bobCategories[0]!)

    const garbageCookie = await app.request(
      '/tracker/bootstrap',
      authed('session=deadbeef', { headers: { authorization: `Bearer ${tokenOf(bob)}`, host: PREVIEW_HOST } }),
    )
    expect(garbageCookie.status).toBe(401)
  })

  test('sign-out over the header kills the session for the cookie too', async () => {
    const user = await makeUser()
    const token = tokenOf(user)
    const previewHeaders = { authorization: `Bearer ${token}`, host: PREVIEW_HOST }

    expect((await app.request('/auth/session', { headers: previewHeaders })).status).toBe(200)

    const logout = await app.request('/auth/logout', { method: 'POST', headers: previewHeaders })
    expect(logout.status).toBe(200)

    expect((await app.request('/auth/session', { headers: previewHeaders })).status).toBe(401)
    expect((await app.request('/auth/session', authed(user.cookie))).status).toBe(401)
    expect(await prisma.session.count({ where: { id: token } })).toBe(0)
  })

  test('the preview RPC route carries a session in the request body', async () => {
    asDeployment(`https://${PREVIEW_HOST}`)
    const user = await makeUser()
    const token = tokenOf(user)
    const rpc = (payload: Record<string, unknown>) =>
      app.request('/session-rpc', {
        method: 'POST',
        headers: { 'content-type': 'application/json', host: '67.213.118.79:20331' },
        body: JSON.stringify(payload),
      })

    const bootstrap = await rpc({ sessionToken: token, method: 'GET', path: '/tracker/bootstrap' })
    expect(bootstrap.status).toBe(200)
    const bootstrapBody = await json<{ categories: { id: string }[] }>(bootstrap)
    expect(bootstrapBody.categories.length).toBeGreaterThan(0)

    const session = await rpc({ sessionToken: token, path: '/auth/session' })
    expect(session.status).toBe(200)

    const created = await rpc({
      sessionToken: token,
      method: 'POST',
      path: '/tracker/expenses',
      body: { amount: 7.25, description: 'Written through the preview RPC', categoryId: bootstrapBody.categories[0]!.id },
    })
    expect(created.status).toBe(201)
    createdExpenseIds.push((await json<{ expense: { id: string } }>(created)).expense.id)

    expect((await rpc({ method: 'GET', path: '/tracker/bootstrap' })).status).toBe(401)

    for (const path of [
      '/users',
      '/auth/signup',
      '/tracker/../../auth/signup',
      'https://evil.example/tracker/bootstrap',
    ]) {
      const res = await rpc({ sessionToken: token, path })
      expect({ path, status: res.status }).toEqual({ path, status: 400 })
    }

    asDeployment(undefined)
    expect((await rpc({ sessionToken: token, path: '/tracker/bootstrap' })).status).toBe(404)
  })

  test('the sign-in body carries the token only on a preview deployment', async () => {
    const signUpOn = (headers: Record<string, string>, email: string) =>
      app.request('/auth/signup', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body: JSON.stringify({ email, password: 'correct-horse-battery' }),
      })

    asDeployment(`https://${PREVIEW_HOST}`)
    const preview = await signUpOn({ host: '67.213.118.79:20331' }, `dev2-transport-preview-${Date.now()}@example.test`)
    expect(preview.status).toBe(201)
    const previewBody = await json<{ user: { id: string }; sessionToken?: string }>(preview)
    createdUserIds.push(previewBody.user.id)
    expect(previewBody.sessionToken).toMatch(/^[0-9a-f]{64}$/)
    expect(sessionCookie(preview)).toBe(`session=${previewBody.sessionToken}`)

    asDeployment(undefined)
    const viaHost = await signUpOn({ host: PREVIEW_HOST }, `dev2-transport-host-${Date.now()}@example.test`)
    expect(viaHost.status).toBe(201)
    const hostBody = await json<{ user: { id: string }; sessionToken?: string }>(viaHost)
    createdUserIds.push(hostBody.user.id)
    expect(hostBody.sessionToken).toMatch(/^[0-9a-f]{64}$/)

    const plain = await signUpOn({ host: 'spendly.example.com' }, `dev2-transport-plain-${Date.now()}@example.test`)
    expect(plain.status).toBe(201)
    const plainBody = await json<{ user: { id: string }; sessionToken?: string }>(plain)
    createdUserIds.push(plainBody.user.id)
    expect(plainBody.sessionToken).toBeUndefined()
    expect(sessionCookie(plain)).toMatch(/^session=[0-9a-f]{64}$/)
  })
})

describe('per-user isolation', () => {
  test('one user cannot read, patch or delete another user\'s expense', async () => {
    const alice = await makeUser()
    const bob = await makeUser()

    const aliceBootstrap = await json<{ categories: { id: string }[] }>(
      await app.request('/tracker/bootstrap', authed(alice.cookie)),
    )
    const aliceCategory = aliceBootstrap.categories[0]!.id

    const created = await json<{ expense: { id: string } }>(
      await app.request(
        '/tracker/expenses',
        authed(alice.cookie, {
          method: 'POST',
          body: JSON.stringify({ amount: 42, description: 'Alice only', categoryId: aliceCategory }),
        }),
      ),
    )
    const expenseId = created.expense.id
    createdExpenseIds.push(expenseId)

    const bobBootstrap = await json<{ expenses: unknown[]; categories: { id: string }[] }>(
      await app.request('/tracker/bootstrap', authed(bob.cookie)),
    )
    expect(bobBootstrap.expenses).toHaveLength(0)
    expect(bobBootstrap.categories.map((category) => category.id)).not.toContain(aliceCategory)

    const bobList = await json<{ expenses: { id: string }[]; total: number }>(
      await app.request('/tracker/expenses', authed(bob.cookie)),
    )
    expect(bobList.expenses.map((expense) => expense.id)).not.toContain(expenseId)
    expect(bobList.total).toBe(0)

    const bobStats = await json<{ count: number; total: number }>(
      await app.request('/tracker/stats', authed(bob.cookie)),
    )
    expect(bobStats.count).toBe(0)
    expect(bobStats.total).toBe(0)

    const patch = await app.request(
      `/tracker/expenses/${expenseId}`,
      authed(bob.cookie, { method: 'PATCH', body: JSON.stringify({ amount: 1 }) }),
    )
    expect(patch.status).toBe(404)

    const remove = await app.request(`/tracker/expenses/${expenseId}`, authed(bob.cookie, { method: 'DELETE' }))
    expect(remove.status).toBe(404)

    const createInAliceCategory = await app.request(
      '/tracker/expenses',
      authed(bob.cookie, {
        method: 'POST',
        body: JSON.stringify({ amount: 3, description: 'Borrowed category', categoryId: aliceCategory }),
      }),
    )
    expect(createInAliceCategory.status).toBe(404)

    const aliceStillThere = await json<{ expenses: { id: string; amount: number }[] }>(
      await app.request('/tracker/bootstrap', authed(alice.cookie)),
    )
    const survivor = aliceStillThere.expenses.find((expense) => expense.id === expenseId)
    expect(survivor?.amount).toBe(42)
  })

  test('reset only clears the caller\'s rows', async () => {
    const alice = await makeUser()
    const bob = await makeUser()

    const bootstrapFor = async (user: TestUser) =>
      json<{ categories: { id: string }[] }>(await app.request('/tracker/bootstrap', authed(user.cookie)))

    const aliceCategory = (await bootstrapFor(alice)).categories[0]!.id
    const bobCategory = (await bootstrapFor(bob)).categories[0]!.id

    const aliceExpense = await json<{ expense: { id: string } }>(
      await app.request(
        '/tracker/expenses',
        authed(alice.cookie, {
          method: 'POST',
          body: JSON.stringify({ amount: 11, description: 'Alice keeps this', categoryId: aliceCategory }),
        }),
      ),
    )
    const bobExpense = await json<{ expense: { id: string } }>(
      await app.request(
        '/tracker/expenses',
        authed(bob.cookie, {
          method: 'POST',
          body: JSON.stringify({ amount: 22, description: 'Bob clears this', categoryId: bobCategory }),
        }),
      ),
    )
    createdExpenseIds.push(aliceExpense.expense.id, bobExpense.expense.id)

    const reset = await app.request(
      '/tracker/data/reset',
      authed(bob.cookie, { method: 'POST', body: JSON.stringify({ mode: 'all' }) }),
    )
    expect(reset.status).toBe(200)

    const aliceAfter = await json<{ expenses: { id: string }[] }>(
      await app.request('/tracker/bootstrap', authed(alice.cookie)),
    )
    expect(aliceAfter.expenses.map((expense) => expense.id)).toContain(aliceExpense.expense.id)

    const bobAfter = await json<{ expenses: unknown[]; categories: unknown[] }>(
      await app.request('/tracker/bootstrap', authed(bob.cookie)),
    )
    expect(bobAfter.expenses).toHaveLength(0)
    expect(bobAfter.categories.length).toBeGreaterThan(0)
  })
})

describe('legacy data adoption', () => {
  test('pre-account rows are invisible until adopted, and adoptable only once', async () => {
    const category = await prisma.category.create({
      data: { name: `Legacy ${Date.now()}`, color: '#123456', emoji: '🕰️' },
    })
    createdCategoryIds.push(category.id)

    const legacyExpenses = await prisma.expense.createManyAndReturn({
      data: [
        { amount: 3.25, description: 'Legacy coffee', categoryId: category.id, userId: null },
        { amount: 17.5, description: 'Legacy lunch', categoryId: category.id, userId: null },
      ],
    })
    createdExpenseIds.push(...legacyExpenses.map((expense) => expense.id))

    const user = await makeUser()
    const before = await json<{ expenses: unknown[]; legacyExpenseCount: number }>(
      await app.request('/tracker/bootstrap', authed(user.cookie)),
    )
    expect(before.expenses).toHaveLength(0)
    expect(before.legacyExpenseCount).toBeGreaterThanOrEqual(2)

    const adopt = await json<{ adopted: number }>(
      await app.request('/tracker/data/adopt', authed(user.cookie, { method: 'POST' })),
    )
    expect(adopt.adopted).toBe(2)

    const after = await json<{ expenses: { id: string }[]; legacyExpenseCount: number }>(
      await app.request('/tracker/bootstrap', authed(user.cookie)),
    )
    expect(after.expenses.map((expense) => expense.id).sort()).toEqual(
      legacyExpenses.map((expense) => expense.id).sort(),
    )
    expect(after.legacyExpenseCount).toBe(0)

    const again = await json<{ adopted: number }>(
      await app.request('/tracker/data/adopt', authed(user.cookie, { method: 'POST' })),
    )
    expect(again.adopted).toBe(0)

    const other = await makeUser()
    const otherBootstrap = await json<{ expenses: unknown[] }>(
      await app.request('/tracker/bootstrap', authed(other.cookie)),
    )
    expect(otherBootstrap.expenses).toHaveLength(0)
  })
})
