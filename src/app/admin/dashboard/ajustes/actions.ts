'use server'

import { createServiceClient } from '@/lib/supabase/service'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import {
    guardarKvConfig,
    getConfigCompleta,
    obtenerFichasCRM,
    obtenerGiftCardsEmitidas,
    guardarGiftCardsEmitidas,
    obtenerPlanillasSalud,
    guardarPlanillasSalud
} from '@/lib/reservas-server'
import { mergeHorarioSemanal, getEstadoEfectivo, sanitizarUrlSegura } from '@/lib/utils'
import { notificarCambioServidor } from '@/lib/realtime-server'
import { CMSContenido, mergeCMSContenido } from '@/lib/cms-types'
import {
    PlantillasWhatsAppMap,
    mergePlantillasWhatsApp
} from '@/lib/whatsapp-templates'
import {
    requireAdminUser,
    obtenerAdminsAutorizados,
    guardarAdminsAutorizados,
    AdminAutorizado
} from '@/lib/auth-admin'

const ConfigSchema = z
    .object({
        intervalo_minutos: z.coerce
            .number()
            .int()
            .min(15, 'El intervalo debe ser de al menos 15 minutos')
            .max(240, 'Máximo 240 minutos'),
        hora_inicio: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Formato de hora inválido'),
        hora_fin: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Formato de hora inválido'),
        nombre_negocio: z.string().min(2, 'El nombre del negocio es requerido').max(80),
        whatsapp_numero: z
            .string()
            .regex(
                /^\d{10,15}$/,
                'El número debe tener entre 10 y 15 dígitos sin símbolos especiales (sin +) ni espacios'
            )
    })
    .refine(
        d => {
            const [hInicio, mInicio] = d.hora_inicio.split(':').map(Number)
            const [hFin, mFin] = d.hora_fin.split(':').map(Number)
            const minStart = hInicio * 60 + mInicio
            const minEnd = hFin * 60 + mFin
            return minStart < minEnd
        },
        {
            message: 'La hora de fin debe ser posterior a la de inicio',
            path: ['hora_fin']
        }
    )

const ServicioSchema = z.object({
    categoria: z.enum([
        'Servicios Base (Lisas)',
        'Con 2 Decos Simples',
        'Adicionales & Nail Art',
        'Manos',
        'Pies & Extras',
        'Promos'
    ]),
    nombre: z
        .string()
        .min(3, 'El nombre debe tener al menos 3 caracteres')
        .max(100)
        .regex(
            /^[a-zA-Z0-9áéíóúÁÉÍÓÚüÜñÑ\s\-\.\/\+(),$&%:'¡!¿?]+$/,
            'El nombre contiene caracteres inválidos'
        ),
    subtitulo: z.string().max(150).optional(),
    descripcion: z.string().max(500).optional(),
    precio: z.coerce
        .number()
        .positive('El precio debe ser un valor entero mayor a cero')
        .max(1_000_000),
    icono: z.string().max(10).optional(),
    destacado: z.number().int().min(0).max(1)
})

export async function updateConfig(formData: FormData) {
    const { authorized } = await requireAdminUser()
    if (!authorized) throw new Error('No autorizado')

    const parsed = ConfigSchema.safeParse({
        intervalo_minutos: formData.get('intervalo_minutos'),
        hora_inicio: formData.get('hora_inicio'),
        hora_fin: formData.get('hora_fin'),
        nombre_negocio: (formData.get('nombre_negocio') as string)?.trim(),
        whatsapp_numero: (formData.get('whatsapp_numero') as string)?.trim()
    })
    if (!parsed.success) throw new Error(parsed.error.issues[0].message)

    // Usamos createServiceClient() luego de validar la sesión admin para evitar que RLS ignore el UPDATE silenciosamente
    const supabaseAdmin = createServiceClient()
    const { error } = await supabaseAdmin
        .from('config')
        .update(parsed.data)
        .neq('id', 0)

    if (error) {
        console.error('Supabase Error Update Config:', error)
        throw new Error('Error guardando configuración en la base de datos')
    }

    const minutosAuto = Number(formData.get('minutos_autoconfirmacion') ?? 10)
    const mesesVisibles = Number(formData.get('meses_visibles_cliente') ?? 3)
    const pagosHabilitados = formData.get('pagos_habilitados') === 'on' ? 'true' : 'false'

    const rawHorarioSemanal = formData.get('horario_semanal')
    const kvEntries: { clave: string; valor: string }[] = [
        { clave: 'nombre_negocio', valor: parsed.data.nombre_negocio },
        { clave: 'whatsapp_numero', valor: parsed.data.whatsapp_numero },
        {
            clave: 'minutos_autoconfirmacion',
            valor: String(isNaN(minutosAuto) ? 10 : Math.max(0, Math.min(120, minutosAuto)))
        },
        {
            clave: 'meses_visibles_cliente',
            valor: String(isNaN(mesesVisibles) ? 3 : Math.max(1, Math.min(12, mesesVisibles)))
        },
        { clave: 'pagos_habilitados', valor: pagosHabilitados },
        { clave: 'intervalo_minutos', valor: String(parsed.data.intervalo_minutos) },
        { clave: 'hora_inicio', valor: parsed.data.hora_inicio },
        { clave: 'hora_fin', valor: parsed.data.hora_fin }
    ]

    if (typeof rawHorarioSemanal === 'string' && rawHorarioSemanal.trim()) {
        const horarioSemanalValidado = mergeHorarioSemanal(rawHorarioSemanal)
        const hayDiaAbierto = Object.values(horarioSemanalValidado).some(
            d => d?.abierto && Array.isArray(d?.horarios) && d.horarios.length > 0
        )
        if (!hayDiaAbierto) {
            throw new Error('Debe quedar al menos un día abierto con horarios habilitados.')
        }
        kvEntries.push({
            clave: 'horario_semanal',
            valor: JSON.stringify(horarioSemanalValidado)
        })
    }

    await guardarKvConfig(kvEntries)

    await notificarCambioServidor('config')

    revalidatePath('/', 'layout')
    revalidatePath('/admin/dashboard', 'layout')
    revalidatePath('/admin/dashboard/ajustes')

    const updated = await getConfigCompleta()
    return { success: true, config: updated }
}

export async function addServicio(formData: FormData) {
    const { authorized } = await requireAdminUser()
    if (!authorized) throw new Error('No autorizado')

    const parsed = ServicioSchema.safeParse({
        categoria: formData.get('categoria'),
        nombre: (formData.get('nombre') as string)?.trim(),
        subtitulo: (formData.get('subtitulo') as string)?.trim() || undefined,
        descripcion: (formData.get('descripcion') as string)?.trim() || undefined,
        precio: formData.get('precio'),
        icono: (formData.get('icono') as string)?.trim() || undefined,
        destacado: formData.get('destacado') === 'on' ? 1 : 0
    })
    if (!parsed.success) throw new Error(parsed.error.issues[0].message)

    const supabaseAdmin = createServiceClient()
    const { data, error } = await supabaseAdmin
        .from('servicios')
        .insert([parsed.data])
        .select('*')
        .single()

    if (error) throw new Error('Error añadiendo servicio')

    await notificarCambioServidor('servicios')
    revalidatePath('/', 'layout')
    revalidatePath('/admin/dashboard/ajustes')
    revalidatePath('/admin/dashboard')
    revalidatePath('/admin/dashboard/clientes')
    return { success: true, servicio: data }
}

export async function deleteServicio(id: number) {
    const { authorized } = await requireAdminUser()
    if (!authorized) throw new Error('No autorizado')

    const parsedId = z.number().int().positive().safeParse(id)
    if (!parsedId.success) throw new Error('ID de servicio inválido')

    const supabaseAdmin = createServiceClient()
    const { error } = await supabaseAdmin
        .from('servicios')
        .delete()
        .eq('id', parsedId.data)

    if (error) throw new Error('Error eliminando servicio')

    await notificarCambioServidor('servicios')
    revalidatePath('/', 'layout')
    revalidatePath('/admin/dashboard/ajustes')
    revalidatePath('/admin/dashboard')
    revalidatePath('/admin/dashboard/clientes')
    return { success: true, id: parsedId.data }
}

export async function editServicio(id: number, formData: FormData) {
    const { authorized } = await requireAdminUser()
    if (!authorized) throw new Error('No autorizado')

    const parsedId = z.number().int().positive().safeParse(id)
    if (!parsedId.success) throw new Error('ID de servicio inválido')

    const parsed = ServicioSchema.safeParse({
        categoria: formData.get('categoria'),
        nombre: (formData.get('nombre') as string)?.trim(),
        subtitulo: (formData.get('subtitulo') as string)?.trim() || undefined,
        descripcion: (formData.get('descripcion') as string)?.trim() || undefined,
        precio: formData.get('precio'),
        icono: (formData.get('icono') as string)?.trim() || undefined,
        destacado: formData.get('destacado') === 'on' ? 1 : 0
    })
    if (!parsed.success) throw new Error(parsed.error.issues[0].message)

    const supabaseAdmin = createServiceClient()
    const { data, error } = await supabaseAdmin
        .from('servicios')
        .update(parsed.data)
        .eq('id', parsedId.data)
        .select('*')
        .single()

    if (error) throw new Error('Error editando servicio')

    await notificarCambioServidor('servicios')
    revalidatePath('/', 'layout')
    revalidatePath('/admin/dashboard/ajustes')
    revalidatePath('/admin/dashboard')
    revalidatePath('/admin/dashboard/clientes')
    return { success: true, servicio: data }
}

export async function ajustarPreciosMasivoAction(input: {
    porcentaje: number
    categoria: string
    redondeo: number
}) {
    const { authorized } = await requireAdminUser()
    if (!authorized) return { error: 'No autorizado' }

    const parsed = z
        .object({
            porcentaje: z.number().min(-50).max(200),
            categoria: z.string().min(1).max(80),
            redondeo: z.union([z.literal(1), z.literal(100), z.literal(500), z.literal(1000)])
        })
        .safeParse(input)

    if (!parsed.success || parsed.data.porcentaje === 0) {
        return { error: 'Ingresá un porcentaje válido distinto de 0%.' }
    }

    const { porcentaje, categoria, redondeo } = parsed.data
    const supabaseAdmin = createServiceClient()

    let query = supabaseAdmin.from('servicios').select('*').order('id', { ascending: true })
    if (categoria !== 'Todas') {
        query = query.eq('categoria', categoria)
    }

    const { data: lista, error } = await query
    if (error || !lista || lista.length === 0) {
        return { error: 'No hay servicios en la categoría seleccionada para actualizar.' }
    }

    const factor = 1 + porcentaje / 100
    let actualizados = 0

    for (const s of lista) {
        const raw = Number(s.precio) * factor
        const redondeado = Math.max(
            100,
            Math.min(1_000_000, Math.round(raw / redondeo) * redondeo)
        )
        if (redondeado !== Number(s.precio)) {
            const { error: updErr } = await supabaseAdmin
                .from('servicios')
                .update({ precio: redondeado })
                .eq('id', s.id)
            if (!updErr) actualizados++
        }
    }

    const { data: todosActualizados } = await supabaseAdmin
        .from('servicios')
        .select('*')
        .order('id', { ascending: true })

    await notificarCambioServidor('servicios')
    revalidatePath('/', 'layout')
    revalidatePath('/admin/dashboard/ajustes')
    revalidatePath('/admin/dashboard')
    revalidatePath('/admin/dashboard/clientes')

    return {
        success: true,
        actualizados,
        servicios: todosActualizados || []
    }
}

export async function guardarCMSContenido(cmsData: CMSContenido) {
    const { authorized } = await requireAdminUser()
    if (!authorized) throw new Error('No autorizado')

    const merged = mergeCMSContenido(cmsData)
    // Sanitizar URLs de botones y media contra inyección javascript: / data:
    merged.secciones_personalizadas = (merged.secciones_personalizadas || []).map(sec => ({
        ...sec,
        boton_link: sanitizarUrlSegura(sec.boton_link, '#reserva'),
        media_url: sec.media_url ? sanitizarUrlSegura(sec.media_url, '') : ''
    }))
    await guardarKvConfig([{ clave: 'cms_contenido', valor: JSON.stringify(merged) }])

    await notificarCambioServidor('config')
    revalidatePath('/', 'layout')
    revalidatePath('/admin/dashboard/ajustes')
    revalidatePath('/admin/dashboard/carrusel')
    revalidatePath('/admin/dashboard')
    return { success: true, cms: merged }
}

export async function guardarPlantillasWhatsAppAction(plantillas: PlantillasWhatsAppMap) {
    const { authorized } = await requireAdminUser()
    if (!authorized) return { error: 'No autorizado' }

    const cleaned = mergePlantillasWhatsApp(plantillas)
    const nowIso = new Date().toISOString()

    // Validar longitud máxima por plantilla (2000 caracteres)
    for (const [k, val] of Object.entries(cleaned)) {
        if (!val) continue
        if (val.texto.length > 2000) {
            return { error: `La plantilla "${k}" supera el máximo de 2000 caracteres.` }
        }
        val.updatedAt = nowIso
    }

    await guardarKvConfig([{ clave: 'plantillas_whatsapp', valor: JSON.stringify(cleaned) }])
    await notificarCambioServidor('config')

    revalidatePath('/', 'layout')
    revalidatePath('/admin/dashboard', 'layout')
    revalidatePath('/admin/dashboard/ajustes')
    revalidatePath('/admin/dashboard/clientes')
    revalidatePath('/admin/dashboard/rendimiento')

    return { success: true, plantillas: cleaned }
}

export async function obtenerEstadoAdminsAction() {
    const { authorized, user, adminInfo } = await requireAdminUser()
    if (!authorized || !user) {
        return { error: 'No autorizado' }
    }

    const esSoporte = adminInfo?.rol === 'soporte'
    if (!esSoporte) {
        // Si ingresa la Dueña del salón, solo visualiza las opciones normales de Ajustes
        return {
            success: true,
            esSoporte: false,
            actualEmail: (user.email || '').toLowerCase(),
            actualRol: 'duena' as const,
            admins: []
        }
    }

    const lista = await obtenerAdminsAutorizados()
    return {
        success: true,
        esSoporte: true,
        actualEmail: (user.email || '').toLowerCase(),
        actualRol: 'soporte' as const,
        admins: lista
    }
}

export async function guardarAdminCuentaAction(input: {
    email: string
    password?: string
    rol: 'duena' | 'soporte'
    nombre?: string
}) {
    const { authorized, adminInfo } = await requireAdminUser()
    if (!authorized || adminInfo?.rol !== 'soporte') {
        return {
            error: 'Acción reservada exclusivamente para el Administrador de Soporte Técnico.'
        }
    }

    const emailClean = (input.email || '').trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailClean)) {
        return { error: 'Ingresá un correo electrónico válido.' }
    }

    const pwd = (input.password || '').trim()
    if (pwd && pwd.length < 12) {
        return { error: 'La contraseña de administrador debe tener al menos 12 caracteres.' }
    }

    try {
        const supabaseAdmin = createServiceClient()
        const { data: usersData, error: listError } =
            await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 })

        if (listError) {
            return { error: 'Error al consultar usuarios en Supabase Auth.' }
        }

        const existingUser = (usersData?.users || []).find(
            u => (u.email || '').toLowerCase() === emailClean
        )

        if (existingUser) {
            if (pwd) {
                const { error: updErr } =
                    await supabaseAdmin.auth.admin.updateUserById(existingUser.id, {
                        password: pwd,
                        email_confirm: true
                    })
                if (updErr) {
                    return {
                        error: `No se pudo actualizar la contraseña: ${updErr.message}`
                    }
                }
            }
        } else {
            if (!pwd) {
                return {
                    error: 'Para registrar un nuevo administrador debés asignarle una contraseña inicial (mín. 12 caracteres).'
                }
            }
            const { error: createErr } =
                await supabaseAdmin.auth.admin.createUser({
                    email: emailClean,
                    password: pwd,
                    email_confirm: true
                })
            if (createErr) {
                return {
                    error: `No se pudo crear la cuenta en Supabase: ${createErr.message}`
                }
            }
        }

        const listaActual = await obtenerAdminsAutorizados()
        const nuevoItem: AdminAutorizado = {
            email: emailClean,
            rol: input.rol === 'duena' ? 'duena' : 'soporte',
            nombre:
                (input.nombre || '').trim() ||
                (input.rol === 'duena'
                    ? 'Dueña del Salón'
                    : 'Administrador de Soporte Técnico'),
            updatedAt: new Date().toISOString()
        }

        const resto = listaActual.filter(a => a.email !== emailClean)
        const nuevaLista = [...resto, nuevoItem]
        if (!nuevaLista.some(a => a.rol === 'soporte')) {
            return {
                error: 'Debe permanecer al menos 1 cuenta con rol Soporte Técnico para administrar el sistema.'
            }
        }
        await guardarAdminsAutorizados(nuevaLista)

        revalidatePath('/admin/dashboard/ajustes')
        return {
            success: true,
            admins: nuevaLista,
            mensaje: existingUser
                ? `Cuenta de ${emailClean} actualizada en la lista de administradores autorizados.`
                : `Cuenta de ${emailClean} creada y habilitada para ingresar al panel.`
        }
    } catch (e: any) {
        return {
            error: e?.message || 'Error al gestionar la cuenta de administrador.'
        }
    }
}

export async function revocarAdminCuentaAction(emailTarget: string) {
    const { authorized, user, adminInfo } = await requireAdminUser()
    if (!authorized || !user || adminInfo?.rol !== 'soporte') {
        return {
            error: 'Acción reservada exclusivamente para el Administrador de Soporte Técnico.'
        }
    }

    const targetClean = (emailTarget || '').trim().toLowerCase()
    const currentClean = (user.email || '').trim().toLowerCase()

    if (targetClean === currentClean) {
        return {
            error: 'Por seguridad no podés revocar el acceso de la cuenta con la que tenés la sesión iniciada actualmente.'
        }
    }

    const listaActual = await obtenerAdminsAutorizados()
    const nuevaLista = listaActual.filter(a => a.email !== targetClean)

    if (nuevaLista.length === 0) {
        return { error: 'Debe quedar al menos 1 administrador autorizado en el sistema.' }
    }

    await guardarAdminsAutorizados(nuevaLista)
    revalidatePath('/admin/dashboard/ajustes')
    return {
        success: true,
        admins: nuevaLista
    }
}

export async function obtenerResumenMantenimientoAction() {
    const { authorized } = await requireAdminUser()
    if (!authorized) return { error: 'No autorizado' }

    const supabaseAdmin = createServiceClient()
    const [reservasRes, fichasCRM, planillasSalud, giftCards, configActual, mediaRes] =
        await Promise.all([
            supabaseAdmin
                .from('reservas')
                .select('id, estado, estado_pago, monto_sena, mp_preference_id'),
            obtenerFichasCRM(),
            obtenerPlanillasSalud(),
            obtenerGiftCardsEmitidas(),
            getConfigCompleta(),
            supabaseAdmin.storage.from('carousel').list('', { limit: 100 })
        ])

    const reservas = reservasRes.data || []
    // Contar únicamente cancelados/ausentes depurables (sin pagos registrados)
    const canceladosOAusentes = reservas.filter(r => {
        const ef = getEstadoEfectivo(r)
        const tienePago =
            r.estado_pago === 'pagado_sena' ||
            r.estado_pago === 'pagado_total' ||
            Number(r.monto_sena || 0) > 0
        return (ef === 'cancelado' || ef === 'ausente') && !tienePago
    }).length

    const fichasOcultas = Object.values(fichasCRM).filter(f => f?.oculto).length
    const giftCardsPendientes = giftCards.filter(g => g.estado === 'pendiente_pago').length
    const giftCardsDepurables = giftCardsPendientes
    const jornadasEspeciales = (configActual.jornadas_especiales || []).length
    const fechasNocturno = (configActual.fechas_nocturno_habilitado || []).length
    const archivosMedia = (mediaRes.data || []).filter(
        f => f.name !== '.emptyFolderPlaceholder' && !f.name.startsWith('cms-')
    ).length

    return {
        success: true,
        resumen: {
            totalReservas: reservas.length,
            canceladosOAusentes,
            fichasCRM: Object.keys(fichasCRM).length,
            fichasOcultas,
            planillasSalud: Object.keys(planillasSalud).length,
            giftCardsTotal: giftCards.length,
            giftCardsPendientes,
            giftCardsDepurables,
            jornadasEspeciales,
            fechasNocturno,
            archivosMedia
        }
    }
}

export async function limpiarTurnosPorCriterioAction(input: {
    modo: 'cancelados_ausentes' | 'anteriores_fecha'
    fechaCorte?: string
}) {
    const { authorized, adminInfo } = await requireAdminUser()
    if (!authorized) return { error: 'No autorizado' }

    if (input.modo === 'anteriores_fecha' && adminInfo?.rol !== 'soporte') {
        return {
            error: 'La eliminación masiva por fecha de corte está reservada al Administrador de Soporte Técnico.'
        }
    }

    const supabaseAdmin = createServiceClient()
    let eliminados = 0

    if (input.modo === 'cancelados_ausentes') {
        const { data: rows, error } = await supabaseAdmin
            .from('reservas')
            .select('id, estado, estado_pago, monto_sena, mp_preference_id')
        if (error) return { error: 'No se pudieron consultar los turnos.' }

        // Nunca eliminar físicamente turnos con pagos registrados
        const idsAEliminar = (rows || [])
            .filter(r => {
                const ef = getEstadoEfectivo(r)
                const tienePago =
                    r.estado_pago === 'pagado_sena' ||
                    r.estado_pago === 'pagado_total' ||
                    Number(r.monto_sena) > 0
                return (ef === 'cancelado' || ef === 'ausente') && !tienePago
            })
            .map(r => r.id)

        if (idsAEliminar.length > 0) {
            const { error: delErr } = await supabaseAdmin
                .from('reservas')
                .delete()
                .in('id', idsAEliminar)
            if (delErr) return { error: 'Error al eliminar turnos cancelados/ausentes.' }
            eliminados = idsAEliminar.length
        }
    } else if (input.modo === 'anteriores_fecha') {
        const fecha = (input.fechaCorte || '').trim()
        if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
            return { error: 'Seleccioná una fecha de corte válida.' }
        }

        const { data: rows, error } = await supabaseAdmin
            .from('reservas')
            .select('id, estado_pago, monto_sena')
            .lt('fecha', fecha)
        if (error) return { error: 'No se pudieron consultar los turnos anteriores.' }

        const ids = (rows || [])
            .filter(
                r =>
                    r.estado_pago !== 'pagado_sena' &&
                    r.estado_pago !== 'pagado_total' &&
                    Number(r.monto_sena || 0) <= 0
            )
            .map(r => r.id)
        if (ids.length > 0) {
            const { error: delErr } = await supabaseAdmin
                .from('reservas')
                .delete()
                .in('id', ids)
            if (delErr) return { error: 'Error al eliminar turnos anteriores a la fecha.' }
            eliminados = ids.length
        }
    }

    await notificarCambioServidor()
    revalidatePath('/admin/dashboard')
    revalidatePath('/admin/dashboard/clientes')
    revalidatePath('/admin/dashboard/rendimiento')
    revalidatePath('/admin/dashboard/ajustes')
    return { success: true, eliminados }
}

export async function limpiarFichasOcultasAction() {
    const { authorized } = await requireAdminUser()
    if (!authorized) return { error: 'No autorizado' }

    const fichas = await obtenerFichasCRM()
    let eliminadas = 0
    for (const [k, v] of Object.entries(fichas)) {
        if (v?.oculto) {
            delete fichas[k]
            eliminadas += 1
        }
    }

    if (eliminadas > 0) {
        await guardarKvConfig([{ clave: 'clientes_crm', valor: JSON.stringify(fichas) }])
        await notificarCambioServidor()
    }

    revalidatePath('/admin/dashboard/clientes')
    revalidatePath('/admin/dashboard/ajustes')
    return { success: true, eliminadas }
}

export async function limpiarGiftCardsPruebaAction() {
    const { authorized } = await requireAdminUser()
    if (!authorized) return { error: 'No autorizado' }

    const actuales = await obtenerGiftCardsEmitidas()
    const restantes = actuales.filter(g => g.estado !== 'pendiente_pago')
    const eliminadas = actuales.length - restantes.length

    if (eliminadas > 0) {
        await guardarGiftCardsEmitidas(restantes)
        await notificarCambioServidor('gift_card_actualizada')
    }

    revalidatePath('/admin/dashboard')
    revalidatePath('/admin/dashboard/clientes')
    revalidatePath('/admin/dashboard/rendimiento')
    revalidatePath('/admin/dashboard/ajustes')
    return { success: true, eliminadas }
}

export async function reiniciarDatosPruebaAction(
    confirmacionTexto: string,
    opciones?: { incluirJornadasEspeciales?: boolean }
) {
    const { authorized, user, adminInfo } = await requireAdminUser()
    if (!authorized || adminInfo?.rol !== 'soporte') {
        return {
            error: 'Acción reservada exclusivamente al Administrador de Soporte Técnico.'
        }
    }

    if ((confirmacionTexto || '').trim().toUpperCase() !== 'ELIMINAR') {
        return { error: 'Escribí la palabra ELIMINAR para confirmar el reinicio.' }
    }

    const incluirJornadas = opciones?.incluirJornadasEspeciales !== false
    const supabaseAdmin = createServiceClient()

    // Capturar conteos previos para devolver un reporte exacto
    const [reservasPrev, fichasCRMPrev, planillasPrev, giftCardsPrev, configPrev] =
        await Promise.all([
            supabaseAdmin.from('reservas').select('id', { count: 'exact', head: true }),
            obtenerFichasCRM(),
            obtenerPlanillasSalud(),
            obtenerGiftCardsEmitidas(),
            getConfigCompleta()
        ])

    const eliminados = {
        reservas: reservasPrev.count || 0,
        fichasCRM: Object.keys(fichasCRMPrev).length,
        planillasSalud: Object.keys(planillasPrev).length,
        giftCards: giftCardsPrev.length,
        jornadasEspeciales: incluirJornadas ? (configPrev.jornadas_especiales || []).length : 0,
        fechasNocturno: incluirJornadas
            ? (configPrev.fechas_nocturno_habilitado || []).length
            : 0
    }

    // 1. Vaciar tabla reservas completa
    const { error: delReservasErr } = await supabaseAdmin
        .from('reservas')
        .delete()
        .gte('id', 0)

    if (delReservasErr) {
        return { error: `No se pudieron limpiar los turnos: ${delReservasErr.message}` }
    }

    // 2. Vaciar Fichas CRM, Planillas de Salud, Gift Cards y (si corresponde) Jornadas Especiales / Nocturnos
    const kvResetEntries: { clave: string; valor: string }[] = [
        { clave: 'clientes_crm', valor: '{}' }
    ]
    if (incluirJornadas) {
        kvResetEntries.push(
            { clave: 'jornadas_especiales', valor: '[]' },
            { clave: 'fechas_nocturno_habilitado', valor: '[]' }
        )
    }

    await Promise.all([
        guardarKvConfig(kvResetEntries),
        guardarPlanillasSalud({}),
        guardarGiftCardsEmitidas([])
    ])

    console.info('[SOPORTE_RESET_DATOS_PRUEBA]', {
        by: user?.email || 'soporte',
        eliminados,
        at: new Date().toISOString()
    })

    await notificarCambioServidor('all')

    revalidatePath('/', 'layout')
    revalidatePath('/admin/dashboard', 'layout')
    revalidatePath('/admin/dashboard/clientes')
    revalidatePath('/admin/dashboard/rendimiento')
    revalidatePath('/admin/dashboard/ajustes')
    return { success: true, eliminados }
}

