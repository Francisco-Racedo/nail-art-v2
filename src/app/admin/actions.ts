'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import {
    esUsuarioAdminAutorizado,
    requireAdminUser
} from '@/lib/auth-admin'
import { checkRateLimit } from '@/lib/rate-limit'
import {
    parseReservaMeta,
    serializeReservaMeta,
    esTurnoActivoEnGrilla,
    celularParaWhatsapp,
    generarCodigoPublico,
    getHorariosDelDia,
    ADICIONALES_CATALOGO,
    calcularDesgloseReserva
} from '@/lib/utils'
import {
    getConfigCompleta,
    guardarKvConfig,
    JornadaEspecial,
    obtenerPlanillasSalud,
    guardarPlanillaSaludAtomica,
    vincularReservaAGiftCard,
    sincronizarGiftCardPorEventoReserva
} from '@/lib/reservas-server'
import {
    PREGUNTAS_PLANILLA_SALUD,
    PlanillaSaludCliente,
    RespuestasPlanillaSalud,
    resolverClaveCliente
} from '@/lib/ficha-salud'
import { notificarCambioServidor } from '@/lib/realtime-server'

const FechaIsoSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida (YYYY-MM-DD)')
const HoraIsoSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Horario inválido (HH:MM)')

export async function login(formData: FormData) {
    const emailRaw = ((formData.get('email') as string) || '').trim().toLowerCase()
    const password = (formData.get('password') as string) || ''

    if (!emailRaw || !password) {
        return { error: 'Ingresá tu email y contraseña.' }
    }

    // Rate limiting distribuido (Upstash Redis / fallback acotado) por IP y por email
    const hdrs = await headers()
    const clientIp =
        hdrs.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() ||
        hdrs.get('x-real-ip')?.trim() ||
        hdrs.get('x-forwarded-for')?.split(',').pop()?.trim() ||
        (process.env.NODE_ENV === 'production' ? 'unknown-ip' : '127.0.0.1')

    const allowedIp = await checkRateLimit('admin-login-ip', clientIp, 15, 10 * 60_000)
    const allowedEmail = await checkRateLimit('admin-login-email', `${clientIp}:${emailRaw}`, 5, 5 * 60_000)
    if (!allowedIp || !allowedEmail) {
        return {
            error: 'Demasiados intentos de inicio de sesión. Por seguridad, aguardá unos minutos antes de reintentar.'
        }
    }

    const supabase = await createClient()

    const { data, error } = await supabase.auth.signInWithPassword({
        email: emailRaw,
        password
    })

    if (error || !data?.user) {
        return { error: 'Credenciales incorrectas. Verificá tu email y contraseña.' }
    }

    // Verificar estrictamente que la cuenta pertenezca a la Dueña o al Administrador de Soporte Técnico
    const { autorizado } = await esUsuarioAdminAutorizado(data.user)
    if (!autorizado) {
        await supabase.auth.signOut()
        return {
            error: 'Acceso denegado: Esta cuenta no figura en la lista de administradores autorizados del salón.'
        }
    }

    revalidatePath('/', 'layout')
    return { success: true }
}

export async function logout() {
    const supabase = await createClient()
    await supabase.auth.signOut()
    revalidatePath('/', 'layout')
    redirect('/admin/login')
}

export async function reprogramarTurno(
    turnoId: number,
    nuevaFecha: string,
    nuevaHora: string
) {
    try {
        const { authorized } = await requireAdminUser()
        if (!authorized) {
            return { error: 'No autorizado' }
        }

        const supabaseAdmin = createServiceClient()
        const fechaStrict = (nuevaFecha || '').substring(0, 10)
        const horaNorm = (nuevaHora || '').substring(0, 5)

        if (
            !z.number().int().positive().safeParse(turnoId).success ||
            !FechaIsoSchema.safeParse(fechaStrict).success ||
            !HoraIsoSchema.safeParse(horaNorm).success
        ) {
            return { error: 'Datos de reprogramación inválidos.' }
        }

        const { data: actual } = await supabaseAdmin
            .from('reservas')
            .select('id, fecha, horario, mp_preference_id')
            .eq('id', turnoId)
            .single()

        if (!actual) {
            return { error: 'Turno no encontrado' }
        }

        const meta = parseReservaMeta(actual.mp_preference_id, actual.id)

        const [{ data: reservasDia }, cfg] = await Promise.all([
            supabaseAdmin
                .from('reservas')
                .select('id, horario, estado, mp_preference_id')
                .eq('fecha', fechaStrict)
                .neq('id', turnoId),
            getConfigCompleta()
        ])

        const horariosDia = getHorariosDelDia(fechaStrict, cfg).horarios
        const ocupadosDia = new Set<string>()
        for (const r of reservasDia || []) {
            if (!esTurnoActivoEnGrilla(r)) continue
            const h = (r.horario || '').replace(/^~/, '').split('#')[0].substring(0, 5)
            if (h) ocupadosDia.add(h)
            const rMeta = parseReservaMeta(r.mp_preference_id, r.id)
            if (rMeta.ocupaBloqueSiguiente) {
                const idx = horariosDia.indexOf(h)
                if (idx >= 0 && idx + 1 < horariosDia.length) {
                    ocupadosDia.add(horariosDia[idx + 1])
                }
            }
        }

        if (ocupadosDia.has(horaNorm)) {
            return {
                error: 'Ese horario acaba de ser reservado por alguien más. Por favor elegí otro.'
            }
        }

        if (meta.ocupaBloqueSiguiente) {
            const idxTarget = horariosDia.indexOf(horaNorm)
            if (idxTarget < 0 || idxTarget + 1 >= horariosDia.length) {
                return {
                    error: 'No hay un bloque horario siguiente disponible para un servicio largo en ese horario.'
                }
            }
            const bloqueSig = horariosDia[idxTarget + 1]
            if (ocupadosDia.has(bloqueSig)) {
                return {
                    error: `El bloque siguiente (${bloqueSig} hs) ya está ocupado.`
                }
            }
        }

        const nowIso = new Date().toISOString()
        const nuevoMeta = {
            ...meta,
            subEstado: undefined,
            fechaOriginal: meta.fechaOriginal || actual.fecha,
            horarioOriginal: meta.horarioOriginal || (actual.horario || '').substring(0, 5),
            historial: [
                ...(meta.historial || []),
                {
                    fecha: nowIso,
                    accion: 'reprogramado_dueno',
                    actor: 'dueno' as const,
                    detalle: `Reprogramado de ${actual.fecha} ${(actual.horario || '').substring(0, 5)} a ${fechaStrict} ${horaNorm}`
                }
            ]
        }

        const { error } = await supabaseAdmin
            .from('reservas')
            .update({
                fecha: fechaStrict,
                horario: horaNorm,
                reprogramado: true,
                notificacion_enviada: false,
                mp_preference_id: serializeReservaMeta(nuevoMeta)
            })
            .eq('id', turnoId)

        if (error) {
            if (error.code === '23505') {
                return { error: 'Ese horario acaba de ser ocupado por otra reserva.' }
            }
            console.error('SUPABASE UPDATE ERROR:', error)
            return { error: 'No se pudo actualizar el turno en la base de datos.' }
        }

        await sincronizarGiftCardPorEventoReserva({
            reservaId: turnoId,
            giftCardId: meta.giftCardId,
            giftCardCodigo: meta.giftCardCodigo,
            evento: 'reprogramado',
            nuevaFecha: fechaStrict,
            nuevoHorario: horaNorm
        })

        await notificarCambioServidor('reservas')
        revalidatePath('/', 'layout')
        return { success: true, codigo: nuevoMeta.codigo }
    } catch (e: unknown) {
        console.error('Error en reprogramarTurno:', e)
        return { error: 'Fallo interno del servidor' }
    }
}

export interface AvisoReprogramacionCliente {
    id: number
    nombre: string
    celular: string
    wppPhone: string
    servicio: string
    fechaAnterior: string
    horarioAnterior: string
    nuevaFecha?: string
    nuevoHorario?: string
    codigo: string
}

export async function reprogramarMasivoImprevisto(input: {
    fecha: string
    desdeHora?: string
    motivo?: string
    modo: 'cliente_elige' | 'mover_dia'
    fechaDestino?: string
    bloquearDia?: boolean
}) {
    try {
        const { authorized } = await requireAdminUser()
        if (!authorized) return { error: 'No autorizado' }

        const supabaseAdmin = createServiceClient()
        const fechaOrigen = input.fecha.substring(0, 10)

        const { data: reservasDia, error } = await supabaseAdmin
            .from('reservas')
            .select('*')
            .eq('fecha', fechaOrigen)
            .order('horario', { ascending: true })

        if (error) return { error: 'Error al consultar turnos del día' }

        const afectados = (reservasDia || []).filter(r => {
            if (!esTurnoActivoEnGrilla(r)) return false
            if (input.desdeHora) {
                const hClean = (r.horario || '').replace(/^~/, '').split('#')[0].substring(0, 5)
                return hClean >= input.desdeHora.substring(0, 5)
            }
            return true
        })

        if (afectados.length === 0) {
            // Igual permitimos bloquear el día si lo pidió
            if (input.bloquearDia) {
                await guardarJornadaEspecialAction({
                    fecha: fechaOrigen,
                    tipo: 'cerrado',
                    motivo: input.motivo || 'Cerrado por imprevisto'
                })
            }
            return { success: true, avisos: [], mensaje: 'Día bloqueado (no había turnos activos).' }
        }

        const nowIso = new Date().toISOString()
        const avisos: AvisoReprogramacionCliente[] = []

        if (input.modo === 'mover_dia') {
            const destino = (input.fechaDestino || '').substring(0, 10)
            if (!destino || destino === fechaOrigen) {
                return { error: 'Debés elegir una fecha de destino distinta.' }
            }

            const [{ data: existentesDestino }, cfgDestino] = await Promise.all([
                supabaseAdmin
                    .from('reservas')
                    .select('id, horario, estado, mp_preference_id')
                    .eq('fecha', destino),
                getConfigCompleta()
            ])

            const infoDestino = getHorariosDelDia(destino, cfgDestino)
            if (infoDestino.cerrado || infoDestino.horarios.length === 0) {
                return {
                    error: `La fecha destino (${destino.split('-').reverse().join('/')}) está cerrada o sin atención. Elegí otro día hábil o usá el modo "El cliente elige desde su link".`
                }
            }
            const horariosDestino = infoDestino.horarios
            const horasOcupadasDestino = new Set<string>()
            for (const r of existentesDestino || []) {
                if (!esTurnoActivoEnGrilla(r)) continue
                const h = (r.horario || '').replace(/^~/, '').split('#')[0].substring(0, 5)
                if (h) horasOcupadasDestino.add(h)
                const rMeta = parseReservaMeta(r.mp_preference_id, r.id)
                if (rMeta.ocupaBloqueSiguiente) {
                    const idx = horariosDestino.indexOf(h)
                    if (idx >= 0 && idx + 1 < horariosDestino.length) {
                        horasOcupadasDestino.add(horariosDestino[idx + 1])
                    }
                }
            }

            const fueraDeHorario = afectados.filter(a => {
                const h = (a.horario || '').replace(/^~/, '').split('#')[0].substring(0, 5)
                return !horariosDestino.includes(h)
            })
            if (fueraDeHorario.length > 0) {
                return {
                    error: `La fecha destino (${destino.split('-').reverse().join('/')}) no tiene habilitados los horarios: ${fueraDeHorario.map(c => (c.horario || '').replace(/^~/, '').split('#')[0].substring(0, 5)).join(', ')}. Elegí otro día o usá "El cliente elige desde su link".`
                }
            }

            const conflictos = afectados.filter(a => {
                const h = (a.horario || '').replace(/^~/, '').split('#')[0].substring(0, 5)
                if (horasOcupadasDestino.has(h)) return true
                const aMeta = parseReservaMeta(a.mp_preference_id, a.id)
                if (aMeta.ocupaBloqueSiguiente) {
                    const idx = horariosDestino.indexOf(h)
                    if (idx < 0 || idx + 1 >= horariosDestino.length) return true
                    if (horasOcupadasDestino.has(horariosDestino[idx + 1])) return true
                }
                return false
            })
            if (conflictos.length > 0) {
                return {
                    error: `La fecha destino (${destino.split('-').reverse().join('/')}) ya tiene ocupados los horarios: ${conflictos.map(c => (c.horario || '').replace(/^~/, '').split('#')[0].substring(0, 5)).join(', ')}. Usá el modo "El cliente elige desde su link" o elegí otra fecha.`
                }
            }

            const batchUpdates: {
                id: number
                fecha: string
                horario: string
                mp_preference_id: string
            }[] = []

            for (const r of afectados) {
                const meta = parseReservaMeta(r.mp_preference_id, r.id)
                const hCorto = (r.horario || '').replace(/^~/, '').split('#')[0].substring(0, 5)
                const nuevoMeta = {
                    ...meta,
                    subEstado: undefined,
                    motivoReprogramacion: input.motivo || 'Reprogramación de jornada',
                    fechaOriginal: meta.fechaOriginal || r.fecha,
                    horarioOriginal: meta.horarioOriginal || hCorto,
                    historial: [
                        ...(meta.historial || []),
                        {
                            fecha: nowIso,
                            accion: 'reprogramado_masivo_dia',
                            actor: 'dueno' as const,
                            detalle: `Trasladado de ${r.fecha} a ${destino} (${hCorto})`
                        }
                    ]
                }

                batchUpdates.push({
                    id: r.id,
                    fecha: destino,
                    horario: hCorto,
                    mp_preference_id: serializeReservaMeta(nuevoMeta)
                })

                avisos.push({
                    id: r.id,
                    nombre: r.nombre,
                    celular: r.celular || '',
                    wppPhone: celularParaWhatsapp(r.celular),
                    servicio: r.servicio,
                    fechaAnterior: r.fecha,
                    horarioAnterior: hCorto,
                    nuevaFecha: destino,
                    nuevoHorario: hCorto,
                    codigo: nuevoMeta.codigo
                })
            }

            // Ejecutar actualización masiva dentro de una sola transacción SQL atómica (ML-4)
            const { error: txError } = await supabaseAdmin.rpc('reprogramar_masivo_tx', {
                p_updates: batchUpdates
            })
            if (txError) {
                console.error('Error en RPC reprogramar_masivo_tx:', txError)
                return { error: 'No se pudo completar el traslado masivo de turnos.' }
            }
        } else {
            // modo === 'cliente_elige': libera el horario y pasa cada turno a 'reprogramar'
            for (const r of afectados) {
                const meta = parseReservaMeta(r.mp_preference_id, r.id)
                const hCorto = (r.horario || '').replace(/^~/, '').split('#')[0].substring(0, 5)
                const nuevoMeta = {
                    ...meta,
                    subEstado: 'reprogramar' as const,
                    motivoReprogramacion:
                        input.motivo ||
                        'Surgió un imprevisto en el salón. Por favor elegí tu nuevo día y horario disponible.',
                    fechaOriginal: meta.fechaOriginal || r.fecha,
                    horarioOriginal: meta.horarioOriginal || hCorto,
                    historial: [
                        ...(meta.historial || []),
                        {
                            fecha: nowIso,
                            accion: 'imprevisto_cliente_elige',
                            actor: 'dueno' as const,
                            detalle: input.motivo || 'Solicitada reprogramación por imprevisto'
                        }
                    ]
                }

                const { error: updErr } = await supabaseAdmin
                    .from('reservas')
                    .update({
                        reprogramado: true,
                        notificacion_enviada: false,
                        mp_preference_id: serializeReservaMeta(nuevoMeta)
                    })
                    .eq('id', r.id)

                if (updErr) {
                    console.error('Error pasando turno a reprogramar:', r.id, updErr)
                    return { error: `No se pudo actualizar el turno de ${r.nombre}. Reintentá.` }
                }

                avisos.push({
                    id: r.id,
                    nombre: r.nombre,
                    celular: r.celular || '',
                    wppPhone: celularParaWhatsapp(r.celular),
                    servicio: r.servicio,
                    fechaAnterior: r.fecha,
                    horarioAnterior: hCorto,
                    codigo: nuevoMeta.codigo
                })
            }
        }

        if (input.bloquearDia) {
            await guardarJornadaEspecialAction({
                fecha: fechaOrigen,
                tipo: 'cerrado',
                motivo: input.motivo || 'Cerrado por imprevisto'
            })
        }

        await notificarCambioServidor('reservas')
        revalidatePath('/', 'layout')
        return { success: true, avisos }
    } catch (e: unknown) {
        console.error('Error en reprogramarMasivoImprevisto:', e)
        return { error: 'Error al aplicar la reprogramación masiva' }
    }
}

export async function guardarJornadaEspecialAction(jornada: JornadaEspecial) {
    const { authorized } = await requireAdminUser()
    if (!authorized) return { error: 'No autorizado' }

    if (!FechaIsoSchema.safeParse(jornada?.fecha).success) {
        return { error: 'Fecha de jornada especial inválida.' }
    }

    const cfg = await getConfigCompleta()
    const resto = cfg.jornadas_especiales.filter(j => j.fecha !== jornada.fecha)
    const nuevas = [...resto, jornada].sort((a, b) => a.fecha.localeCompare(b.fecha))

    await guardarKvConfig([{ clave: 'jornadas_especiales', valor: JSON.stringify(nuevas) }])
    await notificarCambioServidor('config')
    revalidatePath('/', 'layout')
    revalidatePath('/admin/dashboard')
    return { success: true, jornadas: nuevas }
}

export async function eliminarJornadaEspecialAction(fecha: string) {
    const { authorized } = await requireAdminUser()
    if (!authorized) return { error: 'No autorizado' }

    const cfg = await getConfigCompleta()
    const nuevas = cfg.jornadas_especiales.filter(j => j.fecha !== fecha)
    await guardarKvConfig([{ clave: 'jornadas_especiales', valor: JSON.stringify(nuevas) }])
    await notificarCambioServidor('config')
    revalidatePath('/', 'layout')
    revalidatePath('/admin/dashboard')
    return { success: true, jornadas: nuevas }
}

export async function toggleTurnoNocturnoAction(fecha: string, habilitar?: boolean) {
    const { authorized } = await requireAdminUser()
    if (!authorized) return { error: 'No autorizado' }

    const cfg = await getConfigCompleta()
    const current = new Set(cfg.fechas_nocturno_habilitado || [])
    const fNorm = (fecha || '').substring(0, 10)
    if (!FechaIsoSchema.safeParse(fNorm).success) {
        return { error: 'Fecha inválida.' }
    }

    const shouldEnable = habilitar !== undefined ? habilitar : !current.has(fNorm)
    if (shouldEnable) {
        current.add(fNorm)
    } else {
        current.delete(fNorm)
    }

    const nuevaLista = Array.from(current).sort()
    await guardarKvConfig([
        { clave: 'fechas_nocturno_habilitado', valor: JSON.stringify(nuevaLista) }
    ])

    await notificarCambioServidor('config')
    revalidatePath('/', 'layout')
    revalidatePath('/admin/dashboard')

    return { success: true, habilitado: shouldEnable, fechas: nuevaLista }
}

export async function actualizarMesesVisiblesAction(meses: number) {
    const { authorized } = await requireAdminUser()
    if (!authorized) return { error: 'No autorizado' }

    const valorLimpio = Math.max(1, Math.min(12, Number(meses) || 3))
    await guardarKvConfig([{ clave: 'meses_visibles_cliente', valor: String(valorLimpio) }])
    await notificarCambioServidor('config')
    revalidatePath('/', 'layout')
    revalidatePath('/admin/dashboard')
    revalidatePath('/admin/dashboard/ajustes')
    return { success: true, meses: valorLimpio }
}

export async function crearTurnoManualAdmin(input: {
    nombre: string
    celular?: string
    fecha_nacimiento?: string
    servicio: string
    adicionales?: string[]
    descuento_aplicado?: number
    descuento_motivo?: string
    estado_pago?: 'pendiente' | 'pagado_sena' | 'pagado_total'
    metodo_pago?: 'local' | 'transferencia' | 'voucher' | 'mp'
    ocupaBloqueSiguiente?: boolean
    notas_turno?: string
    politica_aceptada?: boolean
    fecha: string
    horario: string
    estado?: 'pendiente' | 'confirmado'
    respuestasSalud?: RespuestasPlanillaSalud
    gift_card_id?: string
    gift_card_codigo?: string
}) {
    try {
        const { authorized } = await requireAdminUser()
        if (!authorized) return { error: 'No autorizado' }

        const nombre = (input.nombre || '').trim()
        const celular = (input.celular || '').trim()
        const fechaNacimiento = (input.fecha_nacimiento || '').trim()
        const servicio = (input.servicio || '').trim()
        const fecha = (input.fecha || '').substring(0, 10)
        const horario = (input.horario || '').substring(0, 5)
        const estado = input.estado || 'confirmado'
        const adicionalesValidos = Array.isArray(input.adicionales)
            ? input.adicionales.filter(id => ADICIONALES_CATALOGO.some(a => a.id === id))
            : []
        const descuento = Math.max(0, Math.min(100, Number(input.descuento_aplicado) || 0))
        const descuentoMotivo = (input.descuento_motivo || '').trim()
        const estadoPago =
            descuento === 100
                ? 'pagado_total'
                : input.estado_pago || 'pendiente'
        const metodoPago = input.metodo_pago || 'local'
        const ocupaBloqueSiguiente = Boolean(input.ocupaBloqueSiguiente)
        const notasTurno = (input.notas_turno || '').trim()

        if (
            nombre.length < 2 ||
            !servicio ||
            !FechaIsoSchema.safeParse(fecha).success ||
            !HoraIsoSchema.safeParse(horario).success
        ) {
            return { error: 'Completá nombre, servicio, fecha (YYYY-MM-DD) y horario (HH:MM) válidos.' }
        }

        // Si se envió Planilla Pre-Turno, validar las 13 respuestas antes de insertar
        if (input.respuestasSalud) {
            for (const def of PREGUNTAS_PLANILLA_SALUD) {
                const item = input.respuestasSalud[def.id]
                if (!item || (item.valor !== 'si' && item.valor !== 'no')) {
                    return {
                        error: `Completá la pregunta ${def.numero} de la Planilla Pre-Turno (${def.etiquetaCorta}).`
                    }
                }
                const det = (item.detalle || '').trim()
                if (def.requiereDetalleSiSi && item.valor === 'si' && det.length < 2) {
                    return {
                        error: `Especificá el detalle en la pregunta ${def.numero} de la Planilla Pre-Turno.`
                    }
                }
            }
        }

        const supabaseAdmin = createServiceClient()
        const { data: reservasDia } = await supabaseAdmin
            .from('reservas')
            .select('id, horario, estado, mp_preference_id')
            .eq('fecha', fecha)

        const ocupadosDia = new Set<string>()
        const cfg = await getConfigCompleta()
        const horariosDia = getHorariosDelDia(fecha, cfg).horarios

        for (const r of reservasDia || []) {
            if (!esTurnoActivoEnGrilla(r)) continue
            const h = (r.horario || '').replace(/^~/, '').split('#')[0].substring(0, 5)
            ocupadosDia.add(h)
            const rMeta = parseReservaMeta(r.mp_preference_id, r.id)
            if (rMeta.ocupaBloqueSiguiente) {
                const idx = horariosDia.indexOf(h)
                if (idx >= 0 && idx + 1 < horariosDia.length) {
                    ocupadosDia.add(horariosDia[idx + 1])
                }
            }
        }

        if (ocupadosDia.has(horario)) {
            return { error: 'Ese horario ya está ocupado en esta fecha.' }
        }

        if (ocupaBloqueSiguiente) {
            const idx = horariosDia.indexOf(horario)
            if (idx < 0 || idx + 1 >= horariosDia.length) {
                return { error: 'No hay un bloque horario siguiente disponible para un servicio largo.' }
            }
            const bloqueSig = horariosDia[idx + 1]
            if (ocupadosDia.has(bloqueSig)) {
                return { error: `El bloque siguiente (${bloqueSig} hs) ya está ocupado.` }
            }
        }

        const nowIso = new Date().toISOString()
        const codigo = generarCodigoPublico()
        const politicaAceptada = Boolean(input.politica_aceptada)
        const meta = serializeReservaMeta({
            v: 1,
            codigo,
            createdAt: nowIso,
            ...(adicionalesValidos.length > 0
                ? { adicionalesSeleccionados: adicionalesValidos }
                : {}),
            ...(descuentoMotivo ? { descuentoMotivo } : {}),
            ...(ocupaBloqueSiguiente ? { ocupaBloqueSiguiente: true } : {}),
            ...(notasTurno ? { notasTurno } : {}),
            ...(input.gift_card_id ? { giftCardId: input.gift_card_id } : {}),
            ...(input.gift_card_codigo
                ? { giftCardCodigo: input.gift_card_codigo.trim().toUpperCase() }
                : {}),
            ...(politicaAceptada
                ? { politicaAceptada: true, politicaAceptadaEn: nowIso }
                : {}),
            ...(estado === 'confirmado'
                ? { confirmadoEn: nowIso, confirmadoPor: 'dueno' as const }
                : {}),
            historial: [
                {
                    fecha: nowIso,
                    accion: 'creado_admin',
                    actor: 'dueno',
                    detalle: politicaAceptada
                        ? 'Turno asignado manualmente (Política y Seña informada/aceptada)'
                        : 'Turno asignado manualmente desde el panel administrativo'
                }
            ]
        })

        const desglose = calcularDesgloseReserva({
            servicio,
            descuento_aplicado: descuento,
            mp_preference_id: meta,
            estado_pago: estadoPago
        })
        const montoSena = estadoPago === 'pagado_sena' ? desglose.sena50 : 0

        const { data: insertada, error } = await supabaseAdmin
            .from('reservas')
            .insert([
                {
                    nombre,
                    celular: celular || null,
                    fecha_nacimiento: fechaNacimiento || null,
                    servicio,
                    fecha,
                    horario,
                    estado,
                    descuento_aplicado: descuento,
                    mp_preference_id: meta,
                    codigo_seguimiento: codigo,
                    estado_pago: estadoPago,
                    metodo_pago: metodoPago,
                    monto_sena: montoSena
                }
            ])
            .select('*')
            .single()

        if (error) {
            if (error.code === '23505') {
                return { error: 'Ese horario acaba de ser reservado por otra operación concurrente.' }
            }
            console.error('Error crearTurnoManualAdmin:', error)
            return { error: 'No se pudo guardar el turno.' }
        }

        if (input.gift_card_id || input.gift_card_codigo) {
            await vincularReservaAGiftCard({
                giftCardId: input.gift_card_id,
                giftCardCodigo: input.gift_card_codigo,
                reservaId: insertada.id,
                reservaCodigo: codigo,
                fecha,
                horario,
                servicioElegido: servicio.split('(')[0].trim(),
                precioServicio: desglose.precioBaseServicio,
                celularDestino: celular || undefined
            })
            await notificarCambioServidor('gift_card_actualizada')
        }

        let planillaGuardada: PlanillaSaludCliente | undefined
        if (input.respuestasSalud) {
            const planillas = await obtenerPlanillasSalud()
            const key = resolverClaveCliente(celular, nombre)
            const existente = planillas[key]
            planillaGuardada = {
                key,
                nombre: nombre || existente?.nombre,
                celular: celular || existente?.celular,
                completada: true,
                completadaEn: existente?.completadaEn || nowIso,
                ultimaActualizacionEn: nowIso,
                origen: 'admin',
                declaracionVeracidad: true,
                respuestas: input.respuestasSalud,
                novedades: existente?.novedades || []
            }
            await guardarPlanillaSaludAtomica(key, planillaGuardada)
        }

        await notificarCambioServidor('reservas', { id: insertada?.id, fecha })
        revalidatePath('/', 'layout')
        revalidatePath('/admin/dashboard')
        revalidatePath('/admin/dashboard/clientes')
        revalidatePath('/admin/dashboard/rendimiento')
        return {
            success: true,
            codigo,
            reserva: insertada,
            planillaSalud: planillaGuardada
        }
    } catch {
        return { error: 'Error al crear el turno.' }
    }
}

