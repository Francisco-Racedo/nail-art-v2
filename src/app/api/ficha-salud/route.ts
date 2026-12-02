import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createServiceClient } from '@/lib/supabase/service'
import { extractClientIp } from '@/lib/auth-admin'
import {
    PREGUNTAS_PLANILLA_SALUD,
    PlanillaSaludCliente,
    RespuestasPlanillaSalud,
    resolverClaveCliente
} from '@/lib/ficha-salud'
import { guardarPlanillasSalud, obtenerPlanillasSalud } from '@/lib/reservas-server'
import { normalizarCelular, parseReservaMeta } from '@/lib/utils'
import { notificarCambioServidor } from '@/lib/realtime-server'

export const dynamic = 'force-dynamic'

const RespuestaItemSchema = z.object({
    valor: z.enum(['si', 'no']),
    detalle: z.string().max(400).optional()
})

const PlanillaCompletaSchema = z.object({
    modo: z.literal('completa'),
    celular: z.string().min(8, 'Ingresá tu número de WhatsApp válido').max(40),
    nombre: z.string().min(2, 'Ingresá tu nombre').max(80).optional(),
    codigoTurno: z.string().max(28).optional(),
    origen: z.enum(['reserva', 'mi_turno', 'enlace_directo']).optional(),
    declaracionVeracidad: z.boolean().refine(v => v === true, {
        message: 'Debés confirmar que la información brindada es verídica.'
    }),
    respuestas: z.record(z.string(), RespuestaItemSchema)
})

const NovedadSaludSchema = z.object({
    modo: z.literal('novedad'),
    celular: z.string().max(40).optional(),
    nombre: z.string().max(80).optional(),
    codigoTurno: z.string().max(28).optional(),
    huboCambio: z.boolean(),
    descripcion: z.string().max(600).optional()
})

const PayloadSchema = z.discriminatedUnion('modo', [
    PlanillaCompletaSchema,
    NovedadSaludSchema
])

async function buscarDatosPorCodigo(codigo: string) {
    if (!/^[A-Za-z0-9]{2,28}$/.test(codigo)) return null
    const supabase = createServiceClient()
    if (codigo.length >= 6) {
        const { data } = await supabase
            .from('reservas')
            .select('id, nombre, celular, mp_preference_id')
            .ilike('mp_preference_id', `%"codigo":"${codigo}"%`)
            .order('id', { ascending: false })
            .limit(1)
            .maybeSingle()
        if (data) {
            const meta = parseReservaMeta(data.mp_preference_id, data.id)
            if (meta.codigo === codigo) return data
        }
    } else if (/^T\d+$/.test(codigo)) {
        const legacyId = parseInt(codigo.slice(1), 10)
        if (!isNaN(legacyId) && legacyId > 0) {
            const { data } = await supabase
                .from('reservas')
                .select('id, nombre, celular, mp_preference_id')
                .eq('id', legacyId)
                .maybeSingle()
            if (data && (!data.mp_preference_id || !data.mp_preference_id.includes('"codigo":'))) {
                return data
            }
        }
    }
    return null
}

export async function POST(request: Request) {
    try {
        const ip = extractClientIp(request)
        if (!ip) {
            return NextResponse.json({ error: 'Solicitud inválida' }, { status: 400 })
        }

        const body = await request.json()
        const parsed = PayloadSchema.safeParse(body)
        if (!parsed.success) {
            return NextResponse.json(
                { error: parsed.error.issues[0]?.message || 'Datos inválidos' },
                { status: 400 }
            )
        }

        const data = parsed.data
        const ahoraIso = new Date().toISOString()

        if (data.modo === 'completa') {
            let celular = data.celular.trim()
            let nombre = (data.nombre || '').trim()

            if (data.codigoTurno) {
                const resTurno = await buscarDatosPorCodigo(data.codigoTurno.trim())
                if (resTurno) {
                    celular = celular || resTurno.celular || ''
                    nombre = nombre || resTurno.nombre || ''
                }
            }

            const norm = normalizarCelular(celular)
            if (!norm || norm.length < 8) {
                return NextResponse.json(
                    { error: 'Ingresá un número de WhatsApp válido (mínimo 8 dígitos).' },
                    { status: 400 }
                )
            }

            // Validar las 13 preguntas obligatorias y el campo Especificar cuando corresponde
            const respuestasLimpias: Partial<RespuestasPlanillaSalud> = {}
            for (const def of PREGUNTAS_PLANILLA_SALUD) {
                const item = data.respuestas[def.id]
                if (!item || (item.valor !== 'si' && item.valor !== 'no')) {
                    return NextResponse.json(
                        { error: `Respondé la pregunta ${def.numero}: "${def.pregunta}"` },
                        { status: 400 }
                    )
                }
                const detalle = (item.detalle || '').trim()
                if (def.requiereDetalleSiSi && item.valor === 'si' && detalle.length < 2) {
                    return NextResponse.json(
                        {
                            error: `Por favor especificá el detalle en la pregunta ${def.numero} (${def.etiquetaCorta}).`
                        },
                        { status: 400 }
                    )
                }
                respuestasLimpias[def.id] = {
                    valor: item.valor,
                    ...(detalle ? { detalle } : {})
                }
            }

            const planillas = await obtenerPlanillasSalud()
            const key = resolverClaveCliente(celular, nombre)
            const existente = planillas[key] || planillas[norm]

            const nuevaPlanilla: PlanillaSaludCliente = {
                key,
                nombre: nombre || existente?.nombre || undefined,
                celular,
                completada: true,
                completadaEn: existente?.completadaEn || ahoraIso,
                ultimaActualizacionEn: ahoraIso,
                origen: data.origen || (data.codigoTurno ? 'mi_turno' : 'enlace_directo'),
                declaracionVeracidad: true,
                respuestas: respuestasLimpias as RespuestasPlanillaSalud,
                novedades: existente?.novedades || []
            }

            planillas[key] = nuevaPlanilla
            await guardarPlanillasSalud(planillas)
            await notificarCambioServidor()

            return NextResponse.json({
                ok: true,
                completada: true,
                completadaEn: nuevaPlanilla.completadaEn,
                ultimaActualizacionEn: nuevaPlanilla.ultimaActualizacionEn
            })
        }

        // Modo: novedad (clienta recurrente)
        if (!data.huboCambio) {
            return NextResponse.json({
                ok: true,
                sinCambios: true
            })
        }

        const descripcion = (data.descripcion || '').trim()
        if (descripcion.length < 3) {
            return NextResponse.json(
                { error: 'Por favor indicá cuál fue el cambio o problema que surgió.' },
                { status: 400 }
            )
        }

        let celular = (data.celular || '').trim()
        let nombre = (data.nombre || '').trim()
        if ((!celular || !nombre) && data.codigoTurno) {
            const resTurno = await buscarDatosPorCodigo(data.codigoTurno.trim())
            if (resTurno) {
                celular = celular || resTurno.celular || ''
                nombre = nombre || resTurno.nombre || ''
            }
        }

        const norm = normalizarCelular(celular)
        const planillas = await obtenerPlanillasSalud()
        const key = resolverClaveCliente(celular, nombre)
        const targetKey = planillas[key] ? key : norm && planillas[norm] ? norm : ''

        if (!targetKey || !planillas[targetKey]?.completada) {
            return NextResponse.json(
                {
                    error: 'No encontramos una Planilla Pre-Turno previa. Completá la planilla completa primero.'
                },
                { status: 404 }
            )
        }

        const actual = planillas[targetKey]
        const novedadesPrevias = Array.isArray(actual.novedades) ? actual.novedades : []
        const nuevaNovedad = {
            id: `nov_${Date.now()}`,
            fecha: ahoraIso,
            descripcion,
            codigoTurno: data.codigoTurno?.trim() || undefined,
            leidaPorAdmin: false
        }

        planillas[targetKey] = {
            ...actual,
            ultimaActualizacionEn: ahoraIso,
            novedades: [nuevaNovedad, ...novedadesPrevias].slice(0, 30)
        }

        await guardarPlanillasSalud(planillas)
        await notificarCambioServidor()

        return NextResponse.json({
            ok: true,
            novedadRegistrada: true,
            fecha: ahoraIso
        })
    } catch (error) {
        console.error('Error en POST /api/ficha-salud:', error)
        return NextResponse.json(
            { error: 'Error al guardar la Planilla Pre-Turno' },
            { status: 500 }
        )
    }
}
