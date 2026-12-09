import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { createServiceClient } from '@/lib/supabase/service'
import { extractClientIp } from '@/lib/auth-admin'
import {
    parseReservaMeta,
    serializeReservaMeta,
    getEstadoEfectivo,
    getHoyArgentina,
    getPartesAhoraArgentina,
    getFinMesesSiguientesArgentina,
    esTurnoActivoEnGrilla,
    calcularDesgloseReserva,
    obtenerLabelsAdicionales,
    normalizarCelular
} from '@/lib/utils'
import {
    getConfigCompleta,
    autoConfirmarPendientesVencidos,
    calcularDisponibilidadParaFecha,
    obtenerDisponibilidadRango,
    obtenerPlanillasSalud,
    buscarReservaPorCodigo,
    sincronizarGiftCardPorEventoReserva
} from '@/lib/reservas-server'
import { checkRateLimit } from '@/lib/rate-limit'
import { resolverClaveCliente } from '@/lib/ficha-salud'
import { notificarCambioServidor } from '@/lib/realtime-server'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'

export async function GET(
    request: Request,
    { params }: { params: Promise<{ codigo: string }> }
) {
    try {
        const ip = extractClientIp(request)

        if (!(await checkRateLimit('mi-turno-get', ip, 30, 60_000))) {
            return NextResponse.json(
                { error: 'Demasiadas consultas. Por favor aguardá unos instantes.' },
                { status: 429 }
            )
        }

        const { codigo } = await params
        const cfg = await getConfigCompleta()
        await autoConfirmarPendientesVencidos(cfg.minutos_autoconfirmacion)

        const found = await buscarReservaPorCodigo(codigo)
        if (!found) {
            return NextResponse.json({ error: 'Turno no encontrado' }, { status: 404 })
        }

        const { reserva, meta } = found
        const estadoEfectivo = getEstadoEfectivo(reserva)
        const desglose = calcularDesgloseReserva(reserva)
        const labelsAdicionales = obtenerLabelsAdicionales(desglose.adicionalesIds)

        const planillasSalud = await obtenerPlanillasSalud()
        const keyCliente = resolverClaveCliente(reserva.celular, reserva.nombre)
        const normCel = normalizarCelular(reserva.celular)
        const planillaSalud =
            planillasSalud[keyCliente] ||
            (normCel && normCel !== '3813013850' ? planillasSalud[normCel] : undefined)

        // Generar hasta 3 sugerencias inteligentes de horario libre cercanas a la fecha del turno
        const hoyArg = getHoyArgentina()
        const maxArg = getFinMesesSiguientesArgentina(cfg.meses_visibles_cliente)
        const baseFecha = reserva.fecha >= hoyArg ? reserva.fecha : hoyArg
        const { dias } = await obtenerDisponibilidadRango(hoyArg, maxArg)

        const sugerencias: { fecha: string; horario: string; mismoHorario: boolean }[] = []
        const horaPreferida = (reserva.horario || '10:00').substring(0, 5)
        const esBloqueDoble = Boolean(meta.ocupaBloqueSiguiente)

        const slotDisponibleParaTurno = (
            horariosBase: string[],
            ocupadoSet: Set<string>,
            h: string
        ) => {
            if (!horariosBase.includes(h) || ocupadoSet.has(h)) return false
            if (!esBloqueDoble) return true
            const idx = horariosBase.indexOf(h)
            if (idx < 0 || idx + 1 >= horariosBase.length) return false
            return !ocupadoSet.has(horariosBase[idx + 1])
        }

        // Prioridad 1: mismo horario en días cercanos posteriores (nunca el mismo día/horario que se reprograma)
        for (const [f, info] of Object.entries(dias)) {
            if (f < baseFecha || info.cerrado) continue
            if (f === reserva.fecha) continue
            const ocupadoSet = new Set(info.ocupados.map(o => o.horario.substring(0, 5)))
            if (slotDisponibleParaTurno(info.horariosBase, ocupadoSet, horaPreferida)) {
                sugerencias.push({ fecha: f, horario: horaPreferida, mismoHorario: true })
                if (sugerencias.length >= 2) break
            }
        }

        // Prioridad 2: otros horarios libres cercanos si faltan hasta completar 3
        for (const [f, info] of Object.entries(dias)) {
            if (sugerencias.length >= 3) break
            if (f < baseFecha || info.cerrado) continue
            const ocupadoSet = new Set(info.ocupados.map(o => o.horario.substring(0, 5)))
            for (const h of info.horariosBase) {
                if (f === reserva.fecha && h === horaPreferida) continue
                if (
                    slotDisponibleParaTurno(info.horariosBase, ocupadoSet, h) &&
                    !sugerencias.some(s => s.fecha === f && s.horario === h)
                ) {
                    sugerencias.push({ fecha: f, horario: h, mismoHorario: h === horaPreferida })
                    if (sugerencias.length >= 3) break
                }
            }
        }

        return NextResponse.json({
            turno: {
                codigo: meta.codigo,
                nombre: reserva.nombre,
                servicio: reserva.servicio,
                adicionales: labelsAdicionales,
                montoAdicionales: desglose.montoAdicionales,
                totalFinal: desglose.totalFinal,
                descuentoPct: desglose.descuentoPct,
                fecha: reserva.fecha,
                horario: (reserva.horario || '').substring(0, 5),
                estado: estadoEfectivo,
                estadoPago: reserva.estado_pago || 'pendiente',
                esGiftCard:
                    (reserva.metodo_pago || '').toLowerCase() === 'voucher' ||
                    Boolean(meta.giftCardCodigo),
                giftCardCodigo:
                    meta.giftCardCodigo ||
                    (meta.notasTurno || '').match(/GC-[A-Z0-9]{4,12}/i)?.[0]?.toUpperCase() ||
                    undefined,
                adicionalesExtras: Array.isArray(meta.adicionalesExtrasGc)
                    ? obtenerLabelsAdicionales(meta.adicionalesExtrasGc)
                    : [],
                montoExtrasFueraGc: Number(meta.montoExtrasFueraGc || 0),
                reprogramado: !!reserva.reprogramado,
                ocupaBloqueSiguiente: esBloqueDoble,
                intervaloMinutos: cfg.intervalo_minutos,
                mesesVisibles: cfg.meses_visibles_cliente,
                direccionSalon:
                    cfg.cms?.footer?.mostrar_ubicacion !== false
                        ? cfg.cms?.footer?.ubicacion || undefined
                        : undefined,
                createdAt: meta.createdAt,
                confirmadoEn: meta.confirmadoEn,
                confirmadoPor: meta.confirmadoPor,
                politicaAceptada: !!meta.politicaAceptada,
                politicaAceptadaEn: meta.politicaAceptadaEn,
                motivoReprogramacion: meta.motivoReprogramacion,
                fechaOriginal: meta.fechaOriginal,
                horarioOriginal: meta.horarioOriginal,
                sugerencias,
                minutosConfirmacion: cfg.minutos_autoconfirmacion,
                nombreNegocio: cfg.nombre_negocio,
                whatsappNumero: cfg.whatsapp_numero,
                planillaSaludCompletada: Boolean(planillaSalud?.completada),
                planillaSaludActualizadaEn: planillaSalud?.ultimaActualizacionEn || null
            }
        })
    } catch {
        return NextResponse.json({ error: 'Error al consultar el turno' }, { status: 500 })
    }
}

export async function PATCH(
    request: Request,
    { params }: { params: Promise<{ codigo: string }> }
) {
    try {
        const ip = extractClientIp(request)

        if (!(await checkRateLimit('mi-turno-patch', ip, 10, 60_000))) {
            return NextResponse.json(
                { error: 'Demasiadas solicitudes. Por favor aguardá unos instantes.' },
                { status: 429 }
            )
        }

        const { codigo } = await params
        const body = await request.json()
        const accion = body?.accion as 'reprogramar' | 'cancelar'

        const cfg = await getConfigCompleta()
        const found = await buscarReservaPorCodigo(codigo)
        if (!found) {
            return NextResponse.json({ error: 'Turno no encontrado' }, { status: 404 })
        }

        const { reserva, meta } = found
        const estadoActual = getEstadoEfectivo(reserva)
        if (['completado', 'cancelado', 'rechazado', 'ausente'].includes(estadoActual)) {
            return NextResponse.json(
                { error: 'Este turno ya no puede modificarse ni cancelarse.' },
                { status: 400 }
            )
        }

        // AUD-01: Bloquear cancelación/modificación autogestionada si ya registra pago acreditado,
        // EXCEPTO cuando la propia dueña habilitó explícitamente la reprogramación (estado === 'reprogramar')
        const tienePagoAcreditado =
            reserva.estado_pago === 'pagado_sena' || reserva.estado_pago === 'pagado_total'
        const reprogramacionHabilitadaPorDuena =
            accion === 'reprogramar' && estadoActual === 'reprogramar'

        if (tienePagoAcreditado && !reprogramacionHabilitadaPorDuena) {
            return NextResponse.json(
                {
                    error: 'Este turno ya cuenta con un pago acreditado y no puede modificarse ni cancelarse desde la web. Por favor escribinos por WhatsApp para coordinar cualquier cambio.'
                },
                { status: 403 }
            )
        }

        const supabase = createServiceClient()
        const nowIso = new Date().toISOString()

        if (accion === 'cancelar') {
            // Cancelación lógica unificada: libera el horario, preserva auditoría y evita 404 en /mi-turno/[codigo]
            const metaCancelado = {
                ...meta,
                subEstado: 'cancelado' as const,
                historial: [
                    ...(meta.historial || []),
                    {
                        fecha: nowIso,
                        accion: 'cancelado_cliente',
                        actor: 'cliente' as const,
                        detalle: 'Cancelado por la clienta desde /mi-turno'
                    }
                ]
            }
            const { error } = await supabase
                .from('reservas')
                .update({
                    estado: 'cancelado',
                    mp_preference_id: serializeReservaMeta(metaCancelado),
                    notificacion_enviada: false
                })
                .eq('id', reserva.id)
            if (error) throw error

            const syncedCancel = await sincronizarGiftCardPorEventoReserva({
                reservaId: reserva.id,
                giftCardId: meta.giftCardId,
                giftCardCodigo: meta.giftCardCodigo,
                evento: 'cancelado'
            })
            if (syncedCancel) await notificarCambioServidor('gift_card_actualizada')

            await notificarCambioServidor('reserva_actualizada')
            await notificarCambioServidor('reservas')
            revalidatePath('/admin/dashboard')
            return NextResponse.json({ success: true, estado: 'cancelado' })
        }

        if (accion === 'reprogramar') {
            const nuevaFecha = String(body?.nuevaFecha || '').substring(0, 10)
            const nuevoHorario = String(body?.nuevoHorario || '').substring(0, 5)

            const hoyArg = getHoyArgentina()
            const maxArg = getFinMesesSiguientesArgentina(cfg.meses_visibles_cliente)

            if (!/^\d{4}-\d{2}-\d{2}$/.test(nuevaFecha) || nuevaFecha < hoyArg || nuevaFecha > maxArg) {
                return NextResponse.json(
                    { error: 'La fecha seleccionada está fuera del rango permitido.' },
                    { status: 400 }
                )
            }

            if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(nuevoHorario)) {
                return NextResponse.json(
                    { error: 'El horario elegido no es válido.' },
                    { status: 400 }
                )
            }

            // Si reprograma para el día de hoy, impedir horarios que ya pasaron en hora Argentina
            if (nuevaFecha === hoyArg) {
                const ahoraArg = getPartesAhoraArgentina()
                const [hh, mm] = nuevoHorario.split(':').map(Number)
                const minsElegido = hh * 60 + mm
                const minsAhora = ahoraArg.hour * 60 + ahoraArg.minute
                if (minsElegido <= minsAhora) {
                    return NextResponse.json(
                        { error: 'Ese horario de hoy ya pasó. Por favor elegí un horario futuro.' },
                        { status: 400 }
                    )
                }
            }

            const { data: reservasDia } = await supabase
                .from('reservas')
                .select('id, horario, estado, mp_preference_id')
                .eq('fecha', nuevaFecha)
                .neq('id', reserva.id)

            const disp = calcularDisponibilidadParaFecha(nuevaFecha, cfg, reservasDia ?? [])
            if (disp.cerrado) {
                return NextResponse.json(
                    { error: `El día seleccionado no atiende (${disp.motivo || 'Cerrado'}).` },
                    { status: 400 }
                )
            }

            if (!disp.horariosBase.includes(nuevoHorario)) {
                return NextResponse.json(
                    { error: 'El horario elegido no es válido.' },
                    { status: 400 }
                )
            }

            if (disp.ocupados.some(o => o.horario.substring(0, 5) === nuevoHorario)) {
                return NextResponse.json(
                    { error: 'Ese horario acaba de ser ocupado. Por favor elegí otro.' },
                    { status: 409 }
                )
            }

            // Si el turno ocupa doble bloque (3h), validar también que el bloque siguiente exista y esté libre
            if (meta.ocupaBloqueSiguiente) {
                const idx = disp.horariosBase.indexOf(nuevoHorario)
                if (idx < 0 || idx + 1 >= disp.horariosBase.length) {
                    return NextResponse.json(
                        { error: 'Este servicio requiere doble bloque y no hay horario siguiente disponible.' },
                        { status: 400 }
                    )
                }
                const bloqueSiguiente = disp.horariosBase[idx + 1]
                if (disp.ocupados.some(o => o.horario.substring(0, 5) === bloqueSiguiente)) {
                    return NextResponse.json(
                        { error: `El bloque contiguo (${bloqueSiguiente} hs) está ocupado. Elegí otro horario.` },
                        { status: 409 }
                    )
                }
            }

            // Re-verificar colisión directa
            const { data: colision } = await supabase
                .from('reservas')
                .select('id, estado, mp_preference_id')
                .eq('fecha', nuevaFecha)
                .in('horario', [nuevoHorario, `${nuevoHorario}:00`])
                .neq('id', reserva.id)

            if ((colision || []).some(r => esTurnoActivoEnGrilla(r))) {
                return NextResponse.json(
                    { error: 'Ese horario acaba de ser tomado por otro cliente.' },
                    { status: 409 }
                )
            }

            // Al reprogramar la clienta desde /mi-turno, el turno pasa a PENDIENTE para que la dueña
            // reciba la alerta y pueda confirmar la reprogramación (o se auto-confirme tras el plazo configurado).
            const nuevoEstadoDB = 'pendiente'

            const nuevoMeta = {
                ...meta,
                createdAt: nowIso,
                subEstado: undefined,
                confirmadoEn: undefined,
                confirmadoPor: undefined,
                fechaOriginal: reserva.fecha,
                horarioOriginal: (reserva.horario || '').substring(0, 5),
                historial: [
                    ...(meta.historial || []),
                    {
                        fecha: nowIso,
                        accion: 'reprogramado_cliente',
                        actor: 'cliente' as const,
                        detalle: `Reprogramado por la clienta de ${reserva.fecha} ${(reserva.horario || '').substring(0, 5)} a ${nuevaFecha} ${nuevoHorario} (pendiente de confirmación)`
                    }
                ]
            }

            const { error } = await supabase
                .from('reservas')
                .update({
                    fecha: nuevaFecha,
                    horario: nuevoHorario,
                    estado: nuevoEstadoDB,
                    reprogramado: true,
                    notificacion_enviada: false,
                    mp_preference_id: serializeReservaMeta(nuevoMeta)
                })
                .eq('id', reserva.id)

            if (error) {
                if (error.code === '23505') {
                    return NextResponse.json(
                        { error: 'Ese horario acaba de ser ocupado por otra reserva.' },
                        { status: 409 }
                    )
                }
                throw error
            }

            const syncedReprog = await sincronizarGiftCardPorEventoReserva({
                reservaId: reserva.id,
                giftCardId: meta.giftCardId,
                giftCardCodigo: meta.giftCardCodigo,
                evento: 'reprogramado',
                nuevaFecha,
                nuevoHorario
            })
            if (syncedReprog) await notificarCambioServidor('gift_card_actualizada')

            await notificarCambioServidor('reserva_actualizada')
            await notificarCambioServidor('reservas')
            revalidatePath('/admin/dashboard')

            return NextResponse.json({
                success: true,
                fecha: nuevaFecha,
                horario: nuevoHorario,
                estado: nuevoEstadoDB
            })
        }

        return NextResponse.json({ error: 'Acción no reconocida' }, { status: 400 })
    } catch {
        return NextResponse.json({ error: 'No se pudo procesar el cambio' }, { status: 500 })
    }
}
