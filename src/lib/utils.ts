export const HORARIOS_ESTANDAR_HABITUALES = [
    '08:30',
    '10:00',
    '13:30',
    '15:00',
    '16:30',
    '18:00'
]

export const HORARIO_NOCTURNO_EXTRA = '21:00'

export const HORARIOS_DOMINGO_DICIEMBRE = [
    '11:00',
    '12:30',
    '14:00',
    '16:00'
]

export const TODOS_LOS_HORARIOS_SISTEMA = [
    '08:30',
    '10:00',
    '11:00',
    '12:30',
    '13:30',
    '14:00',
    '15:00',
    '16:00',
    '16:30',
    '18:00',
    '21:00'
]

export function formatearBloqueHorario(horario: string, intervaloMinutos = 90): string {
    const parts = (horario || '08:30').split(':')
    let h = parseInt(parts[0], 10) || 0
    let m = parseInt(parts[1], 10) || 0
    m += intervaloMinutos
    h += Math.floor(m / 60)
    m = m % 60
    const fin = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
    return `${horario} a ${fin} hs`
}

export interface HorarioDiaSemana {
    abierto: boolean
    horarios: string[]
}

export type HorarioSemanal = Record<string, HorarioDiaSemana>

export const DIAS_SEMANA_ORDEN: { key: string; label: string; corto: string }[] = [
    { key: '1', label: 'Lunes', corto: 'Lun' },
    { key: '2', label: 'Martes', corto: 'Mar' },
    { key: '3', label: 'Miércoles', corto: 'Mié' },
    { key: '4', label: 'Jueves', corto: 'Jue' },
    { key: '5', label: 'Viernes', corto: 'Vie' },
    { key: '6', label: 'Sábado', corto: 'Sáb' },
    { key: '0', label: 'Domingo', corto: 'Dom' }
]

export const DEFAULT_HORARIO_SEMANAL: HorarioSemanal = {
    '1': { abierto: true, horarios: [...HORARIOS_ESTANDAR_HABITUALES] },
    '2': { abierto: true, horarios: [...HORARIOS_ESTANDAR_HABITUALES] },
    '3': { abierto: true, horarios: [...HORARIOS_ESTANDAR_HABITUALES] },
    '4': { abierto: true, horarios: [...HORARIOS_ESTANDAR_HABITUALES] },
    '5': { abierto: true, horarios: [...HORARIOS_ESTANDAR_HABITUALES] },
    '6': { abierto: true, horarios: [...HORARIOS_ESTANDAR_HABITUALES] },
    '0': { abierto: false, horarios: [] }
}

export function normalizarListaHorarios(horarios?: unknown): string[] {
    if (!Array.isArray(horarios)) return []
    const valid = new Set<string>()
    for (const h of horarios) {
        if (typeof h !== 'string') continue
        const clean = h.trim().substring(0, 5)
        if (/^([01]\d|2[0-3]):[0-5]\d$/.test(clean)) {
            valid.add(clean)
        }
    }
    return Array.from(valid).sort()
}

export function mergeHorarioSemanal(raw?: string | Partial<HorarioSemanal> | null): HorarioSemanal {
    const base: HorarioSemanal = {
        '0': { ...DEFAULT_HORARIO_SEMANAL['0'], horarios: [...DEFAULT_HORARIO_SEMANAL['0'].horarios] },
        '1': { ...DEFAULT_HORARIO_SEMANAL['1'], horarios: [...DEFAULT_HORARIO_SEMANAL['1'].horarios] },
        '2': { ...DEFAULT_HORARIO_SEMANAL['2'], horarios: [...DEFAULT_HORARIO_SEMANAL['2'].horarios] },
        '3': { ...DEFAULT_HORARIO_SEMANAL['3'], horarios: [...DEFAULT_HORARIO_SEMANAL['3'].horarios] },
        '4': { ...DEFAULT_HORARIO_SEMANAL['4'], horarios: [...DEFAULT_HORARIO_SEMANAL['4'].horarios] },
        '5': { ...DEFAULT_HORARIO_SEMANAL['5'], horarios: [...DEFAULT_HORARIO_SEMANAL['5'].horarios] },
        '6': { ...DEFAULT_HORARIO_SEMANAL['6'], horarios: [...DEFAULT_HORARIO_SEMANAL['6'].horarios] }
    }
    if (!raw) return base
    try {
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
        if (!parsed || typeof parsed !== 'object') return base
        for (const k of ['0', '1', '2', '3', '4', '5', '6']) {
            const entry = (parsed as any)[k]
            if (entry && typeof entry === 'object') {
                const horariosNorm = normalizarListaHorarios(entry.horarios)
                base[k] = {
                    abierto: Boolean(entry.abierto) && horariosNorm.length > 0,
                    horarios: horariosNorm
                }
            }
        }
        return base
    } catch {
        return base
    }
}

export function formatearDuracionLegible(minutos?: number | string | null): string {
    const mins = Math.max(15, Number(minutos) || 90)
    const h = Math.floor(mins / 60)
    const m = mins % 60
    if (h === 0) return `${m} min`
    if (m === 0) return `${h}h`
    return `${h}h ${m}m`
}

export function resumirDiasYHorarios(
    horarioSemanal?: HorarioSemanal | null,
    fallbackInicio = '08:30',
    fallbackFin = '20:00'
): { diasTexto: string; horarioTexto: string; bloques: string[] } {
    const hs = horarioSemanal ? mergeHorarioSemanal(horarioSemanal) : DEFAULT_HORARIO_SEMANAL
    const ordenDias = [
        { k: '1', nombre: 'Lunes' },
        { k: '2', nombre: 'Martes' },
        { k: '3', nombre: 'Miércoles' },
        { k: '4', nombre: 'Jueves' },
        { k: '5', nombre: 'Viernes' },
        { k: '6', nombre: 'Sábado' },
        { k: '0', nombre: 'Domingo' }
    ]
    const abiertos = ordenDias
        .map((d, idx) => {
            const cfg = hs[d.k]
            const slots = cfg?.abierto ? [...(cfg.horarios || [])].sort() : []
            return { ...d, idx, slots }
        })
        .filter(d => d.slots.length > 0)

    if (abiertos.length === 0) {
        return {
            diasTexto: 'Sin días habilitados',
            horarioTexto: 'Sin horarios',
            bloques: []
        }
    }

    let diasTexto = ''
    if (abiertos.length === 7) {
        diasTexto = 'Lunes a Domingo'
    } else if (abiertos.length === 6 && !hs['0']?.abierto) {
        diasTexto = 'Lunes a Sábado'
    } else if (abiertos.length === 5 && !hs['6']?.abierto && !hs['0']?.abierto) {
        diasTexto = 'Lunes a Viernes'
    } else {
        diasTexto = abiertos.map(d => d.nombre).join(', ')
    }

    // Agrupar días consecutivos que comparten exactamente el mismo rango (primero -> último)
    const grupos: { dias: string[]; lastIdx: number; rango: string }[] = []
    for (const d of abiertos) {
        const primero = d.slots[0] || fallbackInicio
        const ultimo = d.slots[d.slots.length - 1] || fallbackFin
        const rango = primero === ultimo ? `${primero} hs` : `${primero} a ${ultimo} hs`
        const ultimoGrupo = grupos[grupos.length - 1]
        if (ultimoGrupo && ultimoGrupo.rango === rango && ultimoGrupo.lastIdx === d.idx - 1) {
            ultimoGrupo.dias.push(d.nombre)
            ultimoGrupo.lastIdx = d.idx
        } else {
            grupos.push({ dias: [d.nombre], lastIdx: d.idx, rango })
        }
    }

    const bloques = grupos.map(g => {
        const etiquetaDias =
            g.dias.length >= 3
                ? `${g.dias[0]} a ${g.dias[g.dias.length - 1]}`
                : g.dias.join(' y ')
        return `${etiquetaDias} • ${g.rango}`
    })

    const horarioTexto =
        grupos.length === 1
            ? grupos[0].rango
            : grupos
                  .map(g => {
                      const etiquetaDias =
                          g.dias.length >= 3
                              ? `${g.dias[0]} a ${g.dias[g.dias.length - 1]}`
                              : g.dias.join(' y ')
                      return `${etiquetaDias} ${g.rango}`
                  })
                  .join(' · ')

    return { diasTexto, horarioTexto, bloques }
}

export function formatearFechaHoraArg(iso?: string | null): string {
    if (!iso) return ''
    try {
        const dt = new Date(iso)
        if (isNaN(dt.getTime())) return ''
        return new Intl.DateTimeFormat('es-AR', {
            timeZone: 'America/Argentina/Buenos_Aires',
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false
        }).format(dt)
    } catch {
        return ''
    }
}

export interface ConfigHorariosBase {
    horario_semanal?: HorarioSemanal | null
    jornadas_especiales?: {
        fecha: string
        tipo: 'cerrado' | 'reducido'
        horarios?: string[]
        motivo?: string
    }[]
    fechas_nocturno_habilitado?: string[]
}

export function getHorariosDelDia(
    fecha: string,
    config?: ConfigHorariosBase | null
): {
    cerrado: boolean
    horarios: string[]
    origen: 'jornada_especial' | 'semanal'
    motivo?: string
} {
    const fNorm = (fecha || '').substring(0, 10)
    const partes = fNorm.split('-').map(Number)
    if (partes.length < 3 || isNaN(partes[0])) {
        return {
            cerrado: false,
            horarios: [...HORARIOS_ESTANDAR_HABITUALES],
            origen: 'semanal'
        }
    }

    const d = new Date(partes[0], partes[1] - 1, partes[2])
    const dayOfWeek = d.getDay() // 0 = Domingo ... 6 = Sábado
    const tieneNocturno =
        Array.isArray(config?.fechas_nocturno_habilitado) &&
        config!.fechas_nocturno_habilitado!.includes(fNorm)

    const jornada = config?.jornadas_especiales?.find(j => j.fecha === fNorm)

    // 1. Prioridad máxima: Jornada especial para la fecha puntual (feriados, domingos habilitados o días cerrados/reducidos)
    if (jornada) {
        if (jornada.tipo === 'cerrado') {
            return {
                cerrado: true,
                horarios: [],
                origen: 'jornada_especial',
                motivo: jornada.motivo || 'Cerrado'
            }
        }
        const hsEspecial = normalizarListaHorarios(jornada.horarios)
        if (hsEspecial.length === 0) {
            return {
                cerrado: true,
                horarios: [],
                origen: 'jornada_especial',
                motivo: jornada.motivo || 'Sin horarios habilitados'
            }
        }
        if (tieneNocturno && !hsEspecial.includes(HORARIO_NOCTURNO_EXTRA)) {
            hsEspecial.push(HORARIO_NOCTURNO_EXTRA)
            hsEspecial.sort()
        }
        return {
            cerrado: false,
            horarios: hsEspecial,
            origen: 'jornada_especial',
            motivo: jornada.motivo
        }
    }

    // 2. Configuración semanal del negocio (Lunes a Domingo)
    const semanal = mergeHorarioSemanal(config?.horario_semanal)
    const diaCfg = semanal[String(dayOfWeek)]

    if (!diaCfg || !diaCfg.abierto || diaCfg.horarios.length === 0) {
        return {
            cerrado: true,
            horarios: [],
            origen: 'semanal',
            motivo: dayOfWeek === 0 ? 'Domingo (cerrado)' : 'Día cerrado'
        }
    }

    const hs = [...diaCfg.horarios]
    if (tieneNocturno && !hs.includes(HORARIO_NOCTURNO_EXTRA)) {
        hs.push(HORARIO_NOCTURNO_EXTRA)
        hs.sort()
    }

    return {
        cerrado: false,
        horarios: hs,
        origen: 'semanal'
    }
}

export function esDomingoDiciembre(fecha: string): boolean {
    const partes = (fecha || '').substring(0, 10).split('-').map(Number)
    if (partes.length < 3 || isNaN(partes[0])) return false
    const d = new Date(partes[0], partes[1] - 1, partes[2])
    return partes[1] === 12 && d.getDay() === 0
}

export function generarHorariosBaseParaFecha(
    fecha: string,
    nocturnoHabilitado = false,
    config?: ConfigHorariosBase | null
): string[] {
    if (config) {
        const cfgConNocturno: ConfigHorariosBase = nocturnoHabilitado
            ? {
                  ...config,
                  fechas_nocturno_habilitado: Array.from(
                      new Set([...(config.fechas_nocturno_habilitado || []), fecha.substring(0, 10)])
                  )
              }
            : config
        return getHorariosDelDia(fecha, cfgConNocturno).horarios
    }

    const partes = (fecha || '').substring(0, 10).split('-').map(Number)
    if (partes.length < 3 || isNaN(partes[0])) return [...HORARIOS_ESTANDAR_HABITUALES]
    const d = new Date(partes[0], partes[1] - 1, partes[2])
    const dayOfWeek = d.getDay() // 0 = Domingo

    if (dayOfWeek === 0) {
        // Domingos cerrados por defecto salvo que la dueña los habilite
        return []
    }

    const base = [...HORARIOS_ESTANDAR_HABITUALES]
    if (nocturnoHabilitado && !base.includes(HORARIO_NOCTURNO_EXTRA)) {
        base.push(HORARIO_NOCTURNO_EXTRA)
    }
    return base
}

export function generarHorariosDisponibles(
    horaInicio: string,
    horaFin: string,
    intervaloMinutos: number | string
): string[] {
    const intervalo =
        typeof intervaloMinutos === 'string'
            ? parseInt(intervaloMinutos, 10) || 90
            : Math.max(15, Number(intervaloMinutos) || 90)

    const horarios: string[] = []
    const [hi, mi] = (horaInicio || '08:30').split(':').map(Number)
    const [hf, mf] = (horaFin || '20:00').split(':').map(Number)

    const inicioMins = (hi || 0) * 60 + (mi || 0)
    const finMins = (hf || 0) * 60 + (mf || 0)

    let mins = inicioMins

    while (mins + intervalo <= finMins) {
        horarios.push(
            `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`
        )
        mins += intervalo
    }

    return horarios
}

export const TZ_ARGENTINA = 'America/Argentina/Buenos_Aires'

export function getPartesAhoraArgentina(): {
    year: number
    month: number
    day: number
    hour: number
    minute: number
    second: number
} {
    const now = new Date()
    const dtf = new Intl.DateTimeFormat('en-CA', {
        timeZone: TZ_ARGENTINA,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
    })
    const parts = dtf.formatToParts(now)
    const map: Record<string, string> = {}
    for (const p of parts) {
        if (p.type !== 'literal') map[p.type] = p.value
    }
    const year = parseInt(map.year || '2026', 10)
    const month = parseInt(map.month || '1', 10)
    const day = parseInt(map.day || '1', 10)
    const rawHour = parseInt(map.hour || '0', 10)
    const hour = rawHour === 24 ? 0 : rawHour
    const minute = parseInt(map.minute || '0', 10)
    const second = parseInt(map.second || '0', 10)
    return { year, month, day, hour, minute, second }
}

export function getAhoraArgentina(): Date {
    const p = getPartesAhoraArgentina()
    return new Date(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
}

export function formatDateYYYYMMDD(date: Date): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function getHoyArgentina(): string {
    const p = getPartesAhoraArgentina()
    return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`
}

export function parseFechaLocalYYYYMMDD(fechaStr: string): Date {
    const clean = (fechaStr || '').substring(0, 10)
    const [y, m, d] = clean.split('-').map(Number)
    if (!y || !m || !d) return getAhoraArgentina()
    return new Date(y, m - 1, d, 12, 0, 0)
}

export function getFinMesSiguienteArgentina(): string {
    return getFinMesesSiguientesArgentina(2)
}

export function getFinMesesSiguientesArgentina(cantidadMeses = 2): string {
    const now = getAhoraArgentina()
    const meses = Math.max(1, Math.min(24, Number(cantidadMeses) || 2))
    // cantidadMeses = 1 -> último día del mes en curso (mes + 1, día 0)
    // cantidadMeses = 2 -> último día del mes siguiente (mes + 2, día 0)
    // cantidadMeses = 3 -> último día del tercer mes (mes + 3, día 0)
    const lastDay = new Date(now.getFullYear(), now.getMonth() + meses, 0)
    return formatDateYYYYMMDD(lastDay)
}

export function normalizarCelular(cel?: string | null): string {
    if (!cel) return ''
    const digits = cel.replace(/\D/g, '')
    if (!digits) return ''
    // Normalizamos a últimos 10 dígitos (código de área + número local en Argentina) para comparar
    if (digits.startsWith('549') && digits.length >= 13) {
        return digits.slice(3)
    }
    if (digits.startsWith('54') && digits.length >= 12) {
        return digits.slice(2)
    }
    if (digits.startsWith('0') && digits.length >= 11) {
        return digits.slice(1)
    }
    return digits
}

export function celularParaWhatsapp(cel?: string | null): string {
    const norm = normalizarCelular(cel)
    if (!norm) return ''
    return norm.startsWith('549') ? norm : `549${norm}`
}

export type SubEstadoReserva =
    | 'pendiente'
    | 'confirmado'
    | 'completado'
    | 'reprogramar'
    | 'cancelado'
    | 'ausente'
    | 'rechazado'

export interface ReglaTransicionEstado {
    permitidos: SubEstadoReserva[]
    motivoBloqueo: Record<string, string>
}

export const TRANSICIONES_ESTADO: Record<SubEstadoReserva, ReglaTransicionEstado> = {
    pendiente: {
        permitidos: ['confirmado', 'reprogramar', 'cancelado'],
        motivoBloqueo: {
            pendiente: 'El turno ya se encuentra en estado Pendiente.',
            completado: 'Un turno pendiente debe ser confirmado y atendido antes de marcarse como completado.',
            ausente: 'No se puede marcar ausente a un turno que aún no fue confirmado.'
        }
    },
    confirmado: {
        permitidos: ['completado', 'reprogramar', 'ausente', 'cancelado'],
        motivoBloqueo: {
            confirmado: 'El turno ya se encuentra Confirmado.',
            pendiente: 'No se puede retroceder en los estados: Un turno confirmado ya fue acordado con la clienta y no puede volver a estar pendiente de confirmación.'
        }
    },
    completado: {
        permitidos: [],
        motivoBloqueo: {
            completado: 'El turno ya está Completado y cerrado definitivamente.',
            pendiente: 'No se puede retroceder a pendiente un turno que ya fue atendido y finalizado.',
            confirmado: 'Un turno Completado es definitivo y no puede retroceder a Confirmado.',
            reprogramar: 'El servicio ya fue realizado con éxito.',
            ausente: 'El servicio ya fue realizado con éxito.',
            cancelado: 'El servicio ya fue realizado con éxito.'
        }
    },
    reprogramar: {
        permitidos: ['cancelado'],
        motivoBloqueo: {
            reprogramar: 'El turno ya se encuentra en espera de Reprogramación.',
            pendiente: 'Un turno en reprogramación no puede retroceder a pendiente.',
            confirmado:
                'Para confirmar una reprogramación, asigná el nuevo día y horario en la Sección 2 o enviá el link a la clienta.',
            completado: 'El turno debe tener nuevo día y horario confirmado antes de completarse.',
            ausente: 'El turno está pendiente de reasignación.'
        }
    },
    ausente: {
        permitidos: [],
        motivoBloqueo: {
            ausente: 'El turno ya está marcado como Ausente (estado final).',
            pendiente: 'No se puede retroceder a pendiente una inasistencia.',
            confirmado: 'El turno figura como Ausente (estado final). Agendá un turno nuevo si la clienta vuelve a reservar.',
            reprogramar: 'Un turno marcado como Ausente es definitivo. Si la clienta reprograma o usa su Gift Card, agendá un nuevo turno.',
            completado: 'No se puede completar un turno en el que la clienta no se presentó.',
            cancelado: 'El turno ya fue cerrado como Ausente.'
        }
    },
    cancelado: {
        permitidos: [],
        motivoBloqueo: {
            cancelado: 'El turno ya se encuentra Cancelado (estado final).',
            pendiente: 'Un turno cancelado no puede retroceder a pendiente.',
            confirmado: 'Un turno cancelado es definitivo. Si la clienta desea venir otro día, agendá un turno nuevo.',
            reprogramar: 'Un turno cancelado es definitivo y no puede reactivarse. Agendá un turno nuevo.',
            completado: 'No se puede completar un turno cancelado.',
            ausente: 'El turno ya fue cancelado.'
        }
    },
    rechazado: {
        permitidos: [],
        motivoBloqueo: {
            rechazado: 'El turno ya se encuentra Rechazado (estado final).',
            pendiente: 'Un turno rechazado no puede retroceder a pendiente.',
            confirmado: 'Un turno rechazado es definitivo. Agendá un turno nuevo si corresponde.',
            reprogramar: 'Un turno rechazado es definitivo y no puede reactivarse.',
            completado: 'No se puede completar un turno rechazado.',
            ausente: 'El turno ya fue rechazado.'
        }
    }
}

export function esEstadoTerminalReserva(estado?: string | null): boolean {
    return ['completado', 'ausente', 'cancelado', 'rechazado'].includes(estado || '')
}

export function validarTransicionEstado(
    estadoActual: SubEstadoReserva,
    nuevoEstado: SubEstadoReserva,
    opciones?: { yaReprogramado?: boolean }
): { permitida: boolean; motivo?: string } {
    if (estadoActual === nuevoEstado) {
        return { permitida: false, motivo: `El turno ya está en estado ${estadoActual}.` }
    }
    if (nuevoEstado === 'reprogramar' && opciones?.yaReprogramado) {
        return {
            permitida: false,
            motivo: 'Este turno ya fue reprogramado anteriormente. Si surgió un imprevisto, elegí el nuevo día y horario directamente en la Sección 2.'
        }
    }
    const regla = TRANSICIONES_ESTADO[estadoActual]
    if (!regla) {
        return {
            permitida: false,
            motivo: `Estado actual desconocido o no modificable: ${estadoActual}.`
        }
    }
    if (regla.permitidos.includes(nuevoEstado)) {
        return { permitida: true }
    }
    const motivo =
        regla.motivoBloqueo[nuevoEstado] ||
        `No está permitido cambiar de estado ${estadoActual.toUpperCase()} a ${nuevoEstado.toUpperCase()}.`
    return { permitida: false, motivo }
}

export interface HistorialEvento {
    fecha: string
    accion: string
    actor: 'cliente' | 'dueno' | 'auto'
    detalle?: string
}

export interface PagoTramo {
    monto: number
    metodo: 'local' | 'transferencia' | 'mp' | 'voucher'
    fecha?: string
}

export interface ReservaMeta {
    v: 1
    codigo: string
    createdAt: string
    confirmadoEn?: string
    confirmadoPor?: 'dueno' | 'auto' | 'cliente'
    subEstado?: SubEstadoReserva
    motivoReprogramacion?: string
    fechaOriginal?: string
    horarioOriginal?: string
    ocupaBloqueSiguiente?: boolean
    descuentoMotivo?: string
    diasRecordatorioService?: number
    serviceRecordado?: boolean
    politicaAceptada?: boolean
    politicaAceptadaEn?: string
    notasTurno?: string
    precioPersonalizado?: number
    adicionalesSeleccionados?: string[]
    giftCardId?: string
    giftCardCodigo?: string
    adicionalesExtrasGc?: string[]
    montoExtrasFueraGc?: number
    pagoSena?: PagoTramo
    pagoSaldo?: PagoTramo
    mpPreferenceId?: string
    historial?: HistorialEvento[]
}

export function generarCodigoPublico(idFallback?: number): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
    const bytes = new Uint8Array(12)
    globalThis.crypto.getRandomValues(bytes)
    let out = ''
    for (let i = 0; i < bytes.length; i++) {
        out += chars[bytes[i] % chars.length]
    }
    return idFallback ? `${out}${idFallback}` : out
}

export function generarCodigoGiftCard(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
    const bytes = new Uint8Array(6)
    globalThis.crypto.getRandomValues(bytes)
    let out = ''
    for (let i = 0; i < bytes.length; i++) {
        out += chars[bytes[i] % chars.length]
    }
    return `GC-${out}`
}

export function sanitizarUrlSegura(url?: string | null, fallback = '#reserva'): string {
    const raw = (url || '').trim()
    if (!raw) return fallback
    if (raw.startsWith('#') || (raw.startsWith('/') && !raw.startsWith('//'))) {
        return raw
    }
    try {
        const parsed = new URL(raw)
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
            return parsed.toString()
        }
    } catch {
        // URL malformada o protocolo peligroso (javascript:, data:, etc.)
    }
    return fallback
}

export function esFechaCalendarioValida(fechaStr?: string | null): boolean {
    if (!fechaStr || !/^\d{4}-\d{2}-\d{2}$/.test(fechaStr)) return false
    const [y, m, d] = fechaStr.split('-').map(Number)
    if (m < 1 || m > 12 || d < 1 || d > 31) return false
    const dt = new Date(Date.UTC(y, m - 1, d))
    return (
        dt.getUTCFullYear() === y &&
        dt.getUTCMonth() === m - 1 &&
        dt.getUTCDate() === d
    )
}

export function parseReservaMeta(mp_preference_id?: string | null, id?: number): ReservaMeta {
    if (mp_preference_id && mp_preference_id.trim().startsWith('{')) {
        try {
            const parsed = JSON.parse(mp_preference_id)
            if (parsed && typeof parsed === 'object') {
                return {
                    v: 1,
                    codigo: parsed.codigo || `T${id || 0}`,
                    createdAt: parsed.createdAt || new Date().toISOString(),
                    ...parsed,
                    adicionalesSeleccionados: Array.isArray(parsed.adicionalesSeleccionados)
                        ? parsed.adicionalesSeleccionados
                        : Array.isArray(parsed.adicionales)
                          ? parsed.adicionales
                          : undefined,
                    notasTurno: parsed.notasTurno || parsed.notas_turno || undefined,
                    descuentoMotivo: parsed.descuentoMotivo || parsed.descuento_motivo || undefined
                }
            }
        } catch {
            // Si no es JSON válido, es un preference_id clásico de MercadoPago
        }
    }
    return {
        v: 1,
        codigo: id ? `T${id}` : generarCodigoPublico(),
        createdAt: new Date(0).toISOString(),
        ...(mp_preference_id ? { mpPreferenceId: mp_preference_id } : {})
    }
}

export function serializeReservaMeta(meta: ReservaMeta): string {
    return JSON.stringify({ ...meta, v: 1 })
}

export function getEstadoEfectivo(reserva: {
    estado?: string | null
    mp_preference_id?: string | null
    id?: number
}): SubEstadoReserva {
    const meta = parseReservaMeta(reserva.mp_preference_id, reserva.id)
    if (
        meta.subEstado &&
        ['reprogramar', 'cancelado', 'ausente', 'rechazado'].includes(meta.subEstado)
    ) {
        return meta.subEstado
    }
    const base = (reserva.estado || 'pendiente') as SubEstadoReserva
    return base
}

export function esTurnoActivoEnGrilla(reserva: {
    estado?: string | null
    mp_preference_id?: string | null
    id?: number
}): boolean {
    const efectivo = getEstadoEfectivo(reserva)
    return efectivo === 'pendiente' || efectivo === 'confirmado' || efectivo === 'completado'
}

export interface AdicionalCatalogo {
    id: string
    label: string
    precio: number
}

export const ADICIONALES_CATALOGO: AdicionalCatalogo[] = [
    { id: 'strass', label: 'Strass / Piedrería', precio: 1500 },
    { id: 'una_quebrada', label: 'Arreglo de uña quebrada', precio: 1500 },
    { id: 'pigmentos', label: 'Pigmentos / Efecto Aurora', precio: 2000 },
    { id: 'cat_eye', label: 'Efecto Cat Eye', precio: 2000 },
    { id: 'francesas', label: 'Francesas (10 uñas)', precio: 2000 },
    { id: 'dibujos', label: 'Dibujos / Nail Art', precio: 2500 },
    { id: 'retiro_semi', label: 'Retiro Semipermanente (otro salón)', precio: 3000 },
    { id: 'retiro_capping', label: 'Retiro Capping Gel (otro salón)', precio: 4000 },
    { id: 'retiro_softgel', label: 'Retiro Soft Gel (otro salón)', precio: 4500 },
    { id: 'retirado_otro', label: 'Retirado de otro salón (Genérico)', precio: 3000 }
]

export function parsePrecioServicioBase(servicioStr?: string | null): number {
    if (!servicioStr) return 0
    const m = servicioStr.match(/\$([\d.,]+)/)
    return m ? parseInt(m[1].replace(/[.,]/g, ''), 10) || 0 : 0
}

export function formatearMilesARS(valor: number | string): string {
    const num = Math.round(Number(valor) || 0)
    return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')
}

export function formatearOpcionServicio(
    nombre: string,
    precio: number | string
): string {
    return `${(nombre || '').trim()} ($${formatearMilesARS(precio)})`
}

/**
 * Determina si un ítem del catálogo corresponde a un Servicio Principal (turnos de manicuría o solo retiro)
 * y NO a un adicional/deco suelto que ya se encuentra en el selector de Adicionales.
 */
export function esServicioPrincipal(item: {
    nombre?: string | null
    categoria?: string | null
}): boolean {
    const cat = (item.categoria || '').toLowerCase().trim()
    if (cat.includes('adicional')) return false

    const nom = (item.nombre || '').toLowerCase().trim()
    const nombresExclusivosAdicionales = [
        'francesitas (french)',
        'francesas (10 uñas)',
        'efecto cat eye',
        'pigmentos',
        'pigmentos / efecto aurora',
        'dibujos / diseños complejos',
        'dibujos / nail art',
        'strass y piedrería',
        'strass / piedrería',
        'arreglo de uña quebrada'
    ]
    if (nombresExclusivosAdicionales.includes(nom)) return false
    return true
}

/**
 * Compara el string de servicio guardado en una reserva (ej. "Capping Gel Liso ($20000)" o "Capping Gel Liso ($20.000)")
 * contra un ítem del catálogo para identificarlo sin importar si el precio se guardó con o sin punto de miles.
 */
export function coincideServicioConCatalogo(
    servicioGuardado: string | undefined | null,
    item: { nombre: string; precio: number | string }
): boolean {
    if (!servicioGuardado) return false
    const guardadoTrim = servicioGuardado.trim()
    const opcionConPunto = formatearOpcionServicio(item.nombre, item.precio)
    const opcionSinPunto = `${item.nombre.trim()} ($${Math.round(Number(item.precio) || 0)})`
    if (guardadoTrim === opcionConPunto || guardadoTrim === opcionSinPunto) {
        return true
    }
    const nombreLimpioGuardado = guardadoTrim.split('(')[0].trim().toLowerCase()
    const nombreLimpioCatalogo = (item.nombre || '').trim().toLowerCase()
    return (
        nombreLimpioGuardado.length > 0 &&
        nombreLimpioGuardado === nombreLimpioCatalogo
    )
}

export function calcularTotalAdicionales(ids?: string[] | null): number {
    if (!Array.isArray(ids) || ids.length === 0) return 0
    return ids.reduce((acc, id) => {
        const found = ADICIONALES_CATALOGO.find(a => a.id === id)
        return acc + (found ? found.precio : 0)
    }, 0)
}

export function obtenerLabelsAdicionales(ids?: string[] | null): string[] {
    if (!Array.isArray(ids) || ids.length === 0) return []
    return ids
        .map(id => ADICIONALES_CATALOGO.find(a => a.id === id)?.label)
        .filter((x): x is string => !!x)
}

export function calcularDesgloseReserva(reserva: {
    servicio?: string | null
    descuento_aplicado?: number | null
    mp_preference_id?: string | null
    id?: number
    adicionalesOverride?: string[]
    precioManualOverride?: number | null
    estado_pago?: string | null
    monto_sena?: number | null
}) {
    const meta = parseReservaMeta(reserva.mp_preference_id, reserva.id)
    const precioBaseServicio = parsePrecioServicioBase(reserva.servicio)
    const adicionalesIds =
        reserva.adicionalesOverride !== undefined
            ? reserva.adicionalesOverride
            : meta.adicionalesSeleccionados || []
    const montoAdicionales = calcularTotalAdicionales(adicionalesIds)
    const subtotalAutomatico = precioBaseServicio + montoAdicionales

    const rawManual =
        reserva.precioManualOverride !== undefined
            ? reserva.precioManualOverride
            : meta.precioPersonalizado

    const usaPrecioManual =
        typeof rawManual === 'number' && !isNaN(rawManual) && rawManual >= 0

    const subtotalBruto = usaPrecioManual ? rawManual! : subtotalAutomatico
    const descuentoPct = Number(reserva.descuento_aplicado) || 0
    const montoDescuento = Math.round(subtotalBruto * (descuentoPct / 100))
    const totalFinal = Math.max(0, subtotalBruto - montoDescuento)
    const sena50 = Math.round(totalFinal * 0.5)
    const estadoPago = reserva.estado_pago || 'pendiente'
    let montoAbonado = 0
    if (estadoPago === 'pagado_total') {
        montoAbonado = totalFinal
    } else if (estadoPago === 'pagado_sena') {
        const senaGuardada =
            meta.pagoSena && Number.isFinite(meta.pagoSena.monto) && meta.pagoSena.monto > 0
                ? meta.pagoSena.monto
                : Number(reserva.monto_sena)
        montoAbonado =
            Number.isFinite(senaGuardada) && senaGuardada > 0
                ? Math.min(totalFinal, senaGuardada)
                : sena50
    }
    const saldoRestante = Math.max(0, totalFinal - montoAbonado)

    return {
        precioBaseServicio,
        adicionalesIds,
        montoAdicionales,
        subtotalAutomatico,
        usaPrecioManual,
        subtotalBruto,
        descuentoPct,
        montoDescuento,
        totalFinal,
        sena50,
        montoAbonado,
        saldoRestante,
        pagoSena: meta.pagoSena,
        pagoSaldo: meta.pagoSaldo
    }
}

export function normalizarMetodoPagoCanonico(
    metodo?: string | null
): 'local' | 'transferencia' | 'mp' | 'voucher' {
    const val = (metodo || '').trim().toLowerCase()
    if (val === 'transferencia') return 'transferencia'
    if (val === 'mp' || val === 'mercado pago' || val === 'mercadopago') return 'mp'
    if (val === 'voucher' || val.includes('gift')) return 'voucher'
    return 'local'
}

export function formatMetodoPagoLabel(metodo?: string | null): string {
    const canon = normalizarMetodoPagoCanonico(metodo)
    if (canon === 'transferencia') return 'Transferencia'
    if (canon === 'mp') return 'Mercado Pago'
    if (canon === 'voucher') return 'Voucher'
    return 'Efectivo'
}

/**
 * Devuelve los tramos reales de cobro (seña + saldo) de una reserva para:
 *  - Arqueo de caja exacto en Rendimiento (sin perder el medio de la seña)
 *  - Etiquetas legibles en Agenda y TurnoModal (ej: "Transferencia + Efectivo")
 */
export function obtenerDesglosePagosReserva(reserva: {
    id?: number
    servicio?: string | null
    descuento_aplicado?: number | null
    mp_preference_id?: string | null
    estado_pago?: string | null
    metodo_pago?: string | null
    monto_sena?: number | null
}): {
    tramos: { tipo: 'sena' | 'saldo' | 'total'; monto: number; metodo: 'local' | 'transferencia' | 'mp' | 'voucher' }[]
    esCombinado: boolean
    labelCorto: string
    detalleCompleto: string
} {
    const desglose = calcularDesgloseReserva(reserva)
    const estadoPago = reserva.estado_pago || 'pendiente'
    const metodoFallback = normalizarMetodoPagoCanonico(reserva.metodo_pago)

    if (estadoPago === 'pendiente') {
        return {
            tramos: [],
            esCombinado: false,
            labelCorto: formatMetodoPagoLabel(metodoFallback),
            detalleCompleto: ''
        }
    }

    if (estadoPago === 'pagado_sena') {
        const metodoSena = desglose.pagoSena?.metodo || metodoFallback
        const montoSena = desglose.montoAbonado
        return {
            tramos: montoSena > 0 ? [{ tipo: 'sena', monto: montoSena, metodo: metodoSena }] : [],
            esCombinado: false,
            labelCorto: formatMetodoPagoLabel(metodoSena),
            detalleCompleto:
                montoSena > 0
                    ? `Seña $${montoSena.toLocaleString('es-AR')} (${formatMetodoPagoLabel(metodoSena)})`
                    : ''
        }
    }

    // estadoPago === 'pagado_total'
    const pSena = desglose.pagoSena
    const pSaldo = desglose.pagoSaldo
    if (pSena && pSena.monto > 0 && pSaldo && pSaldo.monto > 0) {
        const esCombinado = pSena.metodo !== pSaldo.metodo
        const labelCorto = esCombinado
            ? `${formatMetodoPagoLabel(pSena.metodo)} + ${formatMetodoPagoLabel(pSaldo.metodo)}`
            : formatMetodoPagoLabel(pSaldo.metodo)
        const detalleCompleto = `Seña $${pSena.monto.toLocaleString('es-AR')} (${formatMetodoPagoLabel(pSena.metodo)}) + Saldo $${pSaldo.monto.toLocaleString('es-AR')} (${formatMetodoPagoLabel(pSaldo.metodo)})`
        return {
            tramos: [
                { tipo: 'sena', monto: pSena.monto, metodo: pSena.metodo },
                { tipo: 'saldo', monto: pSaldo.monto, metodo: pSaldo.metodo }
            ],
            esCombinado,
            labelCorto,
            detalleCompleto
        }
    }

    const metodoUnico = pSaldo?.metodo || pSena?.metodo || metodoFallback
    const montoTotal = desglose.totalFinal
    return {
        tramos: montoTotal > 0 ? [{ tipo: 'total', monto: montoTotal, metodo: metodoUnico }] : [],
        esCombinado: false,
        labelCorto: formatMetodoPagoLabel(metodoUnico),
        detalleCompleto:
            montoTotal > 0
                ? `$${montoTotal.toLocaleString('es-AR')} (${formatMetodoPagoLabel(metodoUnico)})`
                : formatMetodoPagoLabel(metodoUnico)
    }
}

/**
 * Identifica de forma unificada si una reserva corresponde a una Gift Card / Voucher de Regalo
 * y extrae su código y monto de extras fuera del regalo (para UI y mensajes WhatsApp sin revelar el precio del regalo).
 */
export function obtenerInfoGiftCardReserva(reserva: {
    id?: number
    metodo_pago?: string | null
    mp_preference_id?: string | null
    notas_turno?: string | null
}): {
    esGiftCard: boolean
    codigo?: string
    montoExtrasFueraGc: number
    extrasLabels: string[]
} {
    const meta = parseReservaMeta(reserva.mp_preference_id, reserva.id)
    const notas = (meta.notasTurno || reserva.notas_turno || '').trim()
    const matchCodigo = notas.match(/GC-[A-Z0-9]{4,12}/i)
    const codigo = (meta.giftCardCodigo || matchCodigo?.[0] || '').toUpperCase() || undefined
    const metodoNorm = (reserva.metodo_pago || '').trim().toLowerCase()
    const esGiftCard =
        Boolean(codigo) ||
        metodoNorm === 'voucher' ||
        notas.toLowerCase().includes('gift card') ||
        notas.toLowerCase().includes('voucher')
    const extrasIds = Array.isArray(meta.adicionalesExtrasGc) ? meta.adicionalesExtrasGc : []
    const montoExtrasFueraGc = Number(meta.montoExtrasFueraGc || 0)
    return {
        esGiftCard,
        codigo,
        montoExtrasFueraGc,
        extrasLabels: obtenerLabelsAdicionales(extrasIds)
    }
}

/**
 * Detecta si un turno corresponde a una Gift Card "Servicio de Manicuría a Elección"
 * cuyo precio/cobro todavía está pendiente de definir o informar al cliente.
 */
export function esGiftCardEleccionPendienteCobro(
    reserva: {
        servicio?: string | null
        metodo_pago?: string | null
        estado_pago?: string | null
        celular?: string | null
        nombre?: string | null
        mp_preference_id?: string | null
        id?: number
    },
    giftCards?: Array<{
        codigo?: string
        servicio?: string
        celular_destino?: string
        celular_comprador?: string
        para_nombre?: string
        cobro_pendiente_eleccion?: boolean
        pagado?: boolean
        estado?: string
    }>
): boolean {
    if (reserva.estado_pago === 'pagado_total') return false
    const meta = parseReservaMeta(reserva.mp_preference_id, reserva.id)
    const notas = (meta.notasTurno || '').toLowerCase()
    const srv = (reserva.servicio || '').toLowerCase()
    const esVoucher =
        (reserva.metodo_pago || '').toLowerCase() === 'voucher' ||
        notas.includes('gift card') ||
        notas.includes('voucher')

    if (esVoucher && (srv.includes('a elección') || srv.includes('a eleccion'))) {
        return true
    }

    if (!giftCards || giftCards.length === 0) return false

    const esGcEleccionPendiente = (g: NonNullable<typeof giftCards>[number]) =>
        Boolean(g.cobro_pendiente_eleccion) ||
        (g.pagado !== true &&
            (g.servicio || '').toLowerCase().includes('elecci'))

    if (meta.giftCardCodigo) {
        const codMeta = meta.giftCardCodigo.toUpperCase()
        const gcMeta = giftCards.find(g => (g.codigo || '').toUpperCase() === codMeta)
        if (gcMeta) return esGcEleccionPendiente(gcMeta)
    }

    const matchCodigo = (meta.notasTurno || '').match(/GC-[A-Z0-9]{4,12}/i)
    if (matchCodigo) {
        const cod = matchCodigo[0].toUpperCase()
        const gc = giftCards.find(g => (g.codigo || '').toUpperCase() === cod)
        if (gc && esGcEleccionPendiente(gc)) return true
    }

    if (esVoucher) {
        const celNorm = normalizarCelular(reserva.celular)
        const nomNorm = (reserva.nombre || '').trim().toLowerCase()
        return giftCards.some(g => {
            if (!esGcEleccionPendiente(g)) return false
            if (celNorm.length >= 8 && celNorm !== '3813013850') {
                if (
                    normalizarCelular(g.celular_destino) === celNorm ||
                    normalizarCelular(g.celular_comprador) === celNorm
                ) {
                    return true
                }
            }
            if (nomNorm && (g.para_nombre || '').trim().toLowerCase() === nomNorm) {
                return true
            }
            return false
        })
    }

    return false
}
