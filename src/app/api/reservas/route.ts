import { NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/service'
import { requireAdminUser, extractClientIp } from '@/lib/auth-admin'
import { notificarCambioServidor } from '@/lib/realtime-server'
import { z } from 'zod'
import {
    getHoyArgentina,
    getPartesAhoraArgentina,
    getFinMesesSiguientesArgentina,
    formatearOpcionServicio,
    normalizarCelular,
    generarCodigoPublico,
    serializeReservaMeta,
    parseReservaMeta,
    esTurnoActivoEnGrilla,
    getEstadoEfectivo,
    ADICIONALES_CATALOGO,
    calcularTotalAdicionales,
    obtenerLabelsAdicionales,
    esFechaCalendarioValida
} from '@/lib/utils'
import {
    getConfigCompleta,
    autoConfirmarPendientesVencidos,
    calcularDisponibilidadParaFecha,
    obtenerGiftCardsEmitidas,
    vincularReservaAGiftCard,
    GiftCardEmitida
} from '@/lib/reservas-server'
import { crearPreferenciaMercadoPago } from '@/lib/payments/mercadopago'
import { checkRateLimit } from '@/lib/rate-limit'

const ReservaSchema = z.object({
    nombre: z.string().min(2, 'El nombre es requerido').max(60),
    celular: z.string().min(8, 'El número de WhatsApp debe tener al menos 8 dígitos').max(20),
    email: z.string().email('Email inválido').optional().or(z.literal('')),
    fecha_nacimiento: z
        .string()
        .refine(v => !v || esFechaCalendarioValida(v), 'Fecha de nacimiento inválida')
        .optional()
        .or(z.literal('')),
    servicio: z.string().min(1, 'El servicio es requerido'),
    adicionales: z.array(z.string()).optional(),
    fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida (YYYY-MM-DD)'),
    horario: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Horario inválido'),
    metodo_pago: z.enum(['mp', 'transferencia', 'local']).optional().default('local'),
    acepto_politica: z.boolean().optional(),
    tiene_voucher: z.boolean().optional(),
    detalle_voucher: z.string().max(200).optional(),
    gift_card_codigo: z.string().max(24).optional()
})

export async function POST(request: Request) {
    try {
        const ip = extractClientIp(request)

        if (!(await checkRateLimit('reservas-post', ip, 15, 10 * 60_000))) {
            return NextResponse.json(
                { error: 'Demasiados intentos seguidos. Por favor aguardá unos minutos.' },
                { status: 429 }
            )
        }

        const body = await request.json()
        const parsed = ReservaSchema.safeParse(body)
        if (!parsed.success) {
            return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 })
        }

        const {
            nombre,
            servicio,
            adicionales,
            fecha,
            horario,
            celular,
            email,
            fecha_nacimiento,
            metodo_pago,
            acepto_politica,
            tiene_voucher,
            detalle_voucher,
            gift_card_codigo
        } = parsed.data

        const adicionalesValidos = Array.isArray(adicionales)
            ? Array.from(new Set(adicionales)).filter(id =>
                  ADICIONALES_CATALOGO.some(a => a.id === id)
              )
            : []

        const cfg = await getConfigCompleta()
        const politicaCfg = cfg.cms?.reserva?.politica_reserva
        if (
            politicaCfg?.visible !== false &&
            politicaCfg?.requerir_aceptacion !== false &&
            acepto_politica !== true
        ) {
            return NextResponse.json(
                {
                    error: 'Debés leer y aceptar la Política de Reserva de Turnos y Seña antes de confirmar.'
                },
                { status: 400 }
            )
        }

        await autoConfirmarPendientesVencidos(cfg.minutos_autoconfirmacion)

        // 1. Validar ventana de fechas según meses habilitados por el dueño (en hora de Argentina)
        const hoyArg = getHoyArgentina()
        const maxFechaArg = getFinMesesSiguientesArgentina(cfg.meses_visibles_cliente)
        if (fecha < hoyArg) {
            return NextResponse.json(
                { error: 'No se puede reservar en una fecha pasada.' },
                { status: 400 }
            )
        }
        if (fecha > maxFechaArg) {
            return NextResponse.json(
                { error: `Solo se permiten reservas dentro de los ${cfg.meses_visibles_cliente} meses habilitados en el calendario.` },
                { status: 400 }
            )
        }

        const supabaseAdmin = createServiceClient()

        // 1b. Validación estricta de Gift Card si se proporcionó código (directo o dentro de detalle_voucher)
        const codigoGcMatch =
            (gift_card_codigo || '').trim().toUpperCase() ||
            ((detalle_voucher || '').match(/GC-[A-Z0-9]{4,12}/i)?.[0] || '').toUpperCase()
        let gcValidada: GiftCardEmitida | null = null

        if (codigoGcMatch) {
            const todasGc = await obtenerGiftCardsEmitidas()
            const gc = todasGc.find(c => (c.codigo || '').toUpperCase() === codigoGcMatch)
            if (!gc) {
                return NextResponse.json(
                    { error: `No encontramos una Gift Card con el código ${codigoGcMatch}. Verificá que esté bien escrito.` },
                    { status: 400 }
                )
            }
            if (gc.estado === 'pendiente_pago') {
                return NextResponse.json(
                    { error: 'Esta Gift Card todavía está pendiente de activación por el salón.' },
                    { status: 400 }
                )
            }
            if (gc.estado === 'canjeada') {
                return NextResponse.json(
                    { error: 'Esta Gift Card ya fue canjeada y utilizada.' },
                    { status: 409 }
                )
            }
            if (gc.valido_hasta && gc.valido_hasta < hoyArg) {
                return NextResponse.json(
                    { error: `Esta Gift Card venció el ${gc.valido_hasta.split('-').reverse().join('/')}.` },
                    { status: 400 }
                )
            }
            if (gc.valido_hasta && fecha > gc.valido_hasta) {
                return NextResponse.json(
                    {
                        error: `La fecha elegida supera la vigencia de tu Gift Card (válida hasta el ${gc.valido_hasta.split('-').reverse().join('/')}).`
                    },
                    { status: 400 }
                )
            }
            if (gc.reserva_id) {
                const { data: resvExistente } = await supabaseAdmin
                    .from('reservas')
                    .select('id, fecha, horario, estado, mp_preference_id')
                    .eq('id', gc.reserva_id)
                    .maybeSingle()
                if (resvExistente && esTurnoActivoEnGrilla(resvExistente)) {
                    return NextResponse.json(
                        {
                            error: `Esta Gift Card ya tiene un turno agendado para el ${resvExistente.fecha.split('-').reverse().join('/')} a las ${(resvExistente.horario || '').substring(0, 5)} hs.`
                        },
                        { status: 409 }
                    )
                }
            }
            gcValidada = gc
        }

        // 2. Validar que el servicio exista en la DB y obtener precio real (soporta paréntesis en el nombre)
        const nombreServicioPuro = servicio.replace(/\s*\(\$[\d.,]+\)\s*$/, '').trim()
        const { data: dbServicio, error: dbError } = await supabaseAdmin
            .from('servicios')
            .select('precio, nombre')
            .eq('nombre', nombreServicioPuro)
            .single()

        if (dbError || !dbServicio) {
            return NextResponse.json(
                { error: 'El servicio seleccionado no es válido.' },
                { status: 400 }
            )
        }

        // 3. Consultar reservas del día y verificar disponibilidad real (día laboral, feriados y colisión)
        const { data: reservasDelDia, error: errDia } = await supabaseAdmin
            .from('reservas')
            .select('id, horario, estado, mp_preference_id')
            .eq('fecha', fecha)

        if (errDia) throw errDia

        const disp = calcularDisponibilidadParaFecha(fecha, cfg, reservasDelDia ?? [])
        if (disp.cerrado) {
            return NextResponse.json(
                { error: `El día seleccionado no atiende (${disp.motivo || 'Cerrado'}).` },
                { status: 400 }
            )
        }

        const horarioNorm = horario.substring(0, 5)
        if (!disp.horariosBase.includes(horarioNorm)) {
            return NextResponse.json(
                { error: 'El horario seleccionado no forma parte de los turnos disponibles.' },
                { status: 400 }
            )
        }

        if (fecha === hoyArg) {
            const pNow = getPartesAhoraArgentina()
            const ahoraHHMM = `${String(pNow.hour).padStart(2, '0')}:${String(pNow.minute).padStart(2, '0')}`
            if (horarioNorm <= ahoraHHMM) {
                return NextResponse.json(
                    {
                        error: 'Ese horario ya pasó en el día de hoy. Por favor elegí un horario posterior u otra fecha.'
                    },
                    { status: 400 }
                )
            }
        }

        const yaOcupado = disp.ocupados.some(o => o.horario.substring(0, 5) === horarioNorm)
        if (yaOcupado) {
            return NextResponse.json(
                { error: 'Ese horario acaba de ser reservado por otra persona. Por favor elegí otro.' },
                { status: 409 }
            )
        }

        // 4. Control de reservas por clienta:
        // Permite agendar libremente en diferentes fechas.
        // En una misma fecha se permite un máximo de 2 turnos activos por clienta (ej: manos + pies o bloques continuos).
        const celNorm = normalizarCelular(celular)
        if (celNorm.length >= 8) {
            const { data: reservasMismoDia } = await supabaseAdmin
                .from('reservas')
                .select('id, fecha, horario, celular, estado, mp_preference_id')
                .eq('fecha', fecha)

            const turnosActivosMismoDia = (reservasMismoDia || []).filter(r => {
                if (!esTurnoActivoEnGrilla(r)) return false
                return normalizarCelular(r.celular) === celNorm
            })

            if (turnosActivosMismoDia.length >= 2) {
                const fechaLatam = fecha.split('-').reverse().join('/')
                return NextResponse.json(
                    {
                        error: `Ya tenés ${turnosActivosMismoDia.length} turnos agendados para el ${fechaLatam}. Si necesitás coordinar turnos adicionales o un servicio especial en este mismo día, por favor comunicate por WhatsApp.`
                    },
                    { status: 409 }
                )
            }
        }

        // 5. Preparar metadata con código único de seguimiento y auditoría
        const nowIso = new Date().toISOString()
        const codigoPublico = generarCodigoPublico()
        const extraAdic = calcularTotalAdicionales(adicionalesValidos)
        const precioServicioNum =
            typeof dbServicio.precio === 'number'
                ? dbServicio.precio
                : parseInt(String(dbServicio.precio ?? '').replace(/\D/g, ''), 10) || 0
        if (!Number.isFinite(precioServicioNum) || precioServicioNum <= 0) {
            return NextResponse.json(
                { error: 'El precio del servicio seleccionado no es válido.' },
                { status: 400 }
            )
        }
        const totalBruto = precioServicioNum + extraAdic
        const montoSena = Math.round(totalBruto * 0.5)

        let initPoint: string | null = null
        let mpPreferenceId: string | undefined = undefined

        const usaVoucher = Boolean(tiene_voucher || gcValidada)
        // 6. Interruptor de cobro de seña (50%) — nunca cobrar MP si presenta Voucher/Gift Card
        if (cfg.pagos_habilitados && !usaVoucher && metodo_pago === 'mp') {
            const origin =
                process.env.NEXT_PUBLIC_APP_URL ||
                process.env.NEXT_PUBLIC_SITE_URL ||
                request.headers.get('origin') ||
                'http://localhost:3000'
            const mp = await crearPreferenciaMercadoPago({
                tituloServicio: nombreServicioPuro,
                montoSena,
                origin,
                externalReference: codigoPublico
            })
            mpPreferenceId = mp.preferenceId
            initPoint = mp.initPoint
        }

        const labelsAdic = obtenerLabelsAdicionales(adicionalesValidos)
        const sufijoPolitica = acepto_politica ? ' • Política de Reserva y Seña aceptada' : ''
        const adicionalesIncluidosGc = gcValidada?.adicionales || []
        const adicionalesExtraFueraGc = gcValidada
            ? adicionalesValidos.filter(id => !adicionalesIncluidosGc.includes(id))
            : []
        const labelsExtraFueraGc = obtenerLabelsAdicionales(adicionalesExtraFueraGc)
        const montoExtrasFueraGc = calcularTotalAdicionales(adicionalesExtraFueraGc)
        const montoCubiertoPorGc = Math.max(0, totalBruto - montoExtrasFueraGc)

        const notaVoucher = gcValidada
            ? `🎁 Gift Card ${gcValidada.codigo} (${gcValidada.servicio})${
                  labelsExtraFueraGc.length > 0
                      ? ` • Extras fuera del regalo a abonar en salón ($${montoExtrasFueraGc.toLocaleString('es-AR')}): ${labelsExtraFueraGc.join(', ')}`
                      : ''
              }${detalle_voucher?.trim() && !detalle_voucher.toUpperCase().includes(gcValidada.codigo) ? ` • ${detalle_voucher.trim()}` : ''}`
            : tiene_voucher
              ? `🎁 Gift Card / Voucher${detalle_voucher?.trim() ? `: ${detalle_voucher.trim()}` : ''}`
              : undefined

        const gcYaCobrada = Boolean(gcValidada?.pagado && !gcValidada?.cobro_pendiente_eleccion)
        const gcCubiertaConExtrasPendientes = gcYaCobrada && montoExtrasFueraGc > 0
        const metaPayload = serializeReservaMeta({
            v: 1,
            codigo: codigoPublico,
            createdAt: nowIso,
            ...(acepto_politica
                ? { politicaAceptada: true, politicaAceptadaEn: nowIso }
                : {}),
            ...(adicionalesValidos.length > 0
                ? { adicionalesSeleccionados: adicionalesValidos }
                : {}),
            ...(gcValidada
                ? {
                      giftCardId: gcValidada.id,
                      giftCardCodigo: gcValidada.codigo,
                      ...(adicionalesExtraFueraGc.length > 0
                          ? {
                                adicionalesExtrasGc: adicionalesExtraFueraGc,
                                montoExtrasFueraGc
                            }
                          : {}),
                      ...(gcCubiertaConExtrasPendientes
                          ? {
                                pagoSena: {
                                    monto: montoCubiertoPorGc,
                                    metodo: 'voucher',
                                    fecha: nowIso
                                }
                            }
                          : {}),
                      ...(gcYaCobrada && !gcCubiertaConExtrasPendientes
                          ? { descuentoMotivo: 'Voucher / Gift Card 🎁' }
                          : {})
                  }
                : {}),
            ...(notaVoucher ? { notasTurno: notaVoucher } : {}),
            ...(mpPreferenceId ? { mpPreferenceId } : {}),
            historial: [
                {
                    fecha: nowIso,
                    accion: 'creado',
                    actor: 'cliente',
                    detalle:
                        (labelsAdic.length > 0
                            ? `Reserva creada desde la web con adicionales: ${labelsAdic.join(', ')}`
                            : 'Reserva creada desde la web en estado PENDIENTE') +
                        (notaVoucher ? ` • ${notaVoucher}` : '') +
                        sufijoPolitica
                }
            ]
        })

        // Re-verificación inmediata antes del insert para minimizar ventana de carrera
        const { data: checkColision } = await supabaseAdmin
            .from('reservas')
            .select('id, estado, mp_preference_id')
            .eq('fecha', fecha)
            .in('horario', [horarioNorm, `${horarioNorm}:00`])

        if ((checkColision || []).some(r => esTurnoActivoEnGrilla(r))) {
            return NextResponse.json(
                { error: 'Ese horario acaba de ser tomado. Por favor seleccioná otro.' },
                { status: 409 }
            )
        }

        const servicioCanonico = formatearOpcionServicio(dbServicio.nombre, precioServicioNum)
        const insertPayload = {
            nombre: nombre.trim(),
            servicio: servicioCanonico,
            fecha,
            horario: horarioNorm,
            celular: celular.trim(),
            ...(fecha_nacimiento ? { fecha_nacimiento } : {}),
            ...(email ? { email: email.trim() } : {}),
            estado: 'pendiente',
            metodo_pago: usaVoucher ? 'voucher' : cfg.pagos_habilitados ? metodo_pago : null,
            monto_sena: gcCubiertaConExtrasPendientes
                ? montoCubiertoPorGc
                : cfg.pagos_habilitados && !usaVoucher
                  ? montoSena
                  : 0,
            mp_preference_id: metaPayload,
            codigo_seguimiento: codigoPublico,
            ...(mpPreferenceId ? { mp_preference_id_raw: mpPreferenceId } : {}),
            estado_pago: gcCubiertaConExtrasPendientes
                ? 'pagado_sena'
                : gcYaCobrada
                  ? 'pagado_total'
                  : 'pendiente'
        }

        const { data: inserted, error: insertError } = await supabaseAdmin
            .from('reservas')
            .insert([insertPayload])
            .select('id')
            .single()

        if (insertError || !inserted) {
            if (insertError?.code === '23505') {
                return NextResponse.json(
                    { error: 'Ese horario acaba de ser tomado. Por favor seleccioná otro.' },
                    { status: 409 }
                )
            }
            console.error('Insert reserva error:', insertError)
            return NextResponse.json(
                { error: 'No se pudo registrar el turno. Intentá nuevamente.' },
                { status: 500 }
            )
        }

        if (gcValidada) {
            await vincularReservaAGiftCard({
                giftCardId: gcValidada.id,
                giftCardCodigo: gcValidada.codigo,
                reservaId: inserted.id,
                reservaCodigo: codigoPublico,
                fecha,
                horario: horarioNorm,
                servicioElegido: nombreServicioPuro,
                precioServicio: precioServicioNum,
                celularDestino: celular.trim()
            })
            await notificarCambioServidor('gift_card_actualizada')
        }

        // Notificar en tiempo real (con await para no ser abortado en Vercel Serverless)
        await notificarCambioServidor('reserva_nueva')

        return NextResponse.json({
            success: true,
            id: inserted.id,
            codigo: codigoPublico,
            estado: 'pendiente',
            minutosConfirmacion: cfg.minutos_autoconfirmacion,
            ...(initPoint ? { initPoint } : {}),
            ...(cfg.pagos_habilitados ? { montoSena } : {})
        })
    } catch (e: unknown) {
        console.error('POST /api/reservas error:', e)
        return NextResponse.json(
            { error: 'Ocurrió un error al procesar la solicitud.' },
            { status: 500 }
        )
    }
}

export async function GET(request: Request) {
    const { searchParams } = new URL(request.url)
    const dateStr = searchParams.get('date')

    const cfg = await getConfigCompleta()
    await autoConfirmarPendientesVencidos(cfg.minutos_autoconfirmacion)

    const supabaseAdmin = createServiceClient()

    if (dateStr) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
            return NextResponse.json({ error: 'Formato de fecha inválido' }, { status: 400 })
        }
        const { data, error } = await supabaseAdmin
            .from('reservas')
            .select('id, horario, estado, mp_preference_id')
            .eq('fecha', dateStr)

        if (error) {
            return NextResponse.json({ error: 'Error al consultar' }, { status: 500 })
        }
        const disp = calcularDisponibilidadParaFecha(dateStr, cfg, data ?? [])
        return NextResponse.json({ ocupados: disp.ocupados })
    }

    // Listado completo de reservas: EXCLUSIVO para administradores autorizados (Dueña / Soporte Técnico)
    const { authorized } = await requireAdminUser()
    if (!authorized) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const desde = searchParams.get('desde')
    let query = supabaseAdmin.from('reservas').select('*')
    if (desde && /^\d{4}-\d{2}-\d{2}$/.test(desde)) {
        query = query.gte('fecha', desde)
    }

    const { data, error } = await query
        .order('fecha', { ascending: true })
        .order('horario', { ascending: true })

    if (error) return NextResponse.json({ error: 'Error al obtener reservas' }, { status: 500 })
    return NextResponse.json({
        reservas: (data || []).map(r => ({
            ...r,
            estadoEfectivo: getEstadoEfectivo(r)
        }))
    })
}
