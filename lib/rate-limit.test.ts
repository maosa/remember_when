import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { checkRateLimit, checkRateLimitAsync, clientIpFromHeaders } from '@/lib/rate-limit'

describe('clientIpFromHeaders', () => {
  const h = (init: Record<string, string>) => new Headers(init)

  it('uses the first x-forwarded-for entry when it is an IPv4 or IPv6 address', () => {
    expect(clientIpFromHeaders(h({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1' }))).toBe('203.0.113.7')
    expect(clientIpFromHeaders(h({ 'x-forwarded-for': '2001:db8::1' }))).toBe('2001:db8::1')
  })

  it('falls back to x-real-ip, then "unknown"', () => {
    expect(clientIpFromHeaders(h({ 'x-real-ip': '198.51.100.2' }))).toBe('198.51.100.2')
    expect(clientIpFromHeaders(h({}))).toBe('unknown')
  })

  it('rejects values that are not shaped like an IP', () => {
    expect(clientIpFromHeaders(h({ 'x-forwarded-for': '*' }))).toBe('unknown')
    expect(clientIpFromHeaders(h({ 'x-forwarded-for': '../events%2F' }))).toBe('unknown')
    expect(clientIpFromHeaders(h({ 'x-forwarded-for': 'a'.repeat(46) }))).toBe('unknown')
  })
})

describe('checkRateLimit', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('allows requests up to the limit, then blocks', () => {
    const key = 'user-a'
    const opts = { limit: 3, windowMs: 1000 }

    expect(checkRateLimit(key, opts).allowed).toBe(true)
    expect(checkRateLimit(key, opts).allowed).toBe(true)
    expect(checkRateLimit(key, opts).allowed).toBe(true)
    expect(checkRateLimit(key, opts).allowed).toBe(false)
  })

  it('resets the count once the window elapses', () => {
    const key = 'user-b'
    const opts = { limit: 1, windowMs: 1000 }

    expect(checkRateLimit(key, opts).allowed).toBe(true)
    expect(checkRateLimit(key, opts).allowed).toBe(false)

    vi.advanceTimersByTime(1000)

    expect(checkRateLimit(key, opts).allowed).toBe(true)
  })

  it('tracks separate keys independently', () => {
    const opts = { limit: 1, windowMs: 1000 }

    expect(checkRateLimit('key-1', opts).allowed).toBe(true)
    expect(checkRateLimit('key-2', opts).allowed).toBe(true)
    expect(checkRateLimit('key-1', opts).allowed).toBe(false)
  })
})

describe('checkRateLimitAsync (Redis-unavailable fallback)', () => {
  // Without Upstash env vars, redis is null, so this must fall back to the
  // in-memory limiter and still enforce the limit per instance.
  it('falls back to in-memory limiting and enforces the limit', async () => {
    const key = 'async-fallback-key'
    const opts = { limit: 2, windowMs: 60_000 }

    expect((await checkRateLimitAsync(key, opts)).allowed).toBe(true)
    expect((await checkRateLimitAsync(key, opts)).allowed).toBe(true)
    expect((await checkRateLimitAsync(key, opts)).allowed).toBe(false)
  })
})
