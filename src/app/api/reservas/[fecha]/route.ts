import { NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/service'
import { extractClientIp } from '@/lib/auth-admin'
import { checkRateLimit } from '@/lib/rate-limit'
import {
    getConfigCompleta,
    autoConfirmarPendientesVencidos,
    calcularDisponibilidadParaFecha
} from '@/lib/reservas-server'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'

export async function GET(
    request: Request,
    { params }: { params: Promise<{ fecha: string }> }
) {
    try {
        const ip = extractClientIp(request)
        if (!(await checkRateLimit('reservas-fecha-get', ip, 60, 60_000))) {
            return NextResponse.json(
                { error: 'Demasiadas consultas. Aguardá unos instantes.' },
                { status: 429 }
            )
        }

        const { fecha } = await params
        if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || '')) {
            return NextResponse.json({ error: 'Formato de fecha inválido' }, { status: 400 })
        }

        const cfg = await getConfigCompleta()
        await autoConfirmarPendientesVencidos(cfg.minutos_autoconfirmacion)

        const supabase = createServiceClient()
        const { data, error } = await supabase
            .from('reservas')
            .select('id, horario, estado, mp_preference_id')
            .eq('fecha', fecha)

        if (error) throw error

        const disp = calcularDisponibilidadParaFecha(fecha, cfg, data ?? [])
        return NextResponse.json({
            ocupados: disp.ocupados,
            cerrado: disp.cerrado,
            motivo: disp.motivo,
            horariosBase: disp.horariosBase,
            semaforo: disp.semaforo
        })
    } catch {
        return NextResponse.json({ error: 'Error al consultar disponibilidad' }, { status: 500 })
    }
}
