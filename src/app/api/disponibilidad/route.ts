import { NextResponse } from 'next/server'
import { obtenerDisponibilidadRango, getConfigCompleta } from '@/lib/reservas-server'
import { getHoyArgentina, getFinMesesSiguientesArgentina } from '@/lib/utils'
import { extractClientIp } from '@/lib/auth-admin'
import { checkRateLimit } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'

const MAX_DIAS_RANGO = 120

export async function GET(request: Request) {
    try {
        const ip = extractClientIp(request)
        if (!(await checkRateLimit('disponibilidad-get', ip, 60, 60_000))) {
            return NextResponse.json(
                { error: 'Demasiadas consultas. Por favor aguardá unos segundos.' },
                { status: 429 }
            )
        }

        const { searchParams } = new URL(request.url)
        const cfg = await getConfigCompleta()
        const desde = searchParams.get('desde') || getHoyArgentina()
        const hasta =
            searchParams.get('hasta') ||
            getFinMesesSiguientesArgentina(cfg.meses_visibles_cliente)

        if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}-\d{2}$/.test(hasta)) {
            return NextResponse.json({ error: 'Rango de fechas inválido' }, { status: 400 })
        }

        const t1 = new Date(`${desde}T00:00:00Z`).getTime()
        const t2 = new Date(`${hasta}T00:00:00Z`).getTime()
        const diffDias = Math.round((t2 - t1) / 86_400_000)

        if (!Number.isFinite(diffDias) || diffDias < 0 || diffDias > MAX_DIAS_RANGO) {
            return NextResponse.json(
                { error: `El rango máximo permitido es de ${MAX_DIAS_RANGO} días.` },
                { status: 400 }
            )
        }

        const result = await obtenerDisponibilidadRango(desde, hasta)
        return NextResponse.json(result, {
            headers: {
                'Cache-Control': 'no-store, max-age=0'
            }
        })
    } catch {
        return NextResponse.json({ error: 'No se pudo obtener la disponibilidad' }, { status: 500 })
    }
}
