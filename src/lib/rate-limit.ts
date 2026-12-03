const rateLimitStores = new Map<string, Map<string, { count: number; resetAt: number }>>()

/**
 * Rate limiter en memoria agrupado por namespace e IP.
 * Mantiene una ventana deslizante fija de `windowMs` milisegundos.
 */
export function checkMemoryRateLimit(
    namespace: string,
    ip: string,
    maxReqs: number,
    windowMs = 60_000
): boolean {
    if (!ip || ip === 'local' || ip === '127.0.0.1') {
        return true
    }

    let store = rateLimitStores.get(namespace)
    if (!store) {
        store = new Map()
        rateLimitStores.set(namespace, store)
    }

    const now = Date.now()
    const entry = store.get(ip)
    if (!entry || now > entry.resetAt) {
        store.set(ip, { count: 1, resetAt: now + windowMs })
        return true
    }

    if (entry.count >= maxReqs) {
        return false
    }

    entry.count += 1
    return true
}
