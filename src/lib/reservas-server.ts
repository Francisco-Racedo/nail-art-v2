import { createServiceClient } from '@/lib/supabase/service'
import {
    generarHorariosDisponibles,
    generarHorariosBaseParaFecha,
    getHorariosDelDia,
    mergeHorarioSemanal,
    DEFAULT_HORARIO_SEMANAL,
    HorarioSemanal,
    getAhoraArgentina,
    getHoyArgentina,
    getPartesAhoraArgentina,
    getEstadoEfectivo,
    esTurnoActivoEnGrilla,
    parseReservaMeta,
    serializeReservaMeta,
    normalizarCelular,
    calcularDesgloseReserva,
    formatMetodoPagoLabel,
    obtenerLabelsAdicionales
} from '@/lib/utils'
import { isPagosHabilitadosEnv } from '@/lib/payments/mercadopago'
import { CMSContenido, DEFAULT_CMS_CONTENIDO, mergeCMSContenido } from '@/lib/cms-types'
import {
    PlantillasWhatsAppMap,
    mergePlantillasWhatsApp
} from '@/lib/whatsapp-templates'
import { notificarCambioServidor } from '@/lib/realtime-server'
import {
    PlanillaSaludCliente,
    ResumenSaludCliente,
    calcularResumenSalud
} from '@/lib/ficha-salud'

export interface JornadaEspecial {
    fecha: string // YYYY-MM-DD
    tipo: 'cerrado' | 'reducido'
    horarios?: string[] // ej. ['08:30', '10:00']
    motivo?: string
}

export interface ConfigCompleta {
    id?: number
    hora_inicio: string
    hora_fin: string
    intervalo_minutos: number
    nombre_negocio: string
    whatsapp_numero: string
    pagos_habilitados: boolean
    minutos_autoconfirmacion: number
    meses_visibles_cliente: number
    jornadas_especiales: JornadaEspecial[]
    fechas_nocturno_habilitado: string[]
    horario_semanal: HorarioSemanal
    cms: CMSContenido
    plantillas_whatsapp?: PlantillasWhatsAppMap
}

export const DEFAULT_CONFIG_COMPLETA: ConfigCompleta = {
    hora_inicio: '08:30',
    hora_fin: '20:00',
    intervalo_minutos: 90,
    nombre_negocio: 'Pintaditas Nails',
    whatsapp_numero: '5493813013850',
    pagos_habilitados: false,
    minutos_autoconfirmacion: 10,
    meses_visibles_cliente: 3,
    jornadas_especiales: [],
    fechas_nocturno_habilitado: [],
    horario_semanal: DEFAULT_HORARIO_SEMANAL,
    cms: DEFAULT_CMS_CONTENIDO
}

// Feriados nacionales de Argentina (precargados como referencia para el calendario)
export const FERIADOS_ARGENTINA: Record<string, string> = {
    '2026-01-01': 'Año Nuevo',
    '2026-02-16': 'Carnaval',
    '2026-02-17': 'Carnaval',
    '2026-03-24': 'Día de la Memoria',
    '2026-04-02': 'Malvinas',
    '2026-04-03': 'Viernes Santo',
    '2026-05-01': 'Día del Trabajador',
    '2026-05-25': 'Revolución de Mayo',
    '2026-06-20': 'Paso a la Inmortalidad de Belgrano',
    '2026-07-09': 'Día de la Independencia',
    '2026-08-17': 'Paso a la Inmortalidad de San Martín',
    '2026-10-12': 'Diversidad Cultural',
    '2026-11-20': 'Día de la Soberanía Nacional',
    '2026-11-23': 'Feriado puente turístico',
    '2026-12-08': 'Inmaculada Concepción',
    '2026-12-25': 'Navidad',
    '2027-01-01': 'Año Nuevo',
    '2027-02-08': 'Carnaval',
    '2027-02-09': 'Carnaval',
    '2027-03-24': 'Día de la Memoria',
    '2027-03-26': 'Viernes Santo',
    '2027-04-02': 'Día de Malvinas',
    '2027-05-01': 'Día del Trabajador',
    '2027-05-25': 'Revolución de Mayo',
    '2027-06-20': 'Paso a la Inmortalidad de Belgrano',
    '2027-07-09': 'Día de la Independencia',
    '2027-08-16': 'Paso a la Inmortalidad de San Martín',
    '2027-10-11': 'Diversidad Cultural',
    '2027-11-22': 'Soberanía Nacional',
    '2027-12-08': 'Inmaculada Concepción',
    '2027-12-25': 'Navidad'
}

export async function getConfigCompleta(): Promise<ConfigCompleta> {
    try {
        const supabase = createServiceClient()
        const [cfgRes, kvRes] = await Promise.all([
            supabase.from('config').select('*').limit(1).single(),
            supabase.from('configuracion').select('clave, valor')
        ])

        const base = cfgRes.data || {}
        const kvMap = new Map<string, string>()
        for (const row of kvRes.data || []) {
            kvMap.set(row.clave, row.valor)
        }

        let jornadas: JornadaEspecial[] = []
        const rawJornadas = kvMap.get('jornadas_especiales')
        if (rawJornadas) {
            try {
                const parsed = JSON.parse(rawJornadas)
                if (Array.isArray(parsed)) jornadas = parsed
            } catch {}
        }

        let fechasNocturno: string[] = []
        const rawNocturno = kvMap.get('fechas_nocturno_habilitado')
        if (rawNocturno) {
            try {
                const parsed = JSON.parse(rawNocturno)
                if (Array.isArray(parsed)) fechasNocturno = parsed
            } catch {}
        }

        const pagosKv = kvMap.get('pagos_habilitados')
        const pagosHabilitados =
            pagosKv !== undefined ? pagosKv === 'true' : isPagosHabilitadosEnv()

        const minAuto = parseInt(kvMap.get('minutos_autoconfirmacion') || '10', 10)
        const mesesVisibles = parseInt(kvMap.get('meses_visibles_cliente') || '3', 10)
        const horarioSemanal = mergeHorarioSemanal(kvMap.get('horario_semanal'))
        const cms = mergeCMSContenido(kvMap.get('cms_contenido'))
        const plantillasWhatsapp = mergePlantillasWhatsApp(kvMap.get('plantillas_whatsapp'))

        return {
            id: base.id ?? 1,
            hora_inicio: kvMap.get('hora_inicio') || base.hora_inicio || DEFAULT_CONFIG_COMPLETA.hora_inicio,
            hora_fin: kvMap.get('hora_fin') || base.hora_fin || DEFAULT_CONFIG_COMPLETA.hora_fin,
            intervalo_minutos:
                Number(kvMap.get('intervalo_minutos') || base.intervalo_minutos) ||
                DEFAULT_CONFIG_COMPLETA.intervalo_minutos,
            nombre_negocio:
                kvMap.get('nombre_negocio') ||
                base.nombre_negocio ||
                DEFAULT_CONFIG_COMPLETA.nombre_negocio,
            whatsapp_numero:
                kvMap.get('whatsapp_numero') ||
                base.whatsapp_numero ||
                DEFAULT_CONFIG_COMPLETA.whatsapp_numero,
            pagos_habilitados: pagosHabilitados,
            minutos_autoconfirmacion: isNaN(minAuto) ? 10 : minAuto,
            meses_visibles_cliente: isNaN(mesesVisibles) ? 3 : Math.max(1, Math.min(12, mesesVisibles)),
            jornadas_especiales: jornadas,
            fechas_nocturno_habilitado: fechasNocturno,
            horario_semanal: horarioSemanal,
            cms,
            plantillas_whatsapp: plantillasWhatsapp
        }
    } catch {
        return DEFAULT_CONFIG_COMPLETA
    }
}

export async function guardarKvConfig(entries: { clave: string; valor: string }[]) {
    const supabase = createServiceClient()
    const { error } = await supabase
        .from('configuracion')
        .upsert(entries, { onConflict: 'clave' })
    if (error) throw error
}

let lastAutoConfirmTimestamp = 0

/**
 * Auto-confirma cualquier turno en estado 'pendiente' que haya superado la ventana máxima
 * de confirmación (por defecto 10 minutos).
 * Optimizado con un throttle en memoria (máximo 1 ejecución cada 60s) para evitar consultas redundantes a la BD.
 */
export async function autoConfirmarPendientesVencidos(
    minutosMax = 10,
    forzarSinThrottle = false
): Promise<number> {
    try {
        const nowMs = Date.now()
        if (!forzarSinThrottle && nowMs - lastAutoConfirmTimestamp < 60_000) {
            return 0
        }
        lastAutoConfirmTimestamp = nowMs

        const supabase = createServiceClient()
        const hoy = getHoyArgentina()
        const { data: pendientes, error } = await supabase
            .from('reservas')
            .select('id, estado, mp_preference_id, fecha')
            .eq('estado', 'pendiente')
            .gte('fecha', hoy)

        if (error || !pendientes || pendientes.length === 0) return 0

        const limitMs = Math.max(0, minutosMax) * 60 * 1000
        let confirmadosCount = 0

        for (const r of pendientes) {
            const efectivo = getEstadoEfectivo(r)
            if (efectivo !== 'pendiente') continue

            const meta = parseReservaMeta(r.mp_preference_id, r.id)
            // Solo auto-confirmamos turnos que tengan timestamp real de creación en su metadata
            if (!meta.createdAt || meta.createdAt.startsWith('1970-')) continue

            const createdMs = new Date(meta.createdAt).getTime()
            if (isNaN(createdMs)) continue

            if (nowMs - createdMs >= limitMs) {
                const nowIso = new Date().toISOString()
                const nuevoMeta = {
                    ...meta,
                    confirmadoEn: nowIso,
                    confirmadoPor: 'auto' as const,
                    historial: [
                        ...(meta.historial || []),
                        {
                            fecha: nowIso,
                            accion: 'confirmado_automatico',
                            actor: 'auto' as const,
                            detalle: `Confirmado automáticamente tras ${minutosMax} min`
                        }
                    ]
                }

                const { error: updErr } = await supabase
                    .from('reservas')
                    .update({
                        estado: 'confirmado',
                        mp_preference_id: serializeReservaMeta(nuevoMeta)
                    })
                    .eq('id', r.id)

                if (!updErr) confirmadosCount++
            }
        }

        if (confirmadosCount > 0) {
            await notificarCambioServidor('reserva_actualizada')
        }

        return confirmadosCount
    } catch {
        return 0
    }
}

export interface DisponibilidadDia {
    fecha: string
    cerrado: boolean
    esFeriado: boolean
    motivo?: string
    horariosBase: string[]
    ocupados: { horario: string; estado: string }[]
    libresCount: number
    totalSlots: number
    semaforo: 'cerrado' | 'completo' | 'pocos' | 'disponible'
}

export function calcularDisponibilidadParaFecha(
    fecha: string,
    cfg: ConfigCompleta,
    reservasDelDia: { id?: number; horario: string; estado?: string | null; mp_preference_id?: string | null }[]
): DisponibilidadDia {
    const jornada = cfg.jornadas_especiales?.find(j => j.fecha === fecha)
    const feriadoNombre = FERIADOS_ARGENTINA[fecha]
    const resultadoDia = getHorariosDelDia(fecha, cfg)

    if (resultadoDia.cerrado) {
        const ocupadosCerrado: { horario: string; estado: string }[] = []
        const seen = new Set<string>()
        for (const r of reservasDelDia) {
            if (!esTurnoActivoEnGrilla(r)) continue
            const hNorm = (r.horario || '').replace(/^~/, '').split('#')[0].substring(0, 5)
            if (hNorm && !seen.has(hNorm)) {
                seen.add(hNorm)
                ocupadosCerrado.push({ horario: hNorm, estado: getEstadoEfectivo(r) })
            }
        }
        return {
            fecha,
            cerrado: true,
            esFeriado: !!feriadoNombre,
            motivo: resultadoDia.motivo || feriadoNombre || 'Cerrado',
            horariosBase: [],
            ocupados: ocupadosCerrado,
            libresCount: 0,
            totalSlots: 0,
            semaforo: 'cerrado'
        }
    }

    const horariosDelDia = resultadoDia.horarios

    const ocupadosMap = new Map<string, string>()

    for (const r of reservasDelDia) {
        if (!esTurnoActivoEnGrilla(r)) continue
        const hNorm = (r.horario || '').replace(/^~/, '').split('#')[0].substring(0, 5)
        const efectivo = getEstadoEfectivo(r)
        ocupadosMap.set(hNorm, efectivo)

        const meta = parseReservaMeta(r.mp_preference_id, r.id)
        if (meta.ocupaBloqueSiguiente) {
            const idx = horariosDelDia.indexOf(hNorm)
            if (idx >= 0 && idx + 1 < horariosDelDia.length) {
                const sig = horariosDelDia[idx + 1]
                if (!ocupadosMap.has(sig)) {
                    ocupadosMap.set(sig, efectivo)
                }
            }
        }
    }

    // Marcar horarios ya transcurridos en el día de hoy (Hora Argentina) para impedir reservas pasadas
    if (fecha === getHoyArgentina()) {
        const pNow = getPartesAhoraArgentina()
        const ahoraHHMM = `${String(pNow.hour).padStart(2, '0')}:${String(pNow.minute).padStart(2, '0')}`
        for (const h of horariosDelDia) {
            if (h <= ahoraHHMM && !ocupadosMap.has(h)) {
                ocupadosMap.set(h, 'pasado')
            }
        }
    }

    const ocupados = Array.from(ocupadosMap.entries()).map(([horario, estado]) => ({
        horario,
        estado
    }))

    const libresCount = horariosDelDia.filter(h => !ocupadosMap.has(h)).length
    const totalSlots = horariosDelDia.length

    let semaforo: DisponibilidadDia['semaforo'] = 'disponible'
    if (totalSlots === 0) {
        semaforo = 'cerrado'
    } else if (libresCount === 0) {
        semaforo = 'completo'
    } else if (libresCount === 1 || (totalSlots >= 5 && libresCount <= 2)) {
        semaforo = 'pocos'
    }

    return {
        fecha,
        cerrado: false,
        esFeriado: !!feriadoNombre,
        motivo: jornada?.motivo || feriadoNombre,
        horariosBase: horariosDelDia,
        ocupados,
        libresCount,
        totalSlots,
        semaforo
    }
}

export async function obtenerDisponibilidadRango(
    desde: string,
    hasta: string
): Promise<{ config: ConfigCompleta; dias: Record<string, DisponibilidadDia> }> {
    const cfg = await getConfigCompleta()
    await autoConfirmarPendientesVencidos(cfg.minutos_autoconfirmacion)

    const supabase = createServiceClient()
    const { data: reservas } = await supabase
        .from('reservas')
        .select('id, fecha, horario, estado, mp_preference_id')
        .gte('fecha', desde)
        .lte('fecha', hasta)

    const porFecha = new Map<string, typeof reservas>()
    for (const r of reservas || []) {
        const list = porFecha.get(r.fecha) || []
        list.push(r)
        porFecha.set(r.fecha, list)
    }

    const dias: Record<string, DisponibilidadDia> = {}
    const [y1, m1, d1] = desde.split('-').map(Number)
    const [y2, m2, d2] = hasta.split('-').map(Number)
    const cur = new Date(y1, m1 - 1, d1)
    const end = new Date(y2, m2 - 1, d2)

    let guard = 0
    while (cur <= end && guard < 400) {
        guard++
        const fStr = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}-${String(cur.getDate()).padStart(2, '0')}`
        dias[fStr] = calcularDisponibilidadParaFecha(fStr, cfg, porFecha.get(fStr) || [])
        cur.setDate(cur.getDate() + 1)
    }

    return { config: cfg, dias }
}

export type EtiquetaCliente = 'vip' | 'frecuente' | 'nueva' | 'atencion'

export function calcularEtiquetaAutomatica(
    completados: number,
    ausencias: number
): EtiquetaCliente {
    if (ausencias >= 2) return 'atencion'
    if (completados >= 5) return 'vip'
    if (completados >= 2) return 'frecuente'
    return 'nueva'
}

export interface FichaCRMManual {
    key: string
    nombre: string
    celular: string
    email?: string
    fecha_nacimiento?: string
    notas_tecnicas?: string
    etiqueta?: EtiquetaCliente | 'auto'
    dias_recordatorio_service?: number
    oculto?: boolean
}

export interface TurnoHistorialCliente {
    id: number
    fecha: string
    horario: string
    servicio: string
    estado: string
    descuento_aplicado: number
    descuentoMotivo?: string
    precioBase: number
    precioBaseServicio: number
    adicionalesLabels: string[]
    montoAdicionales: number
    precioFinal: number
    metodoPago?: string
    metodoPagoLabel?: string
    estadoPago?: string
    montoAbonado: number
    saldoRestante: number
    notasTurno?: string
    codigo?: string
    reprogramado?: boolean
    ocupaBloqueSiguiente?: boolean
    politicaAceptada?: boolean
    politicaAceptadaEn?: string
}

export interface GiftCardClienteResumen {
    id: string
    codigo: string
    rol: 'compradora' | 'agasajada'
    servicio: string
    adicionales_labels?: string[]
    monto: number
    estado: 'pendiente_pago' | 'activa' | 'canjeada'
    metodo_pago: string
    valido_hasta: string
    creado_en: string
    para_nombre: string
    de_parte_de?: string
}

export interface ResumenCliente {
    key: string
    celularNorm: string
    celularDisplay: string
    nombre: string
    email?: string
    fecha_nacimiento?: string
    notas_tecnicas?: string
    etiqueta?: EtiquetaCliente
    etiquetaManual?: boolean
    dias_recordatorio_service: number
    totalTurnos: number
    completados: number
    ausencias: number
    cancelados: number
    totalInvertido: number
    ultimoTurno?: string
    diasDesdeUltimoTurno: number | null
    proximoTurno?: {
        id: number
        fecha: string
        horario: string
        servicio: string
        estado: string
    }
    esCumpleHoy: boolean
    esCumpleSemana: boolean
    esCumpleMes: boolean
    necesitaService: boolean
    reservaIds: number[]
    turnos: TurnoHistorialCliente[]
    giftCards?: GiftCardClienteResumen[]
    planillaSalud?: PlanillaSaludCliente
    resumenSalud?: ResumenSaludCliente
}

const parsePrecioServicio = (servicioStr?: string | null): number => {
    if (!servicioStr) return 0
    const m = servicioStr.match(/\$([\d.,]+)/)
    return m ? parseInt(m[1].replace(/[.,]/g, ''), 10) || 0 : 0
}

export function checkCumpleEnSemana(fn?: string | null): boolean {
    if (!fn || fn.length < 10) return false
    const [, mStr, dStr] = fn.substring(0, 10).split('-')
    const m = parseInt(mStr, 10)
    const d = parseInt(dStr, 10)
    if (!m || !d) return false

    const ahora = getAhoraArgentina()
    ahora.setHours(0, 0, 0, 0)
    const cumpleEsteAnio = new Date(ahora.getFullYear(), m - 1, d)
    const diffDays = Math.abs((cumpleEsteAnio.getTime() - ahora.getTime()) / (1000 * 60 * 60 * 24))
    return diffDays <= 7
}

export function checkCumpleEnMes(fn?: string | null): boolean {
    if (!fn || fn.length < 10) return false
    const [, mStr] = fn.substring(0, 10).split('-')
    const m = parseInt(mStr, 10)
    if (!m) return false
    const ahora = getAhoraArgentina()
    return ahora.getMonth() + 1 === m
}

export function checkCumpleHoy(fn?: string | null): boolean {
    if (!fn || fn.length < 10) return false
    const [, mStr, dStr] = fn.substring(0, 10).split('-')
    const m = parseInt(mStr, 10)
    const d = parseInt(dStr, 10)
    const ahora = getAhoraArgentina()
    return ahora.getMonth() + 1 === m && ahora.getDate() === d
}

export async function obtenerFichasCRM(): Promise<Record<string, FichaCRMManual>> {
    try {
        const supabase = createServiceClient()
        const { data } = await supabase
            .from('configuracion')
            .select('valor')
            .eq('clave', 'clientes_crm')
            .single()
        if (data?.valor) {
            const parsed = JSON.parse(data.valor)
            if (parsed && typeof parsed === 'object') return parsed
        }
    } catch {}
    return {}
}

export async function obtenerPlanillasSalud(): Promise<Record<string, PlanillaSaludCliente>> {
    try {
        const supabase = createServiceClient()
        const { data } = await supabase
            .from('configuracion')
            .select('valor')
            .eq('clave', 'clientes_salud')
            .single()
        if (data?.valor) {
            const parsed = JSON.parse(data.valor)
            if (parsed && typeof parsed === 'object') return parsed
        }
    } catch {}
    return {}
}

export async function guardarPlanillasSalud(
    planillas: Record<string, PlanillaSaludCliente>
): Promise<void> {
    await guardarKvConfig([{ clave: 'clientes_salud', valor: JSON.stringify(planillas) }])
}

/**
 * Actualiza una única entrada en `clientes_salud` usando bloqueo atómico FOR UPDATE (RPC kv_merge_json_key),
 * eliminando condiciones de carrera Lost Update entre escrituras concurrentes.
 */
export async function guardarPlanillaSaludAtomica(
    key: string,
    planilla: PlanillaSaludCliente
): Promise<void> {
    const supabase = createServiceClient()
    const { error } = await supabase.rpc('kv_merge_json_key', {
        p_clave: 'clientes_salud',
        p_entry_key: key,
        p_entry_value: planilla
    })
    if (error) {
        console.error('Fallback guardarPlanillaSaludAtomica:', error.message)
        const actuales = await obtenerPlanillasSalud()
        actuales[key] = planilla
        await guardarPlanillasSalud(actuales)
    }
}

/**
 * Actualiza una única ficha CRM en `clientes_crm` con bloqueo atómico FOR UPDATE.
 */
export async function guardarFichaCRMAtomica(
    key: string,
    ficha: FichaCRMManual
): Promise<void> {
    const supabase = createServiceClient()
    const { error } = await supabase.rpc('kv_merge_json_key', {
        p_clave: 'clientes_crm',
        p_entry_key: key,
        p_entry_value: ficha
    })
    if (error) {
        console.error('Fallback guardarFichaCRMAtomica:', error.message)
        const actuales = await obtenerFichasCRM()
        actuales[key] = ficha
        await guardarKvConfig([{ clave: 'clientes_crm', valor: JSON.stringify(actuales) }])
    }
}

export interface GiftCardEmitida {
    id: string
    codigo: string
    para_nombre: string
    de_parte_de?: string
    celular_comprador?: string
    celular_destino?: string
    servicio: string
    adicionales?: string[]
    adicionales_labels?: string[]
    monto: number
    metodo_pago: 'local' | 'transferencia' | 'mp'
    valido_hasta: string
    creado_en: string
    cobrado_en?: string
    pagado?: boolean
    cobro_pendiente_eleccion?: boolean
    regalo_enviado?: boolean
    regalo_enviado_en?: string
    info_comprador_enviada?: boolean
    info_comprador_enviada_en?: string
    estado: 'pendiente_pago' | 'activa' | 'canjeada'
    canjeada_en?: string
    origen?: 'web' | 'admin'
    reserva_id?: number
    reserva_codigo?: string
    fecha_turno?: string
    horario_turno?: string
}

export async function obtenerGiftCardsEmitidas(): Promise<GiftCardEmitida[]> {
    try {
        const supabase = createServiceClient()
        const { data } = await supabase
            .from('configuracion')
            .select('valor')
            .eq('clave', 'gift_cards_emitidas')
            .single()
        if (data?.valor) {
            const parsed = JSON.parse(data.valor)
            if (Array.isArray(parsed)) return parsed
        }
    } catch {}
    return []
}

export async function guardarGiftCardsEmitidas(
    cards: GiftCardEmitida[]
): Promise<void> {
    await guardarKvConfig([
        { clave: 'gift_cards_emitidas', valor: JSON.stringify(cards) }
    ])
}

/**
 * Vincula una reserva agendada a una Gift Card activa.
 * Mantiene la Gift Card en estado 'activa' (con reserva_id) hasta que el turno se marque 'completado'.
 * Si era "Servicio de Manicuría a Elección" y aún no se informó al comprador, guarda el servicio elegido y su precio.
 */
export async function vincularReservaAGiftCard(params: {
    giftCardId?: string
    giftCardCodigo?: string
    reservaId: number
    reservaCodigo: string
    fecha: string
    horario: string
    servicioElegido?: string
    precioServicio?: number
    celularDestino?: string
}): Promise<GiftCardEmitida | null> {
    const cards = await obtenerGiftCardsEmitidas()
    const codigoUpper = params.giftCardCodigo?.trim().toUpperCase()
    const idx = cards.findIndex(
        c =>
            (params.giftCardId && c.id === params.giftCardId) ||
            (codigoUpper && (c.codigo || '').toUpperCase() === codigoUpper)
    )
    if (idx < 0) return null

    const actual = cards[idx]
    const esEleccion = (actual.servicio || '').toLowerCase().includes('elecci')
    const puedeActualizarServicio =
        esEleccion &&
        !actual.info_comprador_enviada &&
        Boolean(params.servicioElegido?.trim())

    const actualizada: GiftCardEmitida = {
        ...actual,
        reserva_id: params.reservaId,
        reserva_codigo: params.reservaCodigo,
        fecha_turno: params.fecha,
        horario_turno: params.horario.substring(0, 5),
        ...(params.celularDestino && !actual.celular_destino
            ? { celular_destino: params.celularDestino.replace(/\D/g, '') }
            : {}),
        ...(puedeActualizarServicio
            ? {
                  servicio: params.servicioElegido!.trim(),
                  ...(Number(params.precioServicio) > 0 && Number(actual.monto || 0) === 0
                      ? { monto: Math.round(Number(params.precioServicio)) }
                      : {})
              }
            : {})
    }

    cards[idx] = actualizada
    await guardarGiftCardsEmitidas(cards)
    return actualizada
}

/**
 * Sincroniza una Gift Card ante eventos del turno vinculado:
 * - 'completado': marca la Gift Card como 'canjeada'
 * - 'cancelado' | 'rechazado' | 'ausente': libera el turno para que la agasajada pueda reprogramar según disponibilidad
 * - 'reprogramado': actualiza fecha_turno y horario_turno
 */
export async function sincronizarGiftCardPorEventoReserva(params: {
    reservaId: number
    giftCardId?: string
    giftCardCodigo?: string
    evento: 'completado' | 'cancelado' | 'rechazado' | 'ausente' | 'reprogramado'
    nuevaFecha?: string
    nuevoHorario?: string
}): Promise<boolean> {
    const cards = await obtenerGiftCardsEmitidas()
    const codigoUpper = params.giftCardCodigo?.trim().toUpperCase()
    const idx = cards.findIndex(
        c =>
            c.reserva_id === params.reservaId ||
            (params.giftCardId && c.id === params.giftCardId) ||
            (codigoUpper && (c.codigo || '').toUpperCase() === codigoUpper)
    )
    if (idx < 0) return false

    const actual = cards[idx]
    const nowIso = new Date().toISOString()

    if (params.evento === 'completado') {
        cards[idx] = {
            ...actual,
            estado: 'canjeada',
            canjeada_en: actual.canjeada_en || nowIso,
            reserva_id: params.reservaId
        }
    } else if (
        params.evento === 'cancelado' ||
        params.evento === 'rechazado' ||
        params.evento === 'ausente'
    ) {
        // Regla de negocio: si cancela o no asiste, la Gift Card sigue disponible sujeta a nueva fecha según agenda
        cards[idx] = {
            ...actual,
            estado: actual.estado === 'pendiente_pago' ? 'pendiente_pago' : 'activa',
            canjeada_en: undefined,
            reserva_id: undefined,
            reserva_codigo: undefined,
            fecha_turno: undefined,
            horario_turno: undefined
        }
    } else if (params.evento === 'reprogramado') {
        cards[idx] = {
            ...actual,
            ...(params.nuevaFecha ? { fecha_turno: params.nuevaFecha.substring(0, 10) } : {}),
            ...(params.nuevoHorario ? { horario_turno: params.nuevoHorario.substring(0, 5) } : {})
        }
    }

    await guardarGiftCardsEmitidas(cards)
    return true
}

export function construirFichasClientes(
    reservas: any[],
    fichasCRM: Record<string, FichaCRMManual> = {},
    planillasSalud: Record<string, PlanillaSaludCliente> = {},
    giftCards: GiftCardEmitida[] = []
): Map<string, ResumenCliente> {
    const map = new Map<string, ResumenCliente>()
    const hoyArg = getHoyArgentina()
    const ahoraArg = getAhoraArgentina()
    ahoraArg.setHours(0, 0, 0, 0)

    for (const r of reservas || []) {
        const norm = normalizarCelular(r.celular)
        const nombreLimpio = (r.nombre || 'Cliente').trim()
        const nombreKey = `nombre:${nombreLimpio.toLowerCase()}`
        // Si es el teléfono de prueba del salón (3813013850) y hay distintos nombres, agrupamos por nombre para no mezclar clientas distintas
        const key =
            norm && norm !== '3813013850'
                ? norm
                : norm === '3813013850'
                  ? `${norm}_${nombreLimpio.toLowerCase()}`
                  : nombreKey

        const efectivo = getEstadoEfectivo(r)
        const meta = parseReservaMeta(r.mp_preference_id, r.id)
        const hClean = (r.horario || '').replace(/^~/, '').split('#')[0].substring(0, 5)
        const desglose = calcularDesgloseReserva(r)
        const precioBase = desglose.subtotalBruto
        const desc = desglose.descuentoPct
        const precioFinal = desglose.totalFinal

        const prev: ResumenCliente = map.get(key) || {
            key,
            celularNorm: norm,
            celularDisplay: r.celular || '',
            nombre: nombreLimpio,
            email: r.email || undefined,
            fecha_nacimiento: r.fecha_nacimiento || undefined,
            notas_tecnicas: undefined,
            etiqueta: undefined,
            dias_recordatorio_service: 18,
            totalTurnos: 0,
            completados: 0,
            ausencias: 0,
            cancelados: 0,
            totalInvertido: 0,
            ultimoTurno: undefined,
            diasDesdeUltimoTurno: null,
            proximoTurno: undefined,
            esCumpleHoy: false,
            esCumpleSemana: false,
            esCumpleMes: false,
            necesitaService: false,
            reservaIds: [],
            turnos: []
        }

        if (meta.diasRecordatorioService && meta.diasRecordatorioService >= 5) {
            prev.dias_recordatorio_service = meta.diasRecordatorioService
        }
        if (meta.notasTurno && !prev.notas_tecnicas) {
            prev.notas_tecnicas = meta.notasTurno
        }

        prev.totalTurnos += 1
        prev.reservaIds.push(r.id)
        const adicionalesLabels = obtenerLabelsAdicionales(meta.adicionalesSeleccionados)
        prev.turnos.push({
            id: r.id,
            fecha: r.fecha,
            horario: hClean,
            servicio: r.servicio,
            estado: efectivo,
            descuento_aplicado: desc,
            descuentoMotivo: meta.descuentoMotivo,
            precioBase,
            precioBaseServicio: desglose.precioBaseServicio,
            adicionalesLabels,
            montoAdicionales: desglose.montoAdicionales,
            precioFinal,
            metodoPago: r.metodo_pago || 'local',
            metodoPagoLabel: formatMetodoPagoLabel(r.metodo_pago),
            estadoPago: r.estado_pago || 'pendiente',
            montoAbonado: desglose.montoAbonado,
            saldoRestante: desglose.saldoRestante,
            notasTurno: meta.notasTurno,
            codigo: meta.codigo,
            reprogramado: Boolean(r.reprogramado),
            ocupaBloqueSiguiente: Boolean(meta.ocupaBloqueSiguiente),
            politicaAceptada: !!meta.politicaAceptada,
            politicaAceptadaEn: meta.politicaAceptadaEn
        })

        if (efectivo === 'completado') {
            prev.completados += 1
            prev.totalInvertido += precioFinal
        }
        if (efectivo === 'ausente') prev.ausencias += 1
        if (efectivo === 'cancelado') prev.cancelados += 1

        if (r.nombre && (!prev.nombre || prev.nombre === 'Clienta')) {
            prev.nombre = r.nombre.trim()
        }
        if (r.celular && !prev.celularDisplay) prev.celularDisplay = r.celular
        if (r.email && !prev.email) prev.email = r.email
        if (r.fecha_nacimiento && !prev.fecha_nacimiento) {
            prev.fecha_nacimiento = r.fecha_nacimiento
        }

        // Última visita pasada o de hoy vs próximo turno futuro
        if (r.fecha <= hoyArg && (efectivo === 'confirmado' || efectivo === 'completado')) {
            if (!prev.ultimoTurno || r.fecha > prev.ultimoTurno) {
                prev.ultimoTurno = r.fecha
            }
        }
        if (r.fecha >= hoyArg && (efectivo === 'pendiente' || efectivo === 'confirmado')) {
            if (
                !prev.proximoTurno ||
                r.fecha < prev.proximoTurno.fecha ||
                (r.fecha === prev.proximoTurno.fecha && hClean < prev.proximoTurno.horario)
            ) {
                prev.proximoTurno = {
                    id: r.id,
                    fecha: r.fecha,
                    horario: hClean,
                    servicio: r.servicio,
                    estado: efectivo
                }
            }
        }

        map.set(key, prev)
    }

    // Incorporar o fusionar las fichas editadas/creadas manualmente desde el CRM
    for (const [crmKey, crm] of Object.entries(fichasCRM)) {
        if (crm.oculto) {
            map.delete(crmKey)
            continue
        }
        const existente = map.get(crmKey)
        if (existente) {
            if (crm.nombre) existente.nombre = crm.nombre
            if (crm.celular !== undefined) {
                existente.celularDisplay = crm.celular
                existente.celularNorm = normalizarCelular(crm.celular)
            }
            if (crm.email !== undefined) existente.email = crm.email || undefined
            if (crm.fecha_nacimiento !== undefined) {
                existente.fecha_nacimiento = crm.fecha_nacimiento || undefined
            }
            if (crm.notas_tecnicas !== undefined) {
                existente.notas_tecnicas = crm.notas_tecnicas || undefined
            }
            if (crm.etiqueta && crm.etiqueta !== 'auto') {
                existente.etiqueta = crm.etiqueta
                existente.etiquetaManual = true
            } else if (crm.etiqueta === 'auto') {
                existente.etiqueta = undefined
                existente.etiquetaManual = false
            }
            if (crm.dias_recordatorio_service !== undefined && crm.dias_recordatorio_service >= 5) {
                existente.dias_recordatorio_service = crm.dias_recordatorio_service
            }
        } else {
            const esManual = !!crm.etiqueta && crm.etiqueta !== 'auto'
            map.set(crmKey, {
                key: crmKey,
                celularNorm: normalizarCelular(crm.celular),
                celularDisplay: crm.celular || '',
                nombre: crm.nombre || 'Clienta',
                email: crm.email || undefined,
                fecha_nacimiento: crm.fecha_nacimiento || undefined,
                notas_tecnicas: crm.notas_tecnicas || undefined,
                etiqueta: esManual ? (crm.etiqueta as EtiquetaCliente) : 'nueva',
                etiquetaManual: esManual,
                dias_recordatorio_service: crm.dias_recordatorio_service || 18,
                totalTurnos: 0,
                completados: 0,
                ausencias: 0,
                cancelados: 0,
                totalInvertido: 0,
                ultimoTurno: undefined,
                diasDesdeUltimoTurno: null,
                proximoTurno: undefined,
                esCumpleHoy: false,
                esCumpleSemana: false,
                esCumpleMes: false,
                necesitaService: false,
                reservaIds: [],
                turnos: []
            })
        }
    }

    // Calcular métricas derivadas (cumpleaños, días desde último turno, alerta de service, etiqueta automática)
    for (const item of map.values()) {
        item.turnos.sort((a, b) =>
            `${b.fecha}_${b.horario}`.localeCompare(`${a.fecha}_${a.horario}`)
        )
        item.esCumpleHoy = checkCumpleHoy(item.fecha_nacimiento)
        item.esCumpleSemana = checkCumpleEnSemana(item.fecha_nacimiento)
        item.esCumpleMes = checkCumpleEnMes(item.fecha_nacimiento)

        if (item.ultimoTurno) {
            const [y, m, d] = item.ultimoTurno.split('-').map(Number)
            const fechaUlt = new Date(y, m - 1, d)
            const diff = Math.floor(
                (ahoraArg.getTime() - fechaUlt.getTime()) / (1000 * 60 * 60 * 24)
            )
            item.diasDesdeUltimoTurno = Math.max(0, diff)
        }

        const umbralService = item.dias_recordatorio_service || 18
        item.necesitaService =
            item.diasDesdeUltimoTurno !== null &&
            item.diasDesdeUltimoTurno >= umbralService &&
            !item.proximoTurno

        if (!item.etiqueta) {
            item.etiquetaManual = false
            item.etiqueta = calcularEtiquetaAutomatica(item.completados, item.ausencias)
        }

        const planilla =
            planillasSalud[item.key] ||
            (item.celularNorm && item.celularNorm !== '3813013850'
                ? planillasSalud[item.celularNorm]
                : undefined)
        if (planilla) {
            item.planillaSalud = planilla
            item.resumenSalud = calcularResumenSalud(planilla)
        }

        // Vincular Gift Cards compradas o recibidas por la clienta
        if (giftCards && giftCards.length > 0) {
            const nombreItem = (item.nombre || '').trim().toLowerCase()
            const celItem = item.celularNorm
            const gcsRelacionadas: GiftCardClienteResumen[] = []

            for (const gc of giftCards) {
                const celDest = normalizarCelular(gc.celular_destino)
                const celComp = normalizarCelular(gc.celular_comprador)
                const nomDest = (gc.para_nombre || '').trim().toLowerCase()
                const nomComp = (gc.de_parte_de || '').trim().toLowerCase()

                const celItemValido = Boolean(celItem && celItem !== '3813013850')
                const conflictoCelDest = Boolean(celItemValido && celDest && celDest !== celItem)
                const conflictoCelComp = Boolean(celItemValido && celComp && celComp !== celItem)

                const esAgasajada =
                    (celItemValido && celDest === celItem) ||
                    (!conflictoCelDest && nombreItem.length >= 3 && nomDest === nombreItem)
                const esCompradora =
                    (celItemValido && celComp === celItem) ||
                    (!conflictoCelComp && nombreItem.length >= 3 && nomComp === nombreItem)

                if (esAgasajada) {
                    gcsRelacionadas.push({
                        id: gc.id,
                        codigo: gc.codigo,
                        rol: 'agasajada',
                        servicio: gc.servicio,
                        adicionales_labels: gc.adicionales_labels,
                        monto: Number(gc.monto) || 0,
                        estado: gc.estado,
                        metodo_pago: gc.metodo_pago,
                        valido_hasta: gc.valido_hasta,
                        creado_en: gc.creado_en,
                        para_nombre: gc.para_nombre,
                        de_parte_de: gc.de_parte_de
                    })
                } else if (esCompradora) {
                    gcsRelacionadas.push({
                        id: gc.id,
                        codigo: gc.codigo,
                        rol: 'compradora',
                        servicio: gc.servicio,
                        adicionales_labels: gc.adicionales_labels,
                        monto: Number(gc.monto) || 0,
                        estado: gc.estado,
                        metodo_pago: gc.metodo_pago,
                        valido_hasta: gc.valido_hasta,
                        creado_en: gc.creado_en,
                        para_nombre: gc.para_nombre,
                        de_parte_de: gc.de_parte_de
                    })
                }
            }

            if (gcsRelacionadas.length > 0) {
                item.giftCards = gcsRelacionadas
            }
        }
    }

    return map
}

export async function buscarReservaPorCodigo(codigo: string) {
    const supabase = createServiceClient()
    const codigoLimpio = (codigo || '').trim()

    // Validación estricta alfanumérica (mín. 6 caracteres; rechaza IDs secuenciales legacy T<id> por seguridad IDOR)
    if (!/^[A-Za-z0-9]{6,28}$/.test(codigoLimpio)) {
        return null
    }

    // 1. Búsqueda indexada O(log n) en columna nativa codigo_seguimiento
    const { data: indexada } = await supabase
        .from('reservas')
        .select('*')
        .eq('codigo_seguimiento', codigoLimpio)
        .limit(1)
        .maybeSingle()

    if (indexada) {
        const meta = parseReservaMeta(indexada.mp_preference_id, indexada.id)
        return { reserva: indexada, meta }
    }

    // 2. Fallback para registros históricos previos al backfill
    const { data: directa } = await supabase
        .from('reservas')
        .select('*')
        .ilike('mp_preference_id', `%"codigo":"${codigoLimpio}"%`)
        .order('id', { ascending: false })
        .limit(1)
        .maybeSingle()

    if (directa) {
        const meta = parseReservaMeta(directa.mp_preference_id, directa.id)
        if (meta.codigo === codigoLimpio) {
            return { reserva: directa, meta }
        }
    }

    return null
}
