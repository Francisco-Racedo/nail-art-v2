'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createServiceClient } from '@/lib/supabase/service'
import { requireAdminUser } from '@/lib/auth-admin'
import {
    obtenerFichasCRM,
    obtenerPlanillasSalud,
    guardarPlanillasSalud,
    guardarPlanillaSaludAtomica,
    guardarFichaCRMAtomica,
    guardarKvConfig,
    EtiquetaCliente
} from '@/lib/reservas-server'
import { resolverClaveCliente, type RespuestasPlanillaSalud } from '@/lib/ficha-salud'
import { notificarCambioServidor } from '@/lib/realtime-server'
import { normalizarCelular } from '@/lib/utils'

const ClienteKeySchema = z.string().min(1, 'Clave de cliente inválida').max(120)
const EtiquetaSchema = z.enum(['vip', 'frecuente', 'nueva', 'atencion', 'auto'])

const GuardarFichaSchema = z.object({
    keyOriginal: z.string().max(120).optional(),
    nombre: z.string().trim().min(2, 'El nombre debe tener al menos 2 caracteres.').max(80),
    celular: z.string().max(40),
    email: z.string().max(120).optional(),
    fecha_nacimiento: z.string().max(20).optional(),
    notas_tecnicas: z.string().max(1000).optional(),
    etiqueta: EtiquetaSchema.optional(),
    dias_recordatorio_service: z.number().int().min(5).max(90).optional(),
    reservaIds: z.array(z.number().int().positive()).max(500).optional()
})

export async function guardarFichaClienteAction(input: {
    keyOriginal?: string
    nombre: string
    celular: string
    email?: string
    fecha_nacimiento?: string
    notas_tecnicas?: string
    etiqueta?: EtiquetaCliente | 'auto'
    dias_recordatorio_service?: number
    reservaIds?: number[]
}) {
    const { authorized } = await requireAdminUser()
    if (!authorized) return { error: 'No autorizado' }

    const parsed = GuardarFichaSchema.safeParse(input)
    if (!parsed.success) {
        return { error: parsed.error.issues[0]?.message || 'Datos de cliente inválidos.' }
    }

    const nombre = parsed.data.nombre
    const celular = (parsed.data.celular || '').replace(/\D/g, '').trim()
    const email = (parsed.data.email || '').trim()
    const fechaNac = (parsed.data.fecha_nacimiento || '').trim()
    const notas = (parsed.data.notas_tecnicas || '').trim()
    const etiqueta = parsed.data.etiqueta || 'auto'
    const diasService = parsed.data.dias_recordatorio_service

    const fichas = await obtenerFichasCRM()
    const nuevaKey = resolverClaveCliente(celular, nombre)
    const keyAnterior = input.keyOriginal?.trim() || ''
    const cambioClave = Boolean(keyAnterior && keyAnterior !== nuevaKey)
    const finalKey = nuevaKey

    const prev = fichas[finalKey] || (cambioClave ? fichas[keyAnterior] : undefined)
    const fichaNueva = {
        ...(prev || {}),
        key: finalKey,
        nombre,
        celular,
        email: email || undefined,
        fecha_nacimiento: fechaNac || undefined,
        notas_tecnicas: notas || undefined,
        etiqueta,
        ...(diasService !== undefined ? { dias_recordatorio_service: diasService } : {}),
        oculto: false
    }

    if (cambioClave) {
        // Migrar ficha CRM y planilla de salud a la nueva clave para evitar duplicados o huérfanos
        delete fichas[keyAnterior]
        fichas[finalKey] = fichaNueva
        await guardarKvConfig([{ clave: 'clientes_crm', valor: JSON.stringify(fichas) }])

        const planillas = await obtenerPlanillasSalud()
        if (planillas[keyAnterior] && !planillas[finalKey]) {
            planillas[finalKey] = {
                ...planillas[keyAnterior],
                key: finalKey,
                nombre,
                celular: celular || planillas[keyAnterior].celular
            }
            delete planillas[keyAnterior]
            await guardarPlanillasSalud(planillas)
        }
    } else {
        await guardarFichaCRMAtomica(finalKey, fichaNueva)
    }

    // Si la clienta ya tenía turnos en la tabla reservas, actualizamos también sus datos allí
    if (Array.isArray(input.reservaIds) && input.reservaIds.length > 0) {
        const supabaseAdmin = createServiceClient()
        await supabaseAdmin
            .from('reservas')
            .update({
                nombre,
                celular: celular || null,
                email: email || null,
                fecha_nacimiento: fechaNac || null
            })
            .in('id', input.reservaIds)
    }

    await notificarCambioServidor('all')
    revalidatePath('/admin/dashboard/clientes')
    revalidatePath('/admin/dashboard')
    revalidatePath('/admin/dashboard/rendimiento')
    return { success: true }
}

export async function cambiarEtiquetaClienteAction(input: {
    key: string
    nombre: string
    celular: string
    etiqueta: EtiquetaCliente | 'auto'
}) {
    const { authorized } = await requireAdminUser()
    if (!authorized) return { error: 'No autorizado' }

    if (!ClienteKeySchema.safeParse(input.key).success || !EtiquetaSchema.safeParse(input.etiqueta).success) {
        return { error: 'Datos de etiqueta inválidos.' }
    }

    const fichas = await obtenerFichasCRM()
    const prev = fichas[input.key]
    const fichaEtiqueta = {
        ...(prev || {
            key: input.key,
            nombre: input.nombre,
            celular: input.celular
        }),
        key: input.key,
        nombre: prev?.nombre || input.nombre,
        celular: prev?.celular ?? input.celular,
        etiqueta: input.etiqueta,
        oculto: false
    }

    await guardarFichaCRMAtomica(input.key, fichaEtiqueta)

    await notificarCambioServidor('all')
    revalidatePath('/admin/dashboard/clientes')
    revalidatePath('/admin/dashboard')
    revalidatePath('/admin/dashboard/rendimiento')
    return { success: true }
}

export async function eliminarFichaClienteAction(input: {
    key: string
    reservaIds?: number[]
    borrarReservas?: boolean
}) {
    const { authorized } = await requireAdminUser()
    if (!authorized) return { error: 'No autorizado' }

    if (!ClienteKeySchema.safeParse(input.key).success) {
        return { error: 'Clave de cliente inválida.' }
    }

    const fichas = await obtenerFichasCRM()

    if (input.borrarReservas) {
        const idsValidos = z.array(z.number().int().positive()).max(500).safeParse(input.reservaIds || [])
        if (idsValidos.success && idsValidos.data.length > 0) {
            const supabaseAdmin = createServiceClient()
            // Verificar pertenencia al cliente y proteger reservas con pagos registrados (AUD-14)
            const { data: rows } = await supabaseAdmin
                .from('reservas')
                .select('id, nombre, celular, estado_pago, monto_sena')
                .in('id', idsValidos.data)

            const filasCliente = (rows || []).filter(r => {
                const norm = normalizarCelular(r.celular)
                const rowKey = resolverClaveCliente(r.celular, r.nombre)
                return rowKey === input.key || (norm && norm !== '3813013850' && norm === input.key)
            })
            const protegidasPorPago = filasCliente.filter(
                r =>
                    r.estado_pago === 'pagado_sena' ||
                    r.estado_pago === 'pagado_total' ||
                    Number(r.monto_sena || 0) > 0
            )
            if (protegidasPorPago.length > 0) {
                return {
                    error: `Esta clienta tiene ${protegidasPorPago.length} turno(s) con pagos o señas registradas que no pueden eliminarse por protección contable. Usá "Ocultar del listado" para preservar la contabilidad.`
                }
            }
            const idsBorrables = filasCliente.map(r => r.id)

            if (idsBorrables.length > 0) {
                await supabaseAdmin
                    .from('reservas')
                    .delete()
                    .in('id', idsBorrables)
            }
        }
        delete fichas[input.key]

        const planillas = await obtenerPlanillasSalud()
        if (planillas[input.key]) {
            delete planillas[input.key]
            await guardarPlanillasSalud(planillas)
        }
    } else {
        fichas[input.key] = {
            ...(fichas[input.key] || {
                key: input.key,
                nombre: '',
                celular: ''
            }),
            oculto: true
        }
    }

    await guardarKvConfig([
        { clave: 'clientes_crm', valor: JSON.stringify(fichas) }
    ])
    await notificarCambioServidor()

    revalidatePath('/admin/dashboard/clientes')
    revalidatePath('/admin/dashboard')
    revalidatePath('/admin/dashboard/rendimiento')
    return { success: true }
}

export async function eliminarPlanillaSaludAdminAction(key: string) {
    const { authorized } = await requireAdminUser()
    if (!authorized) return { error: 'No autorizado' }
    if (!ClienteKeySchema.safeParse(key).success) return { error: 'Clave inválida' }

    const planillas = await obtenerPlanillasSalud()
    if (!planillas[key]) return { error: 'Planilla de salud no encontrada' }

    delete planillas[key]
    await guardarPlanillasSalud(planillas)
    await notificarCambioServidor()

    revalidatePath('/admin/dashboard/clientes')
    revalidatePath('/admin/dashboard')
    return { success: true }
}

export async function marcarNovedadesSaludLeidasAction(key: string) {
    const { authorized } = await requireAdminUser()
    if (!authorized) return { error: 'No autorizado' }
    if (!ClienteKeySchema.safeParse(key).success) return { error: 'Clave inválida' }

    const planillas = await obtenerPlanillasSalud()
    const planilla = planillas[key]
    if (!planilla) return { error: 'Ficha de salud no encontrada' }

    await guardarPlanillaSaludAtomica(key, {
        ...planilla,
        novedades: (planilla.novedades || []).map(n => ({ ...n, leidaPorAdmin: true }))
    })
    await notificarCambioServidor()

    revalidatePath('/admin/dashboard/clientes')
    revalidatePath('/admin/dashboard')
    return { success: true }
}

export async function guardarPlanillaSaludAdminAction(input: {
    key: string
    nombre?: string
    celular?: string
    respuestas: RespuestasPlanillaSalud
}) {
    const { authorized } = await requireAdminUser()
    if (!authorized) return { error: 'No autorizado' }
    if (!ClienteKeySchema.safeParse(input.key).success) return { error: 'Clave de cliente inválida.' }
    if (!input.respuestas || typeof input.respuestas !== 'object') {
        return { error: 'Respuestas de planilla inválidas.' }
    }

    const planillas = await obtenerPlanillasSalud()
    const ahoraIso = new Date().toISOString()
    const existente = planillas[input.key]

    await guardarPlanillaSaludAtomica(input.key, {
        key: input.key,
        nombre: input.nombre || existente?.nombre,
        celular: input.celular || existente?.celular,
        completada: true,
        completadaEn: existente?.completadaEn || ahoraIso,
        ultimaActualizacionEn: ahoraIso,
        origen: 'admin',
        declaracionVeracidad: true,
        respuestas: input.respuestas,
        novedades: existente?.novedades || []
    })
    await notificarCambioServidor()

    revalidatePath('/admin/dashboard/clientes')
    revalidatePath('/admin/dashboard')
    return { success: true }
}
