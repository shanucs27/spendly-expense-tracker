import app from '../custom-routes'
import { prisma } from '../src/lib/db'

export type TestUser = { id: string; email: string; password: string; cookie: string }

let counter = 0

export function sessionCookie(response: Response): string {
  const header = response.headers.get('set-cookie')
  if (!header) throw new Error('Response did not set a session cookie')
  const match = header.match(/session=([^;]+)/)
  if (!match) throw new Error(`No session cookie in: ${header}`)
  return `session=${match[1]}`
}

export async function json<T = any>(response: Response): Promise<T> {
  return (await response.json()) as T
}

export async function signUp(
  overrides: { email?: string; password?: string; name?: string } = {},
): Promise<TestUser> {
  counter += 1
  const email = overrides.email ?? `dev2-auth-${Date.now()}-${counter}@example.test`
  const password = overrides.password ?? 'correct-horse-battery'
  const res = await app.request('/auth/signup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password, name: overrides.name ?? 'Test User' }),
  })
  if (res.status !== 201) {
    throw new Error(`sign-up failed (${res.status}): ${await res.text()}`)
  }
  const body = await json<{ user: { id: string } }>(res)
  return { id: body.user.id, email, password, cookie: sessionCookie(res) }
}

/** Request init carrying the session cookie (and JSON content type by default). */
export function authed(cookie: string, init: RequestInit = {}): RequestInit {
  return {
    ...init,
    headers: { 'content-type': 'application/json', cookie, ...(init.headers as Record<string, string> | undefined) },
  }
}

export async function deleteUsers(userIds: string[]): Promise<void> {
  if (userIds.length === 0) return
  await prisma.expense.deleteMany({ where: { userId: { in: userIds } } })
  await prisma.category.deleteMany({ where: { userId: { in: userIds } } })
  await prisma.session.deleteMany({ where: { userId: { in: userIds } } })
  await prisma.user.deleteMany({ where: { id: { in: userIds } } })
}

export async function deleteRows(expenseIds: string[], categoryIds: string[]): Promise<void> {
  if (expenseIds.length > 0) await prisma.expense.deleteMany({ where: { id: { in: expenseIds } } })
  if (categoryIds.length > 0) await prisma.category.deleteMany({ where: { id: { in: categoryIds } } })
}
