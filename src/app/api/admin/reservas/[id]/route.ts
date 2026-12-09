import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { createServiceClient } from '@/lib/supabase/service'
import { requireAdminUser } from '@/lib/auth-admin'
import { notificarCambioServidor } from '@/lib/realtime-server'
import { z } from 'zod'
import {
    parseReservaMeta,
    serializeReservaMeta,
    SubEstadoReserva,
    esTurnoActivoEnGrilla,
    normalizarCelular,
    getEstadoEfectivo,
    esEstadoTerminalReserva,
    validarTransicionEstado,
    calcularDesgloseReserva,
    esFechaCalendarioValida,
    getHorariosDelDia,
    normalizarMetodoPagoCanonico,
    formatMetodoPagoLabel
} from '@/lib/utils'
import {
    obtenerFichasCRM,
    guardarFichaCRMAtomica,
    getConfigCompleta,
    sincronizarGiftCardPorEventoReserva
} from '@/lib/reservas-server'

const UpdateReservaSchema = z.object({
    estado: z
        .enum([
            'pendiente',
            'confirmado',
            'completado',
            'reprogramar',
            'cancelado',
            'ausente'
        ])
        .optional(),
    nombre: z.string().min(2).max(80).optional(),
    celular: z.string().max(30).optional().nullable(),
    email: z.string().max(120).optional().nullable(),
    fecha_nacimiento: z.string().max(20).optional().nullable(),
    servicio: z.string().min(2).max(240).optional(),
    fecha: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .refine(esFechaCalendarioValida, 'Fecha calendario inválida')
        .optional(),
    horario: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Horario inválido').optional(),
    metodo_pago: z
        .enum([
            'Mercado Pago',
            'Transferencia',
            'Efectivo',
            'Voucher',
            'mp',
            'transferencia',
            'local',
            'voucher'
        ])
        .optional()
        .nullable(),
    estado_pago: z.enum(['pendiente', 'pagado_sena', 'pagado_total']).optional().nullable(),
    monto_sena: z.number().min(0).max(1000000).optional().nullable(),
    metodo_pago_sena: z
        .enum(['local', 'transferencia', 'mp', 'voucher', 'Efectivo', 'Transferencia', 'Mercado Pago', 'Voucher'])
        .optional()
        .nullable(),
    metodo_pago_saldo: z
        .enum(['local', 'transferencia', 'mp', 'voucher', 'Efectivo', 'Transferencia', 'Mercado Pago', 'Voucher'])
        .optional()
        .nullable(),
    limpiar_sena: z.boolean().optional(),
    notificacion_enviada: z.boolean().optional(),
    descuento_aplicado: z.number().min(0).max(100).optional(),
    descuento_motivo: z.string().max(80).optional(),
    ocupa_bloque_siguiente: z.boolean().optional(),
    motivo_reprogramacion: z.string().max(160).optional(),
    dias_recordatorio_service: z.number().min(5).max(90).optional(),
    service_recordado: z.boolean().optional(),
    notas_turno: z.string().max(600).optional(),
    precio_personalizado: z.number().min(0).max(1000000).optional().nullable(),
    adicionales: z.array(z.string()).optional()
})

export async function DELETE(
    _request: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    const { authorized } = await requireAdminUser()
    if (!authorized) {
        return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    try {
        const { id: paramId } = await params
        const id = parseInt(paramId, 10)
        if (isNaN(id) || id <= 0) {
            return NextResponse.json({ error: 'ID de reserva inválido' }, { status: 400 })
        }

        const supabaseAdmin = createServiceClient()
        const { data: existente } = await supabaseAdmin
            .from('reservas')
            .select('id, estado, mp_preference_id, estado_pago, monto_sena')
            .eq('id', id)
            .maybeSingle()

        if (!existente) {
            return NextResponse.json({ error: 'Reserva no encontrada' }, { status: 404 })
        }

        if (getEstadoEfectivo(existente) === 'completado') {
            return NextResponse.json(
                {
                    error: 'No se puede eliminar un turno Completado porque forma parte del historial y la contabilidad del salón.'
                },
                { status: 400 }
            )
        }

        if (
            existente.estado_pago === 'pagado_sena' ||
            existente.estado_pago === 'pagado_total' ||
            Number(existente.monto_sena) > 0
        ) {
            return NextResponse.json(
                {
                    error: 'No se puede eliminar físicamente un turno con seña o pago registrado. Cambiá su estado a "Cancelado" para liberar el horario preservando la contabilidad.'
                },
                { status: 400 }
            )
        }

        const { error } = await supabaseAdmin.from('reservas').delete().eq('id', id)

        if (error) throw error

        await notificarCambioServidor('reserva_eliminada')

        revalidatePath('/', 'layout')
        return NextResponse.json({ success: true, message: 'Turno liberado.' })
    } catch {
        return NextResponse.json({ error: 'Error al liberar turno' }, { status: 500 })
    }
}

export async function PATCH(
    request: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    const { authorized } = await requireAdminUser()
    if (!authorized) {
        return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    try {
        const { id: paramId } = await params
        const id = parseInt(paramId, 10)
        if (isNaN(id) || id <= 0) {
            return NextResponse.json({ error: 'ID de reserva inválido' }, { status: 400 })
        }

        const body = await request.json()
        const parsed = UpdateReservaSchema.safeParse(body)
        if (!parsed.success) {
            return NextResponse.json(
                { error: parsed.error.issues[0]?.message || 'Datos inválidos' },
                { status: 400 }
            )
        }

        const supabaseAdmin = createServiceClient()
        const { data: actual } = await supabaseAdmin
            .from('reservas')
            .select('*')
            .eq('id', id)
            .single()

        if (!actual) {
            return NextResponse.json({ error: 'Reserva no encontrada' }, { status: 404 })
        }

        const d = parsed.data
        const meta = parseReservaMeta(actual.mp_preference_id, actual.id)
        const estadoActualTurno = getEstadoEfectivo(actual)
        const nowIso = new Date().toISOString()
        const updatePayload: Record<string, unknown> = {}
        const cambiosDetalle: string[] = []

        // Si se cambia fecha, horario o se activa servicio largo, verificar colisiones y bloque siguiente
        const targetFecha = d.fecha || actual.fecha
        const targetHora = (d.horario || (actual.horario || '')).replace(/^~/, '').split('#')[0].substring(0, 5)
        const cambioFechaOHora =
            (!!d.fecha && d.fecha !== actual.fecha) ||
            (!!d.horario &&
                d.horario !== (actual.horario || '').replace(/^~/, '').split('#')[0].substring(0, 5))

        if (cambioFechaOHora && esEstadoTerminalReserva(estadoActualTurno)) {
            return NextResponse.json(
                {
                    error: `No se puede modificar el día ni el horario de un turno cerrado (${estadoActualTurno.toUpperCase()}).`
                },
                { status: 400 }
            )
        }
        const ocupaBloqueFinal =
            d.ocupa_bloque_siguiente !== undefined
                ? d.ocupa_bloque_siguiente
                : Boolean(meta.ocupaBloqueSiguiente)
        const activandoBloqueLargo =
            d.ocupa_bloque_siguiente === true && !meta.ocupaBloqueSiguiente
        const reactivandoDesdeReprogramar =
            meta.subEstado === 'reprogramar' &&
            !!d.estado &&
            ['pendiente', 'confirmado', 'completado'].includes(d.estado)

        if (cambioFechaOHora || activandoBloqueLargo || reactivandoDesdeReprogramar) {
            const [{ data: reservasDia }, cfg] = await Promise.all([
                supabaseAdmin
                    .from('reservas')
                    .select('id, horario, estado, mp_preference_id, nombre')
                    .eq('fecha', targetFecha)
                    .neq('id', id),
                getConfigCompleta()
            ])

            const horariosDia = getHorariosDelDia(targetFecha, cfg).horarios
            const ocupadosDia = new Map<string, string>()

            for (const r of reservasDia || []) {
                if (!esTurnoActivoEnGrilla(r)) continue
                const h = (r.horario || '').replace(/^~/, '').split('#')[0].substring(0, 5)
                if (h) ocupadosDia.set(h, r.nombre || 'otra clienta')
                const rMeta = parseReservaMeta(r.mp_preference_id, r.id)
                if (rMeta.ocupaBloqueSiguiente) {
                    const idx = horariosDia.indexOf(h)
                    if (idx >= 0 && idx + 1 < horariosDia.length) {
                        ocupadosDia.set(horariosDia[idx + 1], r.nombre || 'otra clienta')
                    }
                }
            }

            if ((cambioFechaOHora || reactivandoDesdeReprogramar) && ocupadosDia.has(targetHora)) {
                return NextResponse.json(
                    {
                        error: `El horario ${targetHora} hs del ${targetFecha.split('-').reverse().join('/')} ya está ocupado por ${ocupadosDia.get(targetHora)}.`
                    },
                    { status: 409 }
                )
            }

            if (ocupaBloqueFinal) {
                const idxTarget = horariosDia.indexOf(targetHora)
                if (idxTarget < 0 || idxTarget + 1 >= horariosDia.length) {
                    return NextResponse.json(
                        {
                            error: 'No hay un bloque horario siguiente disponible para un servicio largo en ese horario.'
                        },
                        { status: 400 }
                    )
                }
                const bloqueSig = horariosDia[idxTarget + 1]
                if (ocupadosDia.has(bloqueSig)) {
                    return NextResponse.json(
                        {
                            error: `El bloque siguiente (${bloqueSig} hs) ya está ocupado por ${ocupadosDia.get(bloqueSig)}.`
                        },
                        { status: 409 }
                    )
                }
            }

            if (cambioFechaOHora) {
                meta.fechaOriginal = meta.fechaOriginal || actual.fecha
                meta.horarioOriginal =
                    meta.horarioOriginal ||
                    (actual.horario || '').replace(/^~/, '').split('#')[0].substring(0, 5)
                updatePayload.fecha = targetFecha
                updatePayload.horario = targetHora
                updatePayload.reprogramado = true
                updatePayload.notificacion_enviada = false
                if (meta.subEstado === 'reprogramar') {
                    meta.subEstado = undefined
                    if (!d.estado) {
                        updatePayload.estado = 'confirmado'
                    }
                }
                cambiosDetalle.push(
                    `Reprogramado a ${targetFecha.split('-').reverse().join('/')} ${targetHora} hs`
                )
            }
        }

        if (d.nombre !== undefined && d.nombre.trim() !== actual.nombre) {
            updatePayload.nombre = d.nombre.trim()
            cambiosDetalle.push(`Cliente: ${d.nombre.trim()}`)
        }
        if (d.celular !== undefined) {
            const nuevoCel = (d.celular || '').trim() || null
            if (nuevoCel !== (actual.celular || null)) {
                cambiosDetalle.push('WhatsApp actualizado')
            }
            updatePayload.celular = nuevoCel
        }
        if (d.email !== undefined) {
            updatePayload.email = (d.email || '').trim() || null
        }
        if (d.fecha_nacimiento !== undefined) {
            const nuevoNac = (d.fecha_nacimiento || '').trim() || null
            if (nuevoNac !== (actual.fecha_nacimiento || null)) {
                cambiosDetalle.push('Fecha de nacimiento actualizada')
            }
            updatePayload.fecha_nacimiento = nuevoNac
        }
        if (d.servicio !== undefined && d.servicio !== actual.servicio) {
            updatePayload.servicio = d.servicio
            cambiosDetalle.push(`Servicio cambiado a: ${d.servicio}`)
        }
        if (d.metodo_pago !== undefined) {
            updatePayload.metodo_pago = d.metodo_pago
        }
        if (d.estado_pago !== undefined) {
            updatePayload.estado_pago = d.estado_pago
        }

        if (d.estado !== undefined) {
            const estadoActual = estadoActualTurno
            const nuevoEstado = d.estado as SubEstadoReserva

            if (estadoActual !== nuevoEstado) {
                const validacion = validarTransicionEstado(estadoActual, nuevoEstado, {
                    yaReprogramado: Boolean(actual.reprogramado)
                })
                if (!validacion.permitida) {
                    return NextResponse.json(
                        { error: validacion.motivo || 'Transición de estado no permitida.' },
                        { status: 400 }
                    )
                }
            }

            if (
                nuevoEstado === 'pendiente' ||
                nuevoEstado === 'confirmado' ||
                nuevoEstado === 'completado'
            ) {
                updatePayload.estado = nuevoEstado
                meta.subEstado = undefined
                if (nuevoEstado === 'confirmado') {
                    meta.confirmadoEn = nowIso
                    meta.confirmadoPor = 'dueno'
                }
                if (nuevoEstado === 'completado') {
                    updatePayload.estado_pago = 'pagado_total'
                }
            } else {
                const hLimpio = (actual.horario || '').substring(0, 5)
                meta.subEstado = nuevoEstado
                meta.horarioOriginal = meta.horarioOriginal || hLimpio
                if (nuevoEstado === 'reprogramar') {
                    meta.fechaOriginal = meta.fechaOriginal || actual.fecha
                    if (d.motivo_reprogramacion) {
                        meta.motivoReprogramacion = d.motivo_reprogramacion
                    }
                }
            }
            cambiosDetalle.push(`Estado → ${nuevoEstado}`)
        }

        if (d.notificacion_enviada !== undefined) {
            updatePayload.notificacion_enviada = d.notificacion_enviada
        }
        if (d.descuento_aplicado !== undefined) {
            updatePayload.descuento_aplicado = d.descuento_aplicado
        }
        if (d.descuento_motivo !== undefined) {
            meta.descuentoMotivo = d.descuento_motivo
        }
        if (d.ocupa_bloque_siguiente !== undefined) {
            meta.ocupaBloqueSiguiente = d.ocupa_bloque_siguiente
        }
        if (d.dias_recordatorio_service !== undefined) {
            meta.diasRecordatorioService = d.dias_recordatorio_service
            cambiosDetalle.push(
                `Recordatorio de service configurado a ${d.dias_recordatorio_service} días`
            )
        }
        if (d.service_recordado !== undefined) {
            meta.serviceRecordado = d.service_recordado
            if (d.service_recordado) {
                cambiosDetalle.push('Recordatorio de próximo service enviado por WhatsApp')
            }
        }
        if (d.notas_turno !== undefined) {
            if (d.notas_turno.trim() !== (meta.notasTurno || '').trim()) {
                cambiosDetalle.push('Notas técnicas actualizadas')
            }
            meta.notasTurno = d.notas_turno
        }
        if (d.precio_personalizado !== undefined) {
            meta.precioPersonalizado =
                d.precio_personalizado === null ? undefined : d.precio_personalizado
        }
        if (d.adicionales !== undefined) {
            meta.adicionalesSeleccionados = d.adicionales
        }

        const estadoPagoFinal =
            (updatePayload.estado_pago as string | undefined) ||
            actual.estado_pago ||
            'pendiente'

        // Recalcular desglose actualizado con el nuevo servicio/adicionales/descuento
        const desgloseNuevo = calcularDesgloseReserva({
            id: actual.id,
            servicio: (updatePayload.servicio as string) ?? actual.servicio,
            descuento_aplicado:
                (updatePayload.descuento_aplicado as number) ?? actual.descuento_aplicado,
            mp_preference_id: serializeReservaMeta(meta),
            estado_pago: estadoPagoFinal
        })

        const tocoCobro =
            d.estado_pago !== undefined ||
            d.metodo_pago !== undefined ||
            d.monto_sena !== undefined ||
            d.metodo_pago_sena !== undefined ||
            d.metodo_pago_saldo !== undefined ||
            d.limpiar_sena !== undefined

        const tocoServicioOPrecio =
            (d.servicio !== undefined && d.servicio !== actual.servicio) ||
            d.adicionales !== undefined ||
            d.precio_personalizado !== undefined ||
            (d.descuento_aplicado !== undefined &&
                d.descuento_aplicado !== (actual.descuento_aplicado || 0))

        // REGLA DE INTEGRIDAD CONTABLE:
        // 1. Si el turno ya está en PAGADO TOTAL, no se permite modificar estado/medios de pago ni el importe/servicio ya cobrado.
        //    (Excepto si solo está pasando estado de turno a 'completado' enviando el mismo estado_pago='pagado_total').
        if (actual.estado_pago === 'pagado_total') {
            const intentaCambiarEstadoPago =
                d.estado_pago !== undefined && d.estado_pago !== 'pagado_total'
            const intentaCambiarMedioOMonto =
                d.metodo_pago !== undefined ||
                d.metodo_pago_sena !== undefined ||
                d.metodo_pago_saldo !== undefined ||
                d.monto_sena !== undefined ||
                d.limpiar_sena === true

            if (intentaCambiarEstadoPago || intentaCambiarMedioOMonto) {
                return NextResponse.json(
                    {
                        error: 'Este turno ya fue registrado como Pagado Total. Por seguridad contable no se puede modificar su estado ni sus medios de pago.'
                    },
                    { status: 400 }
                )
            }
            if (tocoServicioOPrecio) {
                return NextResponse.json(
                    {
                        error: 'Este turno ya fue abonado en su totalidad. No se puede alterar el servicio, adicionales ni descuentos ya cobrados.'
                    },
                    { status: 400 }
                )
            }
        }

        // 2. Si el turno ya tiene una SEÑA ABONADA, no se permite volver a 'pendiente' ni borrar/alterar el medio o monto de la seña inicial.
        if (actual.estado_pago === 'pagado_sena' && tocoCobro) {
            if (d.estado_pago === 'pendiente' || d.limpiar_sena === true) {
                return NextResponse.json(
                    {
                        error: 'Este turno ya registra una seña abonada y no puede volver a estado Pendiente ni borrarse la seña.'
                    },
                    { status: 400 }
                )
            }
            if (d.estado_pago === 'pagado_sena') {
                return NextResponse.json(
                    {
                        error: 'La seña ya fue registrada y no puede modificarse. Solo podés completar el cobro del saldo restante.'
                    },
                    { status: 400 }
                )
            }
        }

        if (tocoCobro && actual.estado_pago !== 'pagado_total') {
            if (estadoPagoFinal === 'pendiente') {
                updatePayload.monto_sena = 0
                meta.pagoSena = undefined
                meta.pagoSaldo = undefined
            } else if (estadoPagoFinal === 'pagado_sena') {
                const metodoSenaCanon = normalizarMetodoPagoCanonico(
                    d.metodo_pago_sena ?? d.metodo_pago ?? meta.pagoSena?.metodo ?? actual.metodo_pago
                )
                const montoSenaCustom =
                    typeof d.monto_sena === 'number' && Number.isFinite(d.monto_sena) && d.monto_sena > 0
                        ? Math.min(desgloseNuevo.totalFinal, Math.round(d.monto_sena))
                        : null
                const montoSenaFinal =
                    montoSenaCustom ??
                    (meta.pagoSena?.monto && meta.pagoSena.monto > 0
                        ? Math.min(desgloseNuevo.totalFinal, meta.pagoSena.monto)
                        : Number(actual.monto_sena) > 0
                          ? Math.min(desgloseNuevo.totalFinal, Number(actual.monto_sena))
                          : desgloseNuevo.sena50)

                updatePayload.monto_sena = montoSenaFinal
                updatePayload.metodo_pago = metodoSenaCanon
                meta.pagoSena = {
                    monto: montoSenaFinal,
                    metodo: metodoSenaCanon,
                    fecha: meta.pagoSena?.fecha || nowIso
                }
                meta.pagoSaldo = undefined
                cambiosDetalle.push(
                    `Seña registrada: $${montoSenaFinal.toLocaleString('es-AR')} (${formatMetodoPagoLabel(metodoSenaCanon)})`
                )
            } else if (estadoPagoFinal === 'pagado_total') {
                const metodoSaldoCanon = normalizarMetodoPagoCanonico(
                    d.metodo_pago_saldo ?? d.metodo_pago ?? actual.metodo_pago
                )
                // Si el turno tenía una seña previa (en meta.pagoSena o porque venía de 'pagado_sena')
                // y no se pidió limpiar_sena, preservamos la seña inicial con su medio de pago original!
                const veniaConSena =
                    !d.limpiar_sena &&
                    (Boolean(meta.pagoSena && meta.pagoSena.monto > 0) ||
                        actual.estado_pago === 'pagado_sena' ||
                        (typeof d.monto_sena === 'number' && d.monto_sena > 0 && Boolean(d.metodo_pago_sena)))

                if (veniaConSena) {
                    const metodoSenaPrev = normalizarMetodoPagoCanonico(
                        d.metodo_pago_sena ?? meta.pagoSena?.metodo ?? actual.metodo_pago
                    )
                    const montoSenaPrev =
                        typeof d.monto_sena === 'number' && d.monto_sena > 0
                            ? Math.min(desgloseNuevo.totalFinal, Math.round(d.monto_sena))
                            : meta.pagoSena?.monto && meta.pagoSena.monto > 0
                              ? Math.min(desgloseNuevo.totalFinal, meta.pagoSena.monto)
                              : Number(actual.monto_sena) > 0
                                ? Math.min(desgloseNuevo.totalFinal, Number(actual.monto_sena))
                                : desgloseNuevo.sena50
                    const montoSaldoRestante = Math.max(0, desgloseNuevo.totalFinal - montoSenaPrev)

                    meta.pagoSena = {
                        monto: montoSenaPrev,
                        metodo: metodoSenaPrev,
                        fecha: meta.pagoSena?.fecha || nowIso
                    }
                    meta.pagoSaldo =
                        montoSaldoRestante > 0
                            ? {
                                  monto: montoSaldoRestante,
                                  metodo: metodoSaldoCanon,
                                  fecha: nowIso
                              }
                            : undefined
                    updatePayload.monto_sena = montoSenaPrev
                    updatePayload.metodo_pago = metodoSaldoCanon
                    cambiosDetalle.push(
                        montoSaldoRestante > 0
                            ? `Cobro total: Seña $${montoSenaPrev.toLocaleString('es-AR')} (${formatMetodoPagoLabel(metodoSenaPrev)}) + Saldo $${montoSaldoRestante.toLocaleString('es-AR')} (${formatMetodoPagoLabel(metodoSaldoCanon)})`
                            : `Cobro total: $${montoSenaPrev.toLocaleString('es-AR')} (${formatMetodoPagoLabel(metodoSenaPrev)})`
                    )
                } else {
                    // Pago único por el total
                    meta.pagoSena = undefined
                    meta.pagoSaldo = {
                        monto: desgloseNuevo.totalFinal,
                        metodo: metodoSaldoCanon,
                        fecha: nowIso
                    }
                    updatePayload.monto_sena = 0
                    updatePayload.metodo_pago = metodoSaldoCanon
                    cambiosDetalle.push(
                        `Cobro total: $${desgloseNuevo.totalFinal.toLocaleString('es-AR')} (${formatMetodoPagoLabel(metodoSaldoCanon)})`
                    )
                }
            }
        }

        if (cambiosDetalle.length > 0) {
            meta.historial = [
                ...(meta.historial || []),
                {
                    fecha: nowIso,
                    accion: d.estado ? `estado_${d.estado}` : 'edicion_turno',
                    actor: 'dueno',
                    detalle: d.motivo_reprogramacion || cambiosDetalle.join(' • ')
                }
            ]
        }

        updatePayload.mp_preference_id = serializeReservaMeta(meta)

        const { error } = await supabaseAdmin
            .from('reservas')
            .update(updatePayload)
            .eq('id', id)

        if (error) {
            if (error.code === '23505') {
                return NextResponse.json(
                    { error: 'Ese horario acaba de ser ocupado por otra reserva.' },
                    { status: 409 }
                )
            }
            throw error
        }

        // Sincronizar Gift Card vinculada ante cambios de estado o fecha/horario
        try {
            if (
                d.estado === 'completado' ||
                d.estado === 'cancelado' ||
                d.estado === 'ausente'
            ) {
                const synced = await sincronizarGiftCardPorEventoReserva({
                    reservaId: id,
                    giftCardId: meta.giftCardId,
                    giftCardCodigo: meta.giftCardCodigo,
                    evento: d.estado
                })
                if (synced) await notificarCambioServidor('gift_card_actualizada')
            } else if (d.fecha !== undefined || d.horario !== undefined) {
                const synced = await sincronizarGiftCardPorEventoReserva({
                    reservaId: id,
                    giftCardId: meta.giftCardId,
                    giftCardCodigo: meta.giftCardCodigo,
                    evento: 'reprogramado',
                    nuevaFecha: (updatePayload.fecha as string) || actual.fecha,
                    nuevoHorario: (updatePayload.horario as string) || actual.horario
                })
                if (synced) await notificarCambioServidor('gift_card_actualizada')
            }
        } catch (gcErr) {
            console.error('Error sincronizando Gift Card desde reserva:', gcErr)
        }

        await notificarCambioServidor('reserva_actualizada')

        // Sincronizar también con la ficha CRM del cliente si se actualizó recordatorio, notas o datos de contacto
        if (
            d.dias_recordatorio_service !== undefined ||
            d.notas_turno !== undefined ||
            d.nombre !== undefined ||
            d.celular !== undefined ||
            d.fecha_nacimiento !== undefined
        ) {
            try {
                const fichas = await obtenerFichasCRM()
                const celFinal =
                    d.celular !== undefined ? d.celular || '' : actual.celular || ''
                const nomFinal = (
                    d.nombre !== undefined ? d.nombre : actual.nombre || 'Clienta'
                ).trim()
                const norm = normalizarCelular(celFinal)
                const crmKey =
                    norm && norm !== '3813013850'
                        ? norm
                        : norm === '3813013850'
                          ? `${norm}_${nomFinal.toLowerCase()}`
                          : `nombre:${nomFinal.toLowerCase()}`

                const prevCrm = fichas[crmKey] || {
                    key: crmKey,
                    nombre: nomFinal,
                    celular: celFinal
                }

                const fichaActualizada = {
                    ...prevCrm,
                    key: crmKey,
                    nombre: nomFinal,
                    celular: celFinal || prevCrm.celular,
                    email:
                        d.email !== undefined
                            ? d.email || undefined
                            : actual.email || prevCrm.email,
                    fecha_nacimiento:
                        d.fecha_nacimiento !== undefined
                            ? d.fecha_nacimiento || undefined
                            : actual.fecha_nacimiento || prevCrm.fecha_nacimiento,
                    ...(d.dias_recordatorio_service !== undefined
                        ? { dias_recordatorio_service: d.dias_recordatorio_service }
                        : {}),
                    ...(d.notas_turno !== undefined && d.notas_turno.trim()
                        ? { notas_tecnicas: d.notas_turno.trim() }
                        : {})
                }

                await guardarFichaCRMAtomica(crmKey, fichaActualizada)
            } catch (crmErr) {
                console.error('Error sincronizando CRM desde reserva:', crmErr)
            }
        }

        revalidatePath('/', 'layout')
        revalidatePath('/admin/dashboard')
        revalidatePath('/admin/dashboard/clientes')

        return NextResponse.json({
            success: true,
            estado: (updatePayload.estado as string | undefined) || d.estado || actual.estado,
            historial_eventos: meta.historial || [],
            estado_pago:
                (updatePayload.estado_pago as string | undefined) ??
                actual.estado_pago ??
                'pendiente',
            monto_sena:
                updatePayload.monto_sena !== undefined
                    ? updatePayload.monto_sena
                    : actual.monto_sena,
            notificacion_enviada:
                updatePayload.notificacion_enviada !== undefined
                    ? updatePayload.notificacion_enviada
                    : actual.notificacion_enviada,
            codigo: meta.codigo,
            mp_preference_id: updatePayload.mp_preference_id
        })
    } catch (e: unknown) {
        console.error('PATCH Reserva Error:', e)
        return NextResponse.json({ error: 'Error al actualizar reserva' }, { status: 500 })
    }
}
