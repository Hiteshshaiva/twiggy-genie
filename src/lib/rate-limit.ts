/**
 * Fixed-window rate limiting, in process memory.
 *
 * This protects a single server instance. It is deliberately dependency-free so
 * it works on a laptop with no Redis; on multi-instance serverless hosting each
 * instance keeps its own counters, so a shared store (Upstash, Vercel KV) is
 * the production answer. Documented in ARCHITECTURE.md.
 */
type Bucket = { count: number; resetAt: number }
const buckets = new Map<string, Bucket>()
let lastSweep = Date.now()

export type RateLimitResult = { allowed: boolean; remaining: number; retryAfterSeconds: number }

/** Identify the caller without storing anything personal beyond the request hop. */
export function clientKey(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  return forwarded || request.headers.get('x-real-ip') || 'local'
}

export function rateLimit(key: string, limit: number, windowSeconds: number): RateLimitResult {
  const now = Date.now()
  if (now - lastSweep > 60_000) {
    for (const [name, bucket] of buckets) if (bucket.resetAt <= now) buckets.delete(name)
    lastSweep = now
  }
  const bucket = buckets.get(key)
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowSeconds * 1000 })
    return { allowed: true, remaining: limit - 1, retryAfterSeconds: 0 }
  }
  bucket.count += 1
  const retryAfterSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))
  return {
    allowed: bucket.count <= limit,
    remaining: Math.max(0, limit - bucket.count),
    retryAfterSeconds,
  }
}

/** 429 response with the standard headers, or null when the call may proceed. */
export function rateLimited(
  request: Request,
  scope: string,
  limit: number,
  windowSeconds: number,
): Response | null {
  if (process.env.RATE_LIMIT_DISABLED === 'true') return null
  const result = rateLimit(`${scope}:${clientKey(request)}`, limit, windowSeconds)
  if (result.allowed) return null
  return Response.json(
    { error: 'Too many requests. Please slow down.' },
    {
      status: 429,
      headers: {
        'Retry-After': String(result.retryAfterSeconds),
        'X-RateLimit-Limit': String(limit),
        'X-RateLimit-Remaining': '0',
      },
    },
  )
}

/** Test-only hook. */
export const resetRateLimits = () => buckets.clear()
