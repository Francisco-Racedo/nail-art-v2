import { NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/service'
import { extractClientIp } from '@/lib/auth-admin'
import { resolverClaveCliente } from '@/lib/ficha-salud'
import { obtenerPlanillasSalud } from '@/lib/reservas-server'
import { normalizarCelular, parseReservaMeta } from '@/lib/utils'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'

const rateLimitMap = new Map<string, { count: number; resetAt: number }>()

function checkRateLimit(ip: string, maxReqs = 45): boolean {
    const now = Date.now()
    const windowMs = 60 * 1000
    const entry = rateLimitMap.get(ip)
    if (!entry || now > entry.resetAt) {
        rateLimitMap.set(ip, { count: 1, resetAt: now + windowMs })
        return true
    }
    if (entry.count >= maxReqs) return false
    entry.count += 1
    return true
}

export async function GET(request: Request) {
    try {
        const ip = extractClientIp(request)
        if (!checkRateLimit(ip)) {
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

        if (codigoParam && /^[A-Za-z0-9]{2,28}$/.test(codigoParam)) {
            const supabase = createServiceClient()
            let reserva: any = null

            if (codigoParam.length >= 6) {
                const { data } = await supabase
                    .from('reservas')
                    .select('id, nombre, celular, fecha, horario, servicio, mp_preference_id')
                    .ilike('mp_preference_id', `%"codigo":"${codigoParam}"%`)
                    .order('id', { ascending: false })
                    .limit(1)
                    .maybeSingle()
                if (data) {
                    const meta = parseReservaMeta(data.mp_preference_id, data.id)
                    if (meta.codigo === codigoParam) reserva = data
                }
            } else if (/^T\d+$/.test(codigoParam)) {
                const legacyId = parseInt(codigoParam.slice(1), 10)
                if (!isNaN(legacyId) && legacyId > 0) {
                    const { data } = await supabase
                        .from('reservas')
                        .select('id, nombre, celular, fecha, horario, servicio, mp_preference_id')
                        .eq('id', legacyId)
                        .maybeSingle()
                    if (data && (!data.mp_preference_id || !data.mp_preference_id.includes('"codigo":'))) {
                        reserva = data
                    }
                }
            }

            if (reserva) {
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
