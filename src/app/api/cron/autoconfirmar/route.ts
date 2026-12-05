import { NextResponse } from 'next/server'
import {
    getConfigCompleta,
    autoConfirmarPendientesVencidos
} from '@/lib/reservas-server'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
    const cronSecret = (process.env.CRON_SECRET || '').trim()
    const authHeader = request.headers.get('authorization') || ''

    if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
        return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    try {
        const cfg = await getConfigCompleta()
        const confirmados = await autoConfirmarPendientesVencidos(
            cfg.minutos_autoconfirmacion,
            true
        )
        return NextResponse.json({ ok: true, confirmados })
    } catch (err) {
        console.error('[Cron] Error en autoconfirmar:', err)
        return NextResponse.json({ error: 'Error ejecutando cron' }, { status: 500 })
    }
}
