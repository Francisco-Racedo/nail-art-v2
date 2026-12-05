const rateLimitStores = new Map<string, Map<string, { count: number; resetAt: number }>>()
const MAX_KEYS_PER_NAMESPACE = 5_000

/**
 * Rate limiter en memoria endurecido (acotado contra OOM y fail-closed en producción).
 * Usado como fallback automático cuando no hay Upstash Redis configurado.
 */
export function checkMemoryRateLimit(
    namespace: string,
    ip: string,
    maxReqs: number,
    windowMs = 60_000
): boolean {
    if (
        process.env.NODE_ENV !== 'production' &&
        (ip === 'local' || ip === '127.0.0.1' || ip === '::1')
    ) {
        return true
    }

    const key = ip && ip.trim() ? ip.trim() : 'unknown-ip'

    let store = rateLimitStores.get(namespace)
    if (!store) {
        store = new Map()
        rateLimitStores.set(namespace, store)
    }

    const now = Date.now()

    // Acotar crecimiento de memoria purgando entradas expiradas
    if (store.size >= MAX_KEYS_PER_NAMESPACE) {
        for (const [k, v] of store.entries()) {
            if (now > v.resetAt) {
                store.delete(k)
            }
        }
        if (store.size >= MAX_KEYS_PER_NAMESPACE) {
            store.clear()
        }
    }

    const entry = store.get(key)
    if (!entry || now > entry.resetAt) {
        store.set(key, { count: 1, resetAt: now + windowMs })
        return true
    }

    if (entry.count >= maxReqs) {
        return false
    }

    entry.count += 1
    return true
}

/**
 * Rate limiter distribuido (Upstash Redis REST) con fallback automático a memoria acotada.
 * Activa persistencia global entre instancias Vercel Serverless automáticamente cuando
 * UPSTASH_REDIS_REST_URL y UPSTASH_REDIS_REST_TOKEN están configuradas.
 */
export async function checkRateLimit(
    namespace: string,
    identifier: string,
    maxReqs: number,
    windowMs = 60_000
): Promise<boolean> {
    if (
        process.env.NODE_ENV !== 'production' &&
        (identifier === 'local' || identifier === '127.0.0.1' || identifier === '::1')
    ) {
        return true
    }

    const upstashUrl = process.env.UPSTASH_REDIS_REST_URL?.trim()
    const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim()

    if (!upstashUrl || !upstashToken) {
        return checkMemoryRateLimit(namespace, identifier, maxReqs, windowMs)
    }

    const safeId = (identifier || 'unknown-ip').trim().slice(0, 128)
    const redisKey = `rl:${namespace}:${safeId}`
    const ttlSeconds = Math.max(1, Math.ceil(windowMs / 1000))

    try {
        // Pipeline atómico INCR + EXPIRE (NX) en Upstash REST API
        const res = await fetch(`${upstashUrl.replace(/\/$/, '')}/pipeline`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${upstashToken}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify([
                ['INCR', redisKey],
                ['EXPIRE', redisKey, String(ttlSeconds), 'NX']
            ]),
            cache: 'no-store'
        })

        if (!res.ok) {
            return checkMemoryRateLimit(namespace, identifier, maxReqs, windowMs)
        }

        const results = (await res.json()) as { result?: number }[]
        const count = Number(results?.[0]?.result ?? 0)
        return count <= maxReqs
    } catch {
        // Si Upstash falla transitoriamente, degradar al limiter local acotado
        return checkMemoryRateLimit(namespace, identifier, maxReqs, windowMs)
    }
}
