import { NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/service'
import { extractClientIp } from '@/lib/auth-admin'
import { checkRateLimit } from '@/lib/rate-limit'

export async function GET(request: Request) {
    const ip = extractClientIp(request)
    if (!(await checkRateLimit('reservas-pref-get', ip, 30, 60_000))) {
        return NextResponse.json(
            { error: 'Demasiadas consultas. Aguardá unos segundos.' },
            { status: 429 }
        )
    }

    const { searchParams } = new URL(request.url)
    const preference_id = (searchParams.get('preference_id') || '').trim()

    if (!preference_id) {
        return NextResponse.json({ error: 'preference_id es requerido' }, { status: 400 })
    }

    // Sanitización estricta contra inyección de operadores PostgREST en .or()
    if (!/^[A-Za-z0-9\-_]{6,90}$/.test(preference_id)) {
        return NextResponse.json({ error: 'Formato de preference_id inválido' }, { status: 400 })
    }

    try {
        const supabase = createServiceClient()

        // 1. Búsqueda indexada O(log n) en columna nativa mp_preference_id_raw
        const { data: fastData } = await supabase
            .from('reservas')
            .select('nombre, servicio, fecha, horario, monto_sena, metodo_pago, estado, estado_pago')
            .eq('mp_preference_id_raw', preference_id)
            .limit(1)
            .maybeSingle()

        if (fastData) {
            return NextResponse.json({ reserva: fastData })
        }

        // 2. Fallback para registros históricos sin backfill
        const { data: list, error } = await supabase
            .from('reservas')
            .select('nombre, servicio, fecha, horario, monto_sena, metodo_pago, estado, estado_pago')
            .or(
                `mp_preference_id.eq.${preference_id},mp_preference_id.ilike.%"mpPreferenceId":"${preference_id}"%`
            )
            .limit(1)

        const data = list?.[0]

        if (error || !data) {
            return NextResponse.json({ error: 'Reserva no encontrada' }, { status: 404 })
        }

        return NextResponse.json({ reserva: data })
    } catch (e: unknown) {
        console.error('GET /api/reservas/por-preferencia error:', e)
        return NextResponse.json({ error: 'Error al consultar la reserva' }, { status: 500 })
    }
}
