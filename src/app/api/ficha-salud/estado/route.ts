import { NextResponse } from 'next/server'
import { extractClientIp } from '@/lib/auth-admin'
import { resolverClaveCliente } from '@/lib/ficha-salud'
import { checkMemoryRateLimit } from '@/lib/rate-limit'
import { buscarReservaPorCodigo, obtenerPlanillasSalud } from '@/lib/reservas-server'
import { normalizarCelular } from '@/lib/utils'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'

export async function GET(request: Request) {
    try {
        const ip = extractClientIp(request)
        if (!checkMemoryRateLimit('ficha-salud-estado', ip, 45, 60_000)) {
            return NextResponse.json(
                { error: 'Demasiadas consultas. Aguardá unos segundos.' },
                { status: 429 }
            )
        }

        const { searchParams } = new URL(request.url)
        const celularParam = (searchParams.get('celular') || '').trim()
        const nombreParam = (searchParams.get('nombre') || '').trim()
        const codigoParam = (searchParams.get('codigo') || '').trim()

        let celular = celularParam
        let nombre = nombreParam
        let turnoInfo: { codigo: string; fecha: string; horario: string; servicio: string } | null = null

        if (codigoParam) {
            const found = await buscarReservaPorCodigo(codigoParam)
            if (found) {
                const { reserva } = found
                celular = celular || reserva.celular || ''
                nombre = nombre || reserva.nombre || ''
                turnoInfo = {
                    codigo: codigoParam,
                    fecha: reserva.fecha,
                    horario: (reserva.horario || '').replace(/^~/, '').split('#')[0].substring(0, 5),
                    servicio: reserva.servicio
                }
            }
        }

        const norm = normalizarCelular(celular)
        if (!norm && !nombre) {
            return NextResponse.json({
                completada: false,
                turno: turnoInfo
            })
        }

        const planillas = await obtenerPlanillasSalud()
        const key = resolverClaveCliente(celular, nombre)
        const planilla = planillas[key] || (norm ? planillas[norm] : undefined)

        return NextResponse.json({
            completada: Boolean(planilla?.completada),
            completadaEn: planilla?.completadaEn || null,
            ultimaActualizacionEn: planilla?.ultimaActualizacionEn || null,
            turno: turnoInfo,
            ...(turnoInfo
                ? {
                      nombreSugerido: nombre || undefined,
                      celularSugerido: celular || undefined
                  }
                : {})
        })
    } catch (error) {
        console.error('Error en GET /api/ficha-salud/estado:', error)
        return NextResponse.json({ error: 'Error al consultar estado' }, { status: 500 })
    }
}
