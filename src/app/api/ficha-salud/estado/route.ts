import { NextResponse } from 'next/server'
import { extractClientIp } from '@/lib/auth-admin'
import { resolverClaveCliente } from '@/lib/ficha-salud'
import { checkRateLimit } from '@/lib/rate-limit'
import { buscarReservaPorCodigo, obtenerPlanillasSalud } from '@/lib/reservas-server'
import { normalizarCelular } from '@/lib/utils'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'

export async function GET(request: Request) {
    try {
        const ip = extractClientIp(request)
        if (!(await checkRateLimit('ficha-salud-estado', ip, 45, 60_000))) {
            return NextResponse.json(
                { error: 'Demasiadas consultas. Aguardá unos segundos.' },
                { status: 429 }
            )
        }

        const { searchParams } = new URL(request.url)
        const codigoParam = (searchParams.get('codigo') || '').trim()

        // Seguridad (OWASP ASVS 2.1): exigir un código de turno válido para consultar estado médico
        // y evitar enumeración de clientas/fichas probando números de teléfono públicos.
        if (!codigoParam) {
            return NextResponse.json({
                completada: false,
                turno: null
            })
        }

        const found = await buscarReservaPorCodigo(codigoParam)
        if (!found) {
            return NextResponse.json({
                completada: false,
                turno: null
            })
        }

        const { reserva } = found
        const celular = reserva.celular || ''
        const nombre = reserva.nombre || ''
        const turnoInfo = {
            codigo: codigoParam,
            fecha: reserva.fecha,
            horario: (reserva.horario || '').replace(/^~/, '').split('#')[0].substring(0, 5),
            servicio: reserva.servicio
        }

        const norm = normalizarCelular(celular)
        const planillas = await obtenerPlanillasSalud()
        const key = resolverClaveCliente(celular, nombre)
        const planilla = planillas[key] || (norm ? planillas[norm] : undefined)

        return NextResponse.json({
            completada: Boolean(planilla?.completada),
            completadaEn: planilla?.completadaEn || null,
            ultimaActualizacionEn: planilla?.ultimaActualizacionEn || null,
            turno: turnoInfo,
            nombreSugerido: nombre || undefined,
            celularSugerido: celular || undefined
        })
    } catch (error) {
        console.error('Error en GET /api/ficha-salud/estado:', error)
        return NextResponse.json({ error: 'Error al consultar estado' }, { status: 500 })
    }
}
