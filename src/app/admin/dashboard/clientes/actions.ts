'use server'

import { revalidatePath } from 'next/cache'
import { createServiceClient } from '@/lib/supabase/service'
import { requireAdminUser } from '@/lib/auth-admin'
import {
    obtenerFichasCRM,
    obtenerPlanillasSalud,
    guardarPlanillasSalud,
    guardarKvConfig,
    EtiquetaCliente
} from '@/lib/reservas-server'
import type { RespuestasPlanillaSalud } from '@/lib/ficha-salud'
import { notificarCambioServidor } from '@/lib/realtime-server'
import { normalizarCelular } from '@/lib/utils'

export async function guardarFichaClienteAction(input: {
    keyOriginal?: string
    nombre: string
    celular: string
    email?: string
    fecha_nacimiento?: string
    notas_tecnicas?: string
    etiqueta?: EtiquetaCliente | 'auto'
    reservaIds?: number[]
}) {
    const { authorized } = await requireAdminUser()
    if (!authorized) return { error: 'No autorizado' }

    const nombre = (input.nombre || '').trim()
    if (nombre.length < 2) {
        return { error: 'El nombre debe tener al menos 2 caracteres.' }
    }

    const celular = (input.celular || '').replace(/\D/g, '').trim()
    const email = (input.email || '').trim()
    const fechaNac = (input.fecha_nacimiento || '').trim()
    const notas = (input.notas_tecnicas || '').trim()
    const etiqueta = input.etiqueta || 'auto'

    const fichas = await obtenerFichasCRM()
    const celNorm = normalizarCelular(celular)
    const finalKey =
        input.keyOriginal ||
        (celNorm ? celNorm : `nombre:${nombre.toLowerCase()}`)

    const prev = fichas[finalKey]
    fichas[finalKey] = {
        ...(prev || {}),
        key: finalKey,
        nombre,
        celular,
        email: email || undefined,
        fecha_nacimiento: fechaNac || undefined,
        notas_tecnicas: notas || undefined,
        etiqueta,
        oculto: false
    }

    await guardarKvConfig([
        { clave: 'clientes_crm', valor: JSON.stringify(fichas) }
    ])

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

    notificarCambioServidor('all', { clienteKey: finalKey }).catch(() => {})
    revalidatePath('/admin/dashboard/clientes')
    revalidatePath('/admin/dashboard')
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

    const fichas = await obtenerFichasCRM()
    const prev = fichas[input.key]
    fichas[input.key] = {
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

    await guardarKvConfig([
        { clave: 'clientes_crm', valor: JSON.stringify(fichas) }
    ])

    notificarCambioServidor('all', { clienteKey: input.key }).catch(() => {})
    revalidatePath('/admin/dashboard/clientes')
    revalidatePath('/admin/dashboard')
    return { success: true }
}

export async function eliminarFichaClienteAction(input: {
    key: string
    reservaIds?: number[]
    borrarReservas?: boolean
}) {
    const { authorized } = await requireAdminUser()
    if (!authorized) return { error: 'No autorizado' }

    const fichas = await obtenerFichasCRM()

    if (input.borrarReservas) {
        if (Array.isArray(input.reservaIds) && input.reservaIds.length > 0) {
            const supabaseAdmin = createServiceClient()
            await supabaseAdmin
                .from('reservas')
                .delete()
                .in('id', input.reservaIds)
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

    const planillas = await obtenerPlanillasSalud()
    const planilla = planillas[key]
    if (!planilla) return { error: 'Ficha de salud no encontrada' }

    planillas[key] = {
        ...planilla,
        novedades: (planilla.novedades || []).map(n => ({ ...n, leidaPorAdmin: true }))
    }

    await guardarPlanillasSalud(planillas)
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

    const planillas = await obtenerPlanillasSalud()
    const ahoraIso = new Date().toISOString()
    const existente = planillas[input.key]

    planillas[input.key] = {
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
    }

    await guardarPlanillasSalud(planillas)
    await notificarCambioServidor()

    revalidatePath('/admin/dashboard/clientes')
    revalidatePath('/admin/dashboard')
    return { success: true }
}
