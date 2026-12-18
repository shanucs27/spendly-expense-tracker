import { afterAll, afterEach, beforeEach, describe, expect, test } from 'bun:test'
import {
  clearStoredSessionToken,
  readStoredSessionToken,
  sessionFetch,
  storeSessionToken,
} from '../src/lib/session-token'

type Recorder = { map: Map<string, string>; writes: number }

function install(name: 'sessionStorage' | 'localStorage', mode: 'ok' | 'throws' = 'ok'): Recorder {
  const recorder: Recorder = { map: new Map(), writes: 0 }
  const storage = {
    getItem: (key: string) => {
      if (mode === 'throws') throw new Error(`${name} is blocked`)
      return recorder.map.get(key) ?? null
    },
    setItem: (key: string, value: string) => {
      if (mode === 'throws') throw new Error(`${name} is blocked`)
      recorder.writes += 1
      recorder.map.set(key, value)
    },
    removeItem: (key: string) => {
      if (mode === 'throws') throw new Error(`${name} is blocked`)
      recorder.map.delete(key)
    },
    clear: () => recorder.map.clear(),
    key: (index: number) => [...recorder.map.keys()][index] ?? null,
    get length() {
      return recorder.map.size
    },
  }
  Object.defineProperty(globalThis, name, { value: storage, configurable: true, writable: true })
  return recorder
}

const token = 'a'.repeat(64)
const originalSession = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
const originalLocal = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
const originalFetch = globalThis.fetch
const calls: { url: string; init: RequestInit | undefined }[] = []

afterAll(() => {
  if (originalSession) Object.defineProperty(globalThis, 'sessionStorage', originalSession)
  else delete (globalThis as Record<string, unknown>).sessionStorage
  if (originalLocal) Object.defineProperty(globalThis, 'localStorage', originalLocal)
  else delete (globalThis as Record<string, unknown>).localStorage
  globalThis.fetch = originalFetch
})

beforeEach(() => {
  install('sessionStorage')
  install('localStorage')
  calls.length = 0
  globalThis.fetch = ((url: string, init?: RequestInit) => {
    calls.push({ url, init })
    return Promise.resolve(new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }))
  }) as typeof fetch
})

afterEach(() => {
  clearStoredSessionToken()
})

describe('stored preview session token', () => {
  test('a stored token is readable and clears on demand', () => {
    expect(readStoredSessionToken()).toBeNull()

    storeSessionToken(token)
    expect(readStoredSessionToken()).toBe(token)

    clearStoredSessionToken()
    expect(readStoredSessionToken()).toBeNull()
  })

  test('the token never goes to localStorage', () => {
    const local = install('localStorage')
    storeSessionToken(token)
    expect(local.writes).toBe(0)
    expect([...local.map.keys()]).toHaveLength(0)
  })

  test('a browser with blocked storage degrades instead of throwing', () => {
    install('sessionStorage', 'throws')
    expect(() => storeSessionToken(token)).not.toThrow()
    expect(readStoredSessionToken()).toBeNull()
    expect(() => clearStoredSessionToken()).not.toThrow()
  })

  test('without a stored token requests go straight to their own URL', async () => {
    await sessionFetch('/api/tracker/bootstrap')
    expect(calls).toHaveLength(1)
    expect(calls[0]!.url).toBe('/api/tracker/bootstrap')
  })

  test('with a stored token the request is carried in a body POST to the preview RPC route', async () => {
    storeSessionToken(token)

    await sessionFetch('/api/tracker/expenses?from=2026-12-01', { method: 'GET' })
    await sessionFetch('/api/tracker/expenses', { method: 'POST', body: JSON.stringify({ amount: 5 }) })

    expect(calls.map((call) => call.url)).toEqual(['/api/session-rpc', '/api/session-rpc'])
    const first = JSON.parse(String(calls[0]!.init!.body))
    expect(first).toEqual({
      sessionToken: token,
      method: 'GET',
      path: '/tracker/expenses?from=2026-12-01',
    })
    const second = JSON.parse(String(calls[1]!.init!.body))
    expect(second).toEqual({
      sessionToken: token,
      method: 'POST',
      path: '/tracker/expenses',
      body: { amount: 5 },
    })
    expect(calls[0]!.init!.headers).not.toHaveProperty('Authorization')
  })
})
