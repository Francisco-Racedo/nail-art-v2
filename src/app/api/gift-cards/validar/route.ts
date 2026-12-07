import { NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/service'
import { extractClientIp } from '@/lib/auth-admin'
import { checkRateLimit } from '@/lib/rate-limit'
import { obtenerGiftCardsEmitidas } from '@/lib/reservas-server'
import { esTurnoActivoEnGrilla, getHoyArgentina } from '@/lib/utils'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
    try {
        const ip = extractClientIp(request)
        if (!(await checkRateLimit('gift-card-validar', ip, 30, 60_000))) {
            return NextResponse.json(
                { error: 'Demasiadas consultas. Por favor aguardá unos segundos.' },
                { status: 429 }
            )
        }

        const { searchParams } = new URL(request.url)
        const codigo = (searchParams.get('codigo') || '').trim().toUpperCase()

        if (!/^GC-[A-Z0-9]{4,12}$/.test(codigo)) {
            return NextResponse.json(
                {
                    valida: false,
                    motivo: 'El formato del código debe ser similar a GC-XXXXXX.'
                },
                { status: 400 }
            )
        }

        const cards = await obtenerGiftCardsEmitidas()
        const gc = cards.find(c => (c.codigo || '').toUpperCase() === codigo)

        if (!gc) {
            return NextResponse.json({
                valida: false,
                motivo: 'No encontramos una Gift Card con ese código. Verificá que esté bien escrito.'
            })
        }

        const hoyArg = getHoyArgentina()
        const esAEleccion = (gc.servicio || '').toLowerCase().includes('elecci')

        const baseInfo = {
            id: gc.id,
            codigo: gc.codigo,
            para_nombre: gc.para_nombre,
            de_parte_de: gc.de_parte_de || undefined,
            servicio: gc.servicio,
            es_a_eleccion: esAEleccion,
            adicionales: gc.adicionales || [],
            adicionales_labels: gc.adicionales_labels || [],
            valido_hasta: gc.valido_hasta,
            pagado: Boolean(gc.pagado && !gc.cobro_pendiente_eleccion),
            cobro_pendiente_eleccion: Boolean(gc.cobro_pendiente_eleccion)
        }

        if (gc.estado === 'pendiente_pago') {
            return NextResponse.json({
                valida: false,
                motivo: 'Esta Gift Card todavía está pendiente de activación por el salón. Consultá por WhatsApp.',
                giftCard: baseInfo
            })
        }

        if (gc.estado === 'canjeada') {
            return NextResponse.json({
                valida: false,
                motivo: 'Esta Gift Card ya fue canjeada y utilizada.',
                giftCard: baseInfo
            })
        }

        if (gc.valido_hasta && gc.valido_hasta < hoyArg) {
            return NextResponse.json({
                valida: false,
                motivo: `Esta Gift Card venció el ${gc.valido_hasta.split('-').reverse().join('/')}. Contactate por WhatsApp para consultar.`,
                giftCard: baseInfo
            })
        }

        // Verificar si ya tiene un turno activo vinculado
        if (gc.reserva_id) {
            const supabase = createServiceClient()
            const { data: resv } = await supabase
                .from('reservas')
                .select('id, fecha, horario, estado, mp_preference_id')
                .eq('id', gc.reserva_id)
                .maybeSingle()

            if (resv && esTurnoActivoEnGrilla(resv)) {
                return NextResponse.json({
                    valida: false,
                    ya_tiene_turno: true,
                    motivo: `Esta Gift Card ya tiene un turno agendado para el ${resv.fecha.split('-').reverse().join('/')} a las ${(resv.horario || '').substring(0, 5)} hs.`,
                    giftCard: {
                        ...baseInfo,
                        fecha_turno: resv.fecha,
                        horario_turno: (resv.horario || '').substring(0, 5),
                        reserva_codigo: gc.reserva_codigo
                    }
                })
            }
        }

        return NextResponse.json({
            valida: true,
            giftCard: baseInfo
        })
    } catch (e) {
        console.error('GET /api/gift-cards/validar error:', e)
        return NextResponse.json(
            { valida: false, motivo: 'No se pudo validar la Gift Card en este momento.' },
            { status: 500 }
        )
    }
}
