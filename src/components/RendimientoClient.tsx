'use client'

import React, { useState, useMemo, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import {
    AreaChart,
    Area,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ResponsiveContainer
} from 'recharts'
import {
    TrendingUp,
    Users,
    CalendarDays,
    DollarSign,
    Sparkles,
    CheckCircle2,
    Receipt,
    Flame,
    Search,
    MessageCircle,
    Layers,
    Wallet,
    CreditCard,
    AlertTriangle,
    Clock,
    Ban,
    Gift,
    Download,
    Filter,
    X,
    ChevronLeft,
    ChevronRight,
    ChevronsLeft,
    ChevronsRight
} from 'lucide-react'
import {
    calcularDesgloseReserva,
    calcularTotalAdicionales,
    getPartesAhoraArgentina,
    getEstadoEfectivo,
    obtenerLabelsAdicionales,
    formatMetodoPagoLabel,
    obtenerDesglosePagosReserva,
    celularParaWhatsapp,
    normalizarCelular
} from '@/lib/utils'
import { suscribirCambiosRealtime } from '@/lib/realtime'
import type { GiftCardEmitida } from '@/lib/reservas-server'
import {
    PlantillasWhatsAppMap,
    construirUrlWhatsApp,
    obtenerFirmaSalon,
    renderizarPlantillaWhatsApp
} from '@/lib/whatsapp-templates'

interface RendimientoClientProps {
    reservas: any[]
    giftCards?: GiftCardEmitida[]
    nombreNegocio?: string
    plantillasWhatsapp?: PlantillasWhatsAppMap
}

export type TipoFiltroPeriodo =
    | 'hoy'
    | 'semana_actual'
    | 'semana_anterior'
    | 'quincena'
    | 'mes_actual'
    | 'mes_anterior'
    | 'personalizado'
    | 'todos'

type MedioPagoNorm = 'efectivo' | 'transferencia' | 'mp' | 'voucher'

interface MovimientoFinanciero {
    uid: string
    tipo: 'turno' | 'gift_card'
    fecha: string
    horario: string
    tituloPersona: string
    nombreContacto?: string
    subtituloPersona?: string
    celular: string
    codigoGc?: string
    servicio: string
    adicionales: string[]
    montoAdicionales: number
    montoDescuento: number
    totalOperacion: number
    cobradoReal: number
    saldoPendiente: number
    tieneSena: boolean
    estadoGrupo: 'cobrado' | 'pendiente' | 'baja'
    estadoEtiqueta: string
    estadoRaw: string
    estadoPago: string
    metodoPago: MedioPagoNorm
    metodoPagoLabel: string
    validoHasta?: string
}

const NOMBRES_MESES = [
    'Enero',
    'Febrero',
    'Marzo',
    'Abril',
    'Mayo',
    'Junio',
    'Julio',
    'Agosto',
    'Septiembre',
    'Octubre',
    'Noviembre',
    'Diciembre'
]

const MESES_CORTO = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']
const DIAS_CORTO = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']
const DIAS_COMPLETO = [
    'Domingo',
    'Lunes',
    'Martes',
    'Miércoles',
    'Jueves',
    'Viernes',
    'Sábado'
]

function formatYYYYMMDD(d: Date): string {
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${y}-${m}-${day}`
}

function formatearDiaMes(d: Date): string {
    const day = String(d.getDate()).padStart(2, '0')
    const m = String(d.getMonth() + 1).padStart(2, '0')
    return `${day}/${m}`
}

function normalizarMedioPago(raw?: string | null): MedioPagoNorm {
    const mp = (raw || 'efectivo').trim().toLowerCase()
    if (mp === 'voucher') return 'voucher'
    if (mp === 'mp' || mp.includes('mercadopago') || mp.includes('mercado pago')) return 'mp'
    if (mp.includes('transf') || mp.includes('banco')) return 'transferencia'
    return 'efectivo'
}

function extraerFechaArgDesdeIso(iso?: string | null): { fecha: string; hora: string } | null {
    if (!iso) return null
    const dt = new Date(iso)
    if (isNaN(dt.getTime())) return null
    const argMs = dt.getTime() - 3 * 3600 * 1000
    const argDt = new Date(argMs)
    const isoArg = argDt.toISOString()
    return {
        fecha: isoArg.slice(0, 10),
        hora: isoArg.slice(11, 16)
    }
}

/**
 * Escapa valores CSV previniendo CSV Formula Injection (OWASP).
 */
function escaparCeldaCsv(val: string | number): string {
    let str = String(val ?? '')
    if (/^[=+\-@\t\r]/.test(str)) {
        str = `'${str}`
    }
    if (str.includes('"') || str.includes(';') || str.includes('\n')) {
        str = `"${str.replace(/"/g, '""')}"`
    }
    return str
}

export default function RendimientoClient({
    reservas,
    giftCards = [],
    nombreNegocio = 'Pintaditas Nails Art',
    plantillasWhatsapp
}: RendimientoClientProps) {
    const router = useRouter()
    const [filtro, setFiltro] = useState<TipoFiltroPeriodo>('semana_actual')
    const [fechaDesdeCustom, setFechaDesdeCustom] = useState<string>(() => {
        const p = getPartesAhoraArgentina()
        return `${p.year}-${String(p.month).padStart(2, '0')}-01`
    })
    const [fechaHastaCustom, setFechaHastaCustom] = useState<string>(() => {
        const p = getPartesAhoraArgentina()
        return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`
    })

    // Filtros combinables de la tabla unificada
    const [busqueda, setBusqueda] = useState('')
    const [filtroTipo, setFiltroTipo] = useState<'todos' | 'turnos' | 'senas' | 'gift_cards'>('todos')
    const [filtroEstado, setFiltroEstado] = useState<'todos' | 'cobrado' | 'pendiente' | 'baja'>('todos')
    const [filtroMedio, setFiltroMedio] = useState<'todos' | MedioPagoNorm>('todos')

    // Paginación de la tabla unificada
    const [paginaActual, setPaginaActual] = useState(1)
    const [registrosPorPagina, setRegistrosPorPagina] = useState<number>(10)

    // Sincronización en tiempo real ante cambios de reservas o Gift Cards (con debounce)
    useEffect(() => {
        let timer: ReturnType<typeof setTimeout> | null = null
        const unsub = suscribirCambiosRealtime(evento => {
            if (
                [
                    'reservas',
                    'reserva_nueva',
                    'reserva_actualizada',
                    'reserva_eliminada',
                    'gift_card_actualizada',
                    'all'
                ].includes(evento.tipo)
            ) {
                if (timer) clearTimeout(timer)
                timer = setTimeout(() => {
                    router.refresh()
                }, 400)
            }
        })
        return () => {
            if (timer) clearTimeout(timer)
            unsub()
        }
    }, [router])

    const stats = useMemo(() => {
        const p = getPartesAhoraArgentina()
        const hoyArg = new Date(p.year, p.month - 1, p.day, 12, 0, 0)
        const hoyISO = formatYYYYMMDD(hoyArg)
        const dayOfWeek = hoyArg.getDay()
        const diffALunes = dayOfWeek === 0 ? 6 : dayOfWeek - 1

        let inicio: Date
        let fin: Date
        let labelPeriodo: string

        switch (filtro) {
            case 'hoy': {
                inicio = new Date(hoyArg)
                fin = new Date(hoyArg)
                labelPeriodo = `Hoy: ${DIAS_COMPLETO[hoyArg.getDay()]} ${formatearDiaMes(hoyArg)}/${hoyArg.getFullYear()}`
                break
            }

            case 'semana_actual': {
                inicio = new Date(
                    hoyArg.getFullYear(),
                    hoyArg.getMonth(),
                    hoyArg.getDate() - diffALunes,
                    12,
                    0,
                    0
                )
                fin = new Date(
                    inicio.getFullYear(),
                    inicio.getMonth(),
                    inicio.getDate() + 6,
                    12,
                    0,
                    0
                )
                labelPeriodo = `Semana actual: Lun ${formatearDiaMes(inicio)} al Dom ${formatearDiaMes(fin)}`
                break
            }

            case 'semana_anterior': {
                const lunesActual = new Date(
                    hoyArg.getFullYear(),
                    hoyArg.getMonth(),
                    hoyArg.getDate() - diffALunes,
                    12,
                    0,
                    0
                )
                inicio = new Date(
                    lunesActual.getFullYear(),
                    lunesActual.getMonth(),
                    lunesActual.getDate() - 7,
                    12,
                    0,
                    0
                )
                fin = new Date(
                    inicio.getFullYear(),
                    inicio.getMonth(),
                    inicio.getDate() + 6,
                    12,
                    0,
                    0
                )
                labelPeriodo = `Semana anterior: Lun ${formatearDiaMes(inicio)} al Dom ${formatearDiaMes(fin)}`
                break
            }

            case 'quincena': {
                const y = hoyArg.getFullYear()
                const m = hoyArg.getMonth()
                if (p.day <= 15) {
                    inicio = new Date(y, m, 1, 12, 0, 0)
                    fin = new Date(y, m, 15, 12, 0, 0)
                    labelPeriodo = `1ª Quincena: 01/${String(m + 1).padStart(2, '0')} al 15/${String(m + 1).padStart(2, '0')}`
                } else {
                    inicio = new Date(y, m, 16, 12, 0, 0)
                    const ultDia = new Date(y, m + 1, 0, 12, 0, 0).getDate()
                    fin = new Date(y, m, ultDia, 12, 0, 0)
                    labelPeriodo = `2ª Quincena: 16/${String(m + 1).padStart(2, '0')} al ${ultDia}/${String(m + 1).padStart(2, '0')}`
                }
                break
            }

            case 'mes_actual': {
                const y = hoyArg.getFullYear()
                const m = hoyArg.getMonth()
                inicio = new Date(y, m, 1, 12, 0, 0)
                const ultDia = new Date(y, m + 1, 0, 12, 0, 0).getDate()
                fin = new Date(y, m, ultDia, 12, 0, 0)
                labelPeriodo = `Mes en curso: ${NOMBRES_MESES[m]} (${formatearDiaMes(inicio)} al ${formatearDiaMes(fin)})`
                break
            }

            case 'mes_anterior': {
                const y = hoyArg.getFullYear()
                const mAnt = hoyArg.getMonth() - 1
                inicio = new Date(y, mAnt, 1, 12, 0, 0)
                const ultDia = new Date(y, mAnt + 1, 0, 12, 0, 0).getDate()
                fin = new Date(y, mAnt, ultDia, 12, 0, 0)
                labelPeriodo = `Mes anterior: ${NOMBRES_MESES[inicio.getMonth()]} (${formatearDiaMes(inicio)} al ${formatearDiaMes(fin)})`
                break
            }

            case 'personalizado': {
                const d1 = /^\d{4}-\d{2}-\d{2}$/.test(fechaDesdeCustom) ? fechaDesdeCustom : hoyISO
                const d2 = /^\d{4}-\d{2}-\d{2}$/.test(fechaHastaCustom) ? fechaHastaCustom : hoyISO
                const [sStr, eStr] = d1 <= d2 ? [d1, d2] : [d2, d1]
                const [y1, m1, day1] = sStr.split('-').map(Number)
                const [y2, m2, day2] = eStr.split('-').map(Number)
                inicio = new Date(y1, m1 - 1, day1, 12, 0, 0)
                fin = new Date(y2, m2 - 1, day2, 12, 0, 0)
                labelPeriodo = `Personalizado: ${formatearDiaMes(inicio)}/${y1} al ${formatearDiaMes(fin)}/${y2}`
                break
            }

            case 'todos': {
                const fechasReservas = (reservas || []).map(r => r.fecha).filter(Boolean)
                const fechasGcs = (giftCards || [])
                    .map(g => extraerFechaArgDesdeIso(g.cobrado_en || g.creado_en)?.fecha)
                    .filter((f): f is string => Boolean(f))
                const todasFechas = [...fechasReservas, ...fechasGcs].sort()

                if (todasFechas.length > 0) {
                    const [y1, m1, d1] = todasFechas[0].split('-').map(Number)
                    const [y2, m2, d2] = todasFechas[todasFechas.length - 1].split('-').map(Number)
                    inicio = new Date(y1, m1 - 1, d1, 12, 0, 0)
                    fin = new Date(y2, m2 - 1, d2, 12, 0, 0)
                } else {
                    inicio = new Date(hoyArg)
                    fin = new Date(hoyArg)
                }
                labelPeriodo = `Historial Completo (${reservas.length} turnos · ${giftCards.length} Gift Cards)`
                break
            }
        }

        const startISO = formatYYYYMMDD(inicio)
        const endISO = formatYYYYMMDD(fin)

        // Pre-cargar días para el gráfico
        const daysMap = new Map<
            string,
            {
                cobrado: number
                proyectado: number
                label: string
                fecha: string
            }
        >()

        if (filtro === 'hoy') {
            const BLOQUES_HOY = [
                '08:30',
                '10:00',
                '11:30',
                '13:30',
                '15:00',
                '16:30',
                '18:00',
                '21:00'
            ]
            for (const b of BLOQUES_HOY) {
                daysMap.set(b, {
                    cobrado: 0,
                    proyectado: 0,
                    label: `${b} hs`,
                    fecha: hoyISO
                })
            }
        }

        const diffDias = Math.round((fin.getTime() - inicio.getTime()) / (1000 * 60 * 60 * 24))
        const agruparPorMes = filtro !== 'hoy' && diffDias > 62

        if (filtro !== 'hoy' && !agruparPorMes) {
            const cursor = new Date(inicio)
            while (cursor <= fin) {
                const fStr = formatYYYYMMDD(cursor)
                const diaNombre = DIAS_CORTO[cursor.getDay()]
                const label =
                    filtro === 'semana_actual' || filtro === 'semana_anterior'
                        ? `${diaNombre} ${formatearDiaMes(cursor)}`
                        : formatearDiaMes(cursor)

                daysMap.set(fStr, {
                    cobrado: 0,
                    proyectado: 0,
                    label,
                    fecha: fStr
                })
                cursor.setDate(cursor.getDate() + 1)
            }
        }

        const acumularEnChart = (
            fechaStr: string,
            horaStr: string,
            montoCobrado: number,
            montoProyectado: number
        ) => {
            if (filtro === 'hoy') {
                const h = (horaStr || '10:00').substring(0, 5)
                let slotKey = h
                if (!daysMap.has(slotKey)) {
                    const keys = Array.from(daysMap.keys())
                    slotKey = keys.find(k => k >= h) || keys[keys.length - 1]
                }
                const entry = daysMap.get(slotKey)
                if (entry) {
                    entry.cobrado += montoCobrado
                    entry.proyectado += montoProyectado
                }
            } else if (agruparPorMes) {
                const [y, m] = fechaStr.split('-')
                const mesKey = `${y}-${m}`
                let entry = daysMap.get(mesKey)
                if (!entry) {
                    const mesIdx = Math.max(0, Math.min(11, parseInt(m, 10) - 1))
                    entry = {
                        cobrado: 0,
                        proyectado: 0,
                        label: `${MESES_CORTO[mesIdx]} ${y.slice(-2)}`,
                        fecha: mesKey
                    }
                    daysMap.set(mesKey, entry)
                }
                entry.cobrado += montoCobrado
                entry.proyectado += montoProyectado
            } else {
                let entry = daysMap.get(fechaStr)
                if (!entry) {
                    const [, m, d] = fechaStr.split('-')
                    entry = {
                        cobrado: 0,
                        proyectado: 0,
                        label: `${d}/${m}`,
                        fecha: fechaStr
                    }
                    daysMap.set(fechaStr, entry)
                }
                entry.cobrado += montoCobrado
                entry.proyectado += montoProyectado
            }
        }

        const sumarArqueo = (medio: MedioPagoNorm, monto: number) => {
            if (monto <= 0) return
            if (medio === 'efectivo') cobradoEfectivo += monto
            else if (medio === 'transferencia') cobradoTransferencia += monto
            else if (medio === 'mp') cobradoMP += monto
            else if (medio === 'voucher') cobradoVoucher += monto
        }

        // Contadores de Caja Real (dinero efectivamente ingresado, SIN doble conteo)
        let turnosCompletadosCaja = 0
        let turnosCompletadosCount = 0
        let turnosCompletadosCobradosCount = 0
        let totalAdicionalesCobrado = 0
        let totalDescuentosCobrado = 0

        // Arqueo real por medio de pago (Efectivo + Transferencia + MP = cajaRealCobrada)
        let cobradoEfectivo = 0
        let cobradoTransferencia = 0
        let cobradoMP = 0
        let cobradoVoucher = 0 // Informativo: canjes de Gift Card (ya cobrados al vender la GC)

        // Agenda activa (confirmados + pendientes + reprogramar)
        let senasCobradasAgenda = 0
        let senasCobradasCount = 0
        let saldoPendienteAgenda = 0
        let turnosEnAgendaCount = 0

        // Bajas (ausentes + cancelados)
        let ingresosPerdidos = 0
        let ausentesCount = 0
        let canceladosCount = 0

        const serviciosCobradosMap = new Map<string, { count: number; ingresos: number }>()
        const clientasAtendidasSet = new Set<string>()
        const movimientos: MovimientoFinanciero[] = []

        // 1. Procesar Reservas del período
        const reservasPeriodo = (reservas || []).filter(
            r => r.fecha && r.fecha >= startISO && r.fecha <= endISO
        )

        for (const r of reservasPeriodo) {
            const estadoReal = getEstadoEfectivo(r)
            const desglose = calcularDesgloseReserva(r)
            const medio = normalizarMedioPago(r.metodo_pago)
            const horaLimpia = (r.horario || '10:00').replace(/^~/, '').split('#')[0].substring(0, 5)
            const servicioLimpio = (r.servicio || 'Servicio').split('(')[0].trim()

            let cobradoRealRow = 0
            let saldoPendienteRow = 0
            const pagosRes = obtenerDesglosePagosReserva(r)
            let estadoGrupo: 'cobrado' | 'pendiente' | 'baja' = 'pendiente'
            let estadoEtiqueta = 'Por Atender'
            let tieneSenaRow = false

            if (estadoReal === 'completado') {
                turnosCompletadosCount++
                estadoGrupo = 'cobrado'
                estadoEtiqueta =
                    medio === 'voucher' && !pagosRes.esCombinado
                        ? 'Canjeado (Voucher)'
                        : 'Cobrado'

                // Acreditar cada tramo en su medio real (soporta pagos combinados Seña + Saldo)
                let cobradoEfectivoReal = 0
                if (pagosRes.tramos.length > 0) {
                    for (const t of pagosRes.tramos) {
                        if (t.metodo === 'voucher') {
                            cobradoVoucher += t.monto
                        } else {
                            sumarArqueo(normalizarMedioPago(t.metodo), t.monto)
                            cobradoEfectivoReal += t.monto
                        }
                    }
                } else if (medio === 'voucher') {
                    cobradoVoucher += desglose.totalFinal
                } else {
                    sumarArqueo(medio, desglose.totalFinal)
                    cobradoEfectivoReal = desglose.totalFinal
                }

                if (cobradoEfectivoReal > 0) {
                    turnosCompletadosCobradosCount++
                    turnosCompletadosCaja += cobradoEfectivoReal
                    totalAdicionalesCobrado += desglose.montoAdicionales
                    totalDescuentosCobrado += desglose.montoDescuento
                    cobradoRealRow = cobradoEfectivoReal
                    acumularEnChart(r.fecha, horaLimpia, cobradoEfectivoReal, 0)

                    const sActual = serviciosCobradosMap.get(servicioLimpio) || {
                        count: 0,
                        ingresos: 0
                    }
                    sActual.count++
                    sActual.ingresos += cobradoEfectivoReal
                    serviciosCobradosMap.set(servicioLimpio, sActual)
                } else {
                    cobradoRealRow = 0
                }

                const idClienta =
                    normalizarCelular(r.celular) || (r.nombre || '').trim().toLowerCase()
                if (idClienta) clientasAtendidasSet.add(idClienta)
            } else if (estadoReal === 'confirmado' || estadoReal === 'pendiente') {
                turnosEnAgendaCount++
                estadoGrupo = 'pendiente'
                estadoEtiqueta = estadoReal === 'pendiente' ? 'Pendiente' : 'Por Atender'

                if (
                    (r.estado_pago === 'pagado_sena' || r.estado_pago === 'pagado_total') &&
                    desglose.montoAbonado > 0
                ) {
                    let abonadoRealNoVoucher = 0
                    for (const t of pagosRes.tramos) {
                        if (t.metodo !== 'voucher') {
                            sumarArqueo(normalizarMedioPago(t.metodo), t.monto)
                            abonadoRealNoVoucher += t.monto
                        }
                    }
                    if (abonadoRealNoVoucher > 0) {
                        tieneSenaRow = true
                        senasCobradasCount++
                        senasCobradasAgenda += abonadoRealNoVoucher
                        cobradoRealRow = abonadoRealNoVoucher
                    }
                }
                const saldoAgendaTurno =
                    medio === 'voucher' && r.estado_pago === 'pagado_total'
                        ? 0
                        : desglose.saldoRestante
                saldoPendienteAgenda += saldoAgendaTurno
                saldoPendienteRow = saldoAgendaTurno

                acumularEnChart(r.fecha, horaLimpia, cobradoRealRow, saldoAgendaTurno)
            } else if (
                estadoReal === 'ausente' ||
                estadoReal === 'cancelado' ||
                estadoReal === 'rechazado'
            ) {
                if (estadoReal === 'ausente') {
                    ausentesCount++
                    estadoEtiqueta = 'Ausente'
                } else {
                    canceladosCount++
                    estadoEtiqueta = estadoReal === 'rechazado' ? 'Rechazado' : 'Cancelado'
                }
                estadoGrupo = 'baja'

                // Si un turno ausente o cancelado retuvo seña/pago, ese dinero ingresó a caja
                if (
                    (r.estado_pago === 'pagado_sena' || r.estado_pago === 'pagado_total') &&
                    desglose.montoAbonado > 0 &&
                    medio !== 'voucher'
                ) {
                    tieneSenaRow = true
                    senasCobradasCount++
                    senasCobradasAgenda += desglose.montoAbonado
                    sumarArqueo(medio, desglose.montoAbonado)
                    cobradoRealRow = desglose.montoAbonado
                    acumularEnChart(r.fecha, horaLimpia, desglose.montoAbonado, 0)
                }
                // Pérdida neta (descontando cualquier seña retenida)
                ingresosPerdidos += Math.max(0, desglose.totalFinal - cobradoRealRow)
            } else {
                // reprogramar: conserva señas ya cobradas y saldo pendiente coherente con KPIs
                estadoGrupo = 'pendiente'
                estadoEtiqueta = 'A Reprogramar'
                if (
                    (r.estado_pago === 'pagado_sena' || r.estado_pago === 'pagado_total') &&
                    desglose.montoAbonado > 0 &&
                    medio !== 'voucher'
                ) {
                    tieneSenaRow = true
                    senasCobradasCount++
                    senasCobradasAgenda += desglose.montoAbonado
                    sumarArqueo(medio, desglose.montoAbonado)
                    cobradoRealRow = desglose.montoAbonado
                }
                saldoPendienteAgenda += desglose.saldoRestante
                saldoPendienteRow = desglose.saldoRestante
                acumularEnChart(r.fecha, horaLimpia, cobradoRealRow, desglose.saldoRestante)
            }

            movimientos.push({
                uid: `turno-${r.id}`,
                tipo: 'turno',
                fecha: r.fecha,
                horario: horaLimpia,
                tituloPersona: r.nombre || 'Clienta sin nombre',
                celular: r.celular || '',
                servicio: servicioLimpio,
                adicionales: obtenerLabelsAdicionales(desglose.adicionalesIds),
                montoAdicionales: desglose.montoAdicionales,
                montoDescuento: desglose.montoDescuento,
                totalOperacion: desglose.totalFinal,
                cobradoReal: cobradoRealRow,
                saldoPendiente: saldoPendienteRow,
                tieneSena: tieneSenaRow,
                estadoGrupo,
                estadoEtiqueta,
                estadoRaw: estadoReal,
                estadoPago: r.estado_pago || 'pendiente',
                metodoPago: medio,
                metodoPagoLabel: pagosRes.esCombinado
                    ? pagosRes.labelCorto
                    : formatMetodoPagoLabel(r.metodo_pago)
            })
        }

        // 2. Procesar TODAS las Gift Cards del período (Cobradas + Pendientes de cobro + Canjeadas)
        let giftCardsCobradasTotal = 0
        let giftCardsCobradasCount = 0
        let giftCardsPendientesTotal = 0
        let giftCardsPendientesCount = 0
        let giftCardsCanjeadasCount = 0

        for (const g of giftCards) {
            const estaCobrada =
                g.pagado !== false &&
                !g.cobro_pendiente_eleccion &&
                (g.estado === 'activa' || g.estado === 'canjeada')
            const fechaInfo = extraerFechaArgDesdeIso(
                estaCobrada ? g.cobrado_en || g.creado_en : g.creado_en
            )
            if (!fechaInfo) continue
            if (fechaInfo.fecha < startISO || fechaInfo.fecha > endISO) continue

            const montoGc = Number(g.monto) || 0
            const medioGc = normalizarMedioPago(g.metodo_pago)
            const esCanjeada = g.estado === 'canjeada'

            if (esCanjeada) giftCardsCanjeadasCount++

            if (estaCobrada) {
                giftCardsCobradasCount++
                giftCardsCobradasTotal += montoGc
                sumarArqueo(medioGc, montoGc)
                acumularEnChart(fechaInfo.fecha, fechaInfo.hora, montoGc, 0)

                // Sumar al ranking si corresponde a un servicio concreto
                const srvGc = (g.servicio || '').trim()
                if (srvGc && srvGc !== 'Servicio de Manicuría a Elección' && montoGc > 0) {
                    const sActual = serviciosCobradosMap.get(srvGc) || { count: 0, ingresos: 0 }
                    sActual.count++
                    sActual.ingresos += montoGc
                    serviciosCobradosMap.set(srvGc, sActual)
                }
            } else {
                giftCardsPendientesCount++
                giftCardsPendientesTotal += montoGc
                acumularEnChart(fechaInfo.fecha, fechaInfo.hora, 0, montoGc)
            }

            movimientos.push({
                uid: `gc-${g.id}`,
                tipo: 'gift_card',
                fecha: fechaInfo.fecha,
                horario: fechaInfo.hora,
                tituloPersona: g.de_parte_de
                    ? `${g.de_parte_de} → ${g.para_nombre}`
                    : `Para: ${g.para_nombre}`,
                nombreContacto: g.celular_comprador
                    ? g.de_parte_de?.trim() || g.para_nombre
                    : g.para_nombre,
                subtituloPersona: g.de_parte_de
                    ? `Regalo para ${g.para_nombre}`
                    : 'Emitida en salón',
                celular: g.celular_comprador || g.celular_destino || '',
                codigoGc: g.codigo,
                servicio: g.servicio || 'Gift Card',
                adicionales:
                    g.adicionales_labels && g.adicionales_labels.length > 0
                        ? g.adicionales_labels
                        : obtenerLabelsAdicionales(g.adicionales),
                montoAdicionales: calcularTotalAdicionales(g.adicionales),
                montoDescuento: 0,
                totalOperacion: montoGc,
                cobradoReal: estaCobrada ? montoGc : 0,
                saldoPendiente: estaCobrada ? 0 : montoGc,
                tieneSena: false,
                estadoGrupo: estaCobrada ? 'cobrado' : 'pendiente',
                estadoEtiqueta: esCanjeada
                    ? estaCobrada
                        ? 'GC Canjeada'
                        : 'GC Canjeada (Pend. cobro)'
                    : estaCobrada
                      ? 'GC Cobrada'
                      : 'GC Pend. cobro',
                estadoRaw: g.estado,
                estadoPago: estaCobrada ? 'pagado_total' : 'pendiente',
                metodoPago: medioGc,
                metodoPagoLabel: formatMetodoPagoLabel(g.metodo_pago),
                validoHasta: g.valido_hasta
            })
        }

        // Ordenar movimientos cronológicamente (más recientes primero o cronológico por fecha/hora)
        movimientos.sort((a, b) => {
            if (a.fecha !== b.fecha) return b.fecha.localeCompare(a.fecha)
            return b.horario.localeCompare(a.horario)
        })

        // Totales Contables Exactos (Cero descuadres)
        const cajaRealCobrada =
            turnosCompletadosCaja + senasCobradasAgenda + giftCardsCobradasTotal
        const porCobrarTotal = saldoPendienteAgenda + giftCardsPendientesTotal
        const potencialTotal = cajaRealCobrada + porCobrarTotal

        const dataChart = Array.from(daysMap.values())
            .sort((a, b) => a.fecha.localeCompare(b.fecha))
            .map(item => ({
                name: item.label,
                fecha: item.fecha,
                cobrado: item.cobrado,
                proyectado: item.proyectado
            }))

        const totalConResultado = turnosCompletadosCount + ausentesCount + canceladosCount
        const tasaCumplimiento =
            totalConResultado > 0
                ? Math.round((turnosCompletadosCount / totalConResultado) * 100)
                : 100

        const operacionesCobradasCount = turnosCompletadosCobradosCount + giftCardsCobradasCount
        const ticketPromedioCobrado =
            operacionesCobradasCount > 0
                ? Math.round(
                      (turnosCompletadosCaja + giftCardsCobradasTotal) / operacionesCobradasCount
                  )
                : 0

        const totalServiciosRanking = Array.from(serviciosCobradosMap.values()).reduce(
            (acc, s) => acc + s.ingresos,
            0
        )
        const rankingServicios = Array.from(serviciosCobradosMap.entries())
            .map(([nombre, data]) => ({
                nombre,
                count: data.count,
                ingresos: data.ingresos,
                porcentaje:
                    totalServiciosRanking > 0
                        ? Math.round((data.ingresos / totalServiciosRanking) * 100)
                        : 0
            }))
            .sort((a, b) => b.ingresos - a.ingresos)

        return {
            cajaRealCobrada,
            turnosCompletadosCaja,
            turnosCompletadosCount,
            turnosCompletadosCobradosCount,
            totalAdicionalesCobrado,
            totalDescuentosCobrado,
            cobradoEfectivo,
            cobradoTransferencia,
            cobradoMP,
            cobradoVoucher,
            senasCobradasAgenda,
            senasCobradasCount,
            saldoPendienteAgenda,
            turnosEnAgendaCount,
            giftCardsCobradasTotal,
            giftCardsCobradasCount,
            giftCardsPendientesTotal,
            giftCardsPendientesCount,
            giftCardsCanjeadasCount,
            porCobrarTotal,
            potencialTotal,
            ingresosPerdidos,
            ausentesCount,
            canceladosCount,
            tasaCumplimiento,
            ticketPromedioCobrado,
            clientasAtendidasReales: clientasAtendidasSet.size,
            dataChart,
            rankingServicios,
            movimientos,
            labelPeriodo,
            rangoTexto:
                filtro === 'hoy'
                    ? formatearDiaMes(inicio)
                    : `${formatearDiaMes(inicio)} al ${formatearDiaMes(fin)}`,
            countTurnos: movimientos.filter(m => m.tipo === 'turno').length,
            countSenas: movimientos.filter(m => m.tieneSena).length,
            countGiftCards: movimientos.filter(m => m.tipo === 'gift_card').length,
            countCobrados: movimientos.filter(m => m.estadoGrupo === 'cobrado').length,
            countPendientes: movimientos.filter(m => m.estadoGrupo === 'pendiente').length,
            countBajas: movimientos.filter(m => m.estadoGrupo === 'baja').length
        }
    }, [reservas, giftCards, filtro, fechaDesdeCustom, fechaHastaCustom])

    // Aplicar filtros combinados (Tipo + Estado + Medio de Pago + Buscador)
    const movimientosFiltrados = useMemo(() => {
        const q = busqueda.trim().toLowerCase()
        return stats.movimientos.filter(m => {
            if (filtroTipo === 'turnos' && m.tipo !== 'turno') return false
            if (filtroTipo === 'senas' && !m.tieneSena) return false
            if (filtroTipo === 'gift_cards' && m.tipo !== 'gift_card') return false

            if (filtroEstado !== 'todos' && m.estadoGrupo !== filtroEstado) return false
            if (filtroMedio !== 'todos' && m.metodoPago !== filtroMedio) return false

            if (q) {
                const hayMatch =
                    m.tituloPersona.toLowerCase().includes(q) ||
                    (m.subtituloPersona || '').toLowerCase().includes(q) ||
                    m.servicio.toLowerCase().includes(q) ||
                    (m.codigoGc || '').toLowerCase().includes(q) ||
                    m.fecha.includes(q) ||
                    m.celular.includes(q)
                if (!hayMatch) return false
            }
            return true
        })
    }, [stats.movimientos, filtroTipo, filtroEstado, filtroMedio, busqueda])

    const totalesFiltrados = useMemo(() => {
        return movimientosFiltrados.reduce(
            (acc, m) => ({
                cobrado: acc.cobrado + m.cobradoReal,
                pendiente: acc.pendiente + m.saldoPendiente,
                total: acc.total + m.totalOperacion
            }),
            { cobrado: 0, pendiente: 0, total: 0 }
        )
    }, [movimientosFiltrados])

    // Resetear a página 1 cuando cambian filtros, búsqueda o cantidad por página
    useEffect(() => {
        setPaginaActual(1)
    }, [
        filtro,
        fechaDesdeCustom,
        fechaHastaCustom,
        filtroTipo,
        filtroEstado,
        filtroMedio,
        busqueda,
        registrosPorPagina
    ])

    const totalRegistros = movimientosFiltrados.length
    const totalPaginas = Math.max(1, Math.ceil(totalRegistros / registrosPorPagina))
    const paginaSegura = Math.min(paginaActual, totalPaginas)
    const inicioIndice = (paginaSegura - 1) * registrosPorPagina
    const finIndice = Math.min(inicioIndice + registrosPorPagina, totalRegistros)

    const movimientosPaginados = useMemo(
        () => movimientosFiltrados.slice(inicioIndice, finIndice),
        [movimientosFiltrados, inicioIndice, finIndice]
    )

    const paginasVisibles = useMemo(() => {
        const maxBotones = 5
        let start = Math.max(1, paginaSegura - Math.floor(maxBotones / 2))
        const end = Math.min(totalPaginas, start + maxBotones - 1)
        if (end - start + 1 < maxBotones) {
            start = Math.max(1, end - maxBotones + 1)
        }
        const arr: number[] = []
        for (let i = start; i <= end; i++) arr.push(i)
        return arr
    }, [paginaSegura, totalPaginas])

    const hayFiltrosActivos =
        filtroTipo !== 'todos' ||
        filtroEstado !== 'todos' ||
        filtroMedio !== 'todos' ||
        busqueda.trim() !== ''

    const limpiarFiltros = () => {
        setFiltroTipo('todos')
        setFiltroEstado('todos')
        setFiltroMedio('todos')
        setBusqueda('')
    }

    const exportarCsv = () => {
        const headers = [
            'Fecha',
            'Hora',
            'Tipo',
            'Codigo',
            'Clienta / Comprador',
            'Telefono',
            'Servicio',
            'Estado',
            'Medio de Pago',
            'Total Operacion ($)',
            'Cobrado Real ($)',
            'Saldo Pendiente ($)'
        ]
        const rows = movimientosFiltrados.map(m => [
            m.fecha.split('-').reverse().join('/'),
            m.horario,
            m.tipo === 'gift_card' ? 'Gift Card' : 'Turno',
            m.codigoGc || '',
            m.tituloPersona,
            m.celular,
            m.servicio,
            m.estadoEtiqueta,
            m.metodoPagoLabel,
            m.totalOperacion,
            m.cobradoReal,
            m.saldoPendiente
        ])
        const csvLines = [
            headers.map(escaparCeldaCsv).join(';'),
            ...rows.map(r => r.map(escaparCeldaCsv).join(';'))
        ]
        const blob = new Blob(['\uFEFF' + csvLines.join('\n')], {
            type: 'text/csv;charset=utf-8;'
        })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `rendimiento-pintaditas-${filtro}.csv`
        a.click()
        URL.revokeObjectURL(url)
    }

    const pctEfectivo =
        stats.cajaRealCobrada > 0
            ? Math.round((stats.cobradoEfectivo / stats.cajaRealCobrada) * 100)
            : 0
    const pctTransf =
        stats.cajaRealCobrada > 0
            ? Math.round((stats.cobradoTransferencia / stats.cajaRealCobrada) * 100)
            : 0
    const pctMP =
        stats.cajaRealCobrada > 0
            ? Math.round((stats.cobradoMP / stats.cajaRealCobrada) * 100)
            : 0

    return (
        <div className="w-full space-y-6 animate-in fade-in duration-300">
            {/* Header del Panel de Rendimiento */}
            <div className="flex flex-col gap-3.5 pb-4 border-b border-stone-200/80">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                        <h2 className="text-2xl sm:text-3xl font-black text-stone-900 tracking-tight">
                            Panel de Rendimiento
                        </h2>
                        <p className="text-xs text-stone-500 font-medium mt-0.5">
                            Caja real cobrada, arqueo por medio de pago, agenda y Gift Cards unificados sin doble conteo.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-2 bg-rose-50/90 border border-rose-200/90 text-rose-800 text-xs sm:text-sm font-bold px-3.5 py-1.5 rounded-2xl shadow-2xs">
                            <CalendarDays className="w-4 h-4 text-rose-500 shrink-0" />
                            <span>{stats.labelPeriodo}</span>
                        </span>
                    </div>
                </div>

                {/* Barra de Filtros de Período */}
                <div className="bg-stone-100/90 p-1.5 rounded-2xl border border-stone-200/80 shadow-2xs flex flex-wrap items-center gap-1 sm:gap-1.5">
                    {(
                        [
                            { id: 'hoy', icon: '⚡', label: 'Hoy' },
                            { id: 'semana_actual', icon: '📅', label: 'Esta Semana' },
                            { id: 'semana_anterior', icon: '⏮️', label: 'Semana Anterior' },
                            { id: 'quincena', icon: '🌓', label: 'Quincena' },
                            { id: 'mes_actual', icon: '📆', label: 'Mes en Curso' },
                            { id: 'mes_anterior', icon: '🗓️', label: 'Mes Anterior' },
                            { id: 'personalizado', icon: '🔎', label: 'Personalizado' },
                            { id: 'todos', icon: '📚', label: 'Historial Completo' }
                        ] as { id: TipoFiltroPeriodo; icon: string; label: string }[]
                    ).map(btn => (
                        <button
                            key={btn.id}
                            type="button"
                            onClick={() => setFiltro(btn.id)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                                filtro === btn.id
                                    ? btn.id === 'todos'
                                        ? 'bg-stone-900 text-white shadow-xs'
                                        : 'bg-rose-500 text-white shadow-xs'
                                    : 'text-stone-600 hover:text-stone-900 hover:bg-stone-200/70'
                            }`}
                        >
                            <span>{btn.icon}</span>
                            <span>{btn.label}</span>
                        </button>
                    ))}
                </div>

                {/* Selector de Rango Personalizado */}
                {filtro === 'personalizado' && (
                    <div className="bg-white border border-rose-200 rounded-2xl p-3 flex flex-wrap items-center gap-3 shadow-2xs">
                        <span className="text-xs font-bold text-stone-700">Rango personalizado:</span>
                        <label className="flex items-center gap-1.5 text-xs font-semibold text-stone-600">
                            <span>Desde</span>
                            <input
                                type="date"
                                value={fechaDesdeCustom}
                                onChange={e => setFechaDesdeCustom(e.target.value)}
                                className="bg-stone-50 border border-stone-200 rounded-lg px-2.5 py-1 text-xs font-bold text-stone-900"
                            />
                        </label>
                        <label className="flex items-center gap-1.5 text-xs font-semibold text-stone-600">
                            <span>Hasta</span>
                            <input
                                type="date"
                                value={fechaHastaCustom}
                                onChange={e => setFechaHastaCustom(e.target.value)}
                                className="bg-stone-50 border border-stone-200 rounded-lg px-2.5 py-1 text-xs font-bold text-stone-900"
                            />
                        </label>
                    </div>
                )}
            </div>

            {/* 4 Tarjetas Principales de KPIs Financieros (Cuadre Exacto) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {/* 1. CAJA REAL COBRADA */}
                <div className="bg-white/95 backdrop-blur-sm border-2 border-emerald-300/80 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all relative overflow-hidden">
                    <div className="absolute top-0 right-0 w-24 h-24 bg-emerald-50 rounded-bl-full pointer-events-none -z-0" />
                    <div className="flex items-center justify-between mb-3 relative z-10">
                        <span className="text-xs font-black text-emerald-800 uppercase tracking-wider flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            Caja Real Cobrada
                        </span>
                        <div className="p-2 bg-emerald-100 text-emerald-700 rounded-xl">
                            <DollarSign className="w-4 h-4" />
                        </div>
                    </div>
                    <p className="text-2xl sm:text-3xl font-black text-emerald-950 leading-none relative z-10">
                        ${stats.cajaRealCobrada.toLocaleString('es-AR')}
                    </p>
                    <div className="mt-3 flex flex-col gap-1 text-[11px] font-semibold text-stone-600 border-t border-emerald-100 pt-2.5 relative z-10">
                        <div className="flex justify-between items-center">
                            <span className="text-emerald-700">💅 Turnos cobrados ({stats.turnosCompletadosCount}):</span>
                            <span className="font-bold text-stone-900">
                                ${stats.turnosCompletadosCaja.toLocaleString('es-AR')}
                            </span>
                        </div>
                        <div className="flex justify-between items-center text-[10px] text-violet-700 font-bold">
                            <span>✨ Señas cobradas ({stats.senasCobradasCount}):</span>
                            <span>+${stats.senasCobradasAgenda.toLocaleString('es-AR')}</span>
                        </div>
                        <div className="flex justify-between items-center text-[10px] text-rose-700 font-bold">
                            <span>🎁 Gift Cards cobradas ({stats.giftCardsCobradasCount}):</span>
                            <span>+${stats.giftCardsCobradasTotal.toLocaleString('es-AR')}</span>
                        </div>
                    </div>
                </div>

                {/* 2. ARQUEO DE CAJA REAL POR MEDIO DE PAGO */}
                <div className="bg-white/95 backdrop-blur-sm border border-stone-200/80 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all">
                    <div className="flex items-center justify-between mb-3">
                        <span className="text-xs font-bold text-stone-500 uppercase tracking-wider flex items-center gap-1.5">
                            <Wallet className="w-3.5 h-3.5 text-indigo-500" />
                            Arqueo por Medio
                        </span>
                        <div className="p-2 bg-indigo-50 text-indigo-600 rounded-xl border border-indigo-100">
                            <CreditCard className="w-4 h-4" />
                        </div>
                    </div>
                    <div className="space-y-1.5">
                        <div className="flex items-center justify-between bg-stone-50 px-2.5 py-1.5 rounded-xl border border-stone-100">
                            <span className="text-[11px] font-bold text-stone-700">
                                💵 Efectivo <span className="text-stone-400 font-semibold">({pctEfectivo}%)</span>
                            </span>
                            <span className="font-black text-xs text-stone-900">
                                ${stats.cobradoEfectivo.toLocaleString('es-AR')}
                            </span>
                        </div>
                        <div className="flex items-center justify-between bg-stone-50 px-2.5 py-1.5 rounded-xl border border-stone-100">
                            <span className="text-[11px] font-bold text-stone-700">
                                🏦 Transferencia <span className="text-stone-400 font-semibold">({pctTransf}%)</span>
                            </span>
                            <span className="font-black text-xs text-stone-900">
                                ${stats.cobradoTransferencia.toLocaleString('es-AR')}
                            </span>
                        </div>
                        <div className="flex items-center justify-between bg-stone-50 px-2.5 py-1.5 rounded-xl border border-stone-100">
                            <span className="text-[11px] font-bold text-stone-700">
                                💳 Mercado Pago <span className="text-stone-400 font-semibold">({pctMP}%)</span>
                            </span>
                            <span className="font-black text-xs text-stone-900">
                                ${stats.cobradoMP.toLocaleString('es-AR')}
                            </span>
                        </div>
                        {stats.cobradoVoucher > 0 && (
                            <div className="flex items-center justify-between bg-rose-50/70 px-2.5 py-1 rounded-xl border border-rose-100 text-[10px]">
                                <span className="font-bold text-rose-700">🎁 Canjes Voucher (ya en GC):</span>
                                <span className="font-black text-rose-900">
                                    ${stats.cobradoVoucher.toLocaleString('es-AR')}
                                </span>
                            </div>
                        )}
                    </div>
                </div>

                {/* 3. POR COBRAR (SALDO REAL AGENDA + GIFT CARDS PENDIENTES) */}
                <div className="bg-white/95 backdrop-blur-sm border border-stone-200/80 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all">
                    <div className="flex items-center justify-between mb-3">
                        <span className="text-xs font-bold text-stone-500 uppercase tracking-wider flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-sky-500" />
                            Saldo Por Cobrar
                        </span>
                        <div className="p-2 bg-sky-50 text-sky-600 rounded-xl border border-sky-100">
                            <CalendarDays className="w-4 h-4" />
                        </div>
                    </div>
                    <p className="text-2xl sm:text-3xl font-black text-sky-900 leading-none">
                        ${stats.porCobrarTotal.toLocaleString('es-AR')}
                    </p>
                    <div className="mt-3 flex flex-col gap-1 text-[11px] font-semibold text-stone-600 border-t border-stone-100 pt-2.5">
                        <div className="flex justify-between items-center">
                            <span className="text-sky-700">⏳ Resta en agenda ({stats.turnosEnAgendaCount}):</span>
                            <span className="font-bold text-stone-900">
                                ${stats.saldoPendienteAgenda.toLocaleString('es-AR')}
                            </span>
                        </div>
                        {stats.giftCardsPendientesCount > 0 && (
                            <div className="flex justify-between items-center text-[10px] text-amber-700 font-bold">
                                <span>🎁 Gift Cards por cobrar ({stats.giftCardsPendientesCount}):</span>
                                <span>${stats.giftCardsPendientesTotal.toLocaleString('es-AR')}</span>
                            </div>
                        )}
                        <div className="flex justify-between items-center text-[10px] text-stone-500 pt-0.5 border-t border-stone-100">
                            <span>Potencial Total del Período:</span>
                            <span className="font-black text-stone-800">
                                ${stats.potencialTotal.toLocaleString('es-AR')}
                            </span>
                        </div>
                    </div>
                </div>

                {/* 4. GIFT CARDS DEL PERÍODO */}
                <div className="bg-white/95 backdrop-blur-sm border border-rose-200/90 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between">
                    <div>
                        <div className="flex items-center justify-between mb-3">
                            <span className="text-xs font-bold text-rose-700 uppercase tracking-wider flex items-center gap-1.5">
                                <Gift className="w-3.5 h-3.5 text-rose-500" />
                                Gift Cards
                            </span>
                            <div className="p-2 bg-rose-50 text-rose-600 rounded-xl border border-rose-100">
                                <Gift className="w-4 h-4" />
                            </div>
                        </div>
                        <div className="flex items-baseline justify-between">
                            <p className="text-2xl sm:text-3xl font-black text-rose-900 leading-none">
                                ${stats.giftCardsCobradasTotal.toLocaleString('es-AR')}
                            </p>
                            <span className="text-xs font-black px-2 py-0.5 rounded-full bg-rose-100 text-rose-800">
                                {stats.giftCardsCobradasCount} cobradas
                            </span>
                        </div>
                    </div>
                    <div className="mt-3 pt-2.5 border-t border-rose-100 space-y-1 text-[11px] font-semibold">
                        <div className="flex justify-between items-center text-stone-600">
                            <span>Pendientes de cobro:</span>
                            <span className="font-bold text-amber-700">
                                {stats.giftCardsPendientesCount} (${stats.giftCardsPendientesTotal.toLocaleString('es-AR')})
                            </span>
                        </div>
                        <div className="flex justify-between items-center text-stone-600">
                            <span>Canjeadas en salón:</span>
                            <span className="font-bold text-emerald-700">{stats.giftCardsCanjeadasCount}</span>
                        </div>
                        {stats.countGiftCards > 0 && (
                            <button
                                type="button"
                                onClick={() => {
                                    setFiltroTipo(prev =>
                                        prev === 'gift_cards' ? 'todos' : 'gift_cards'
                                    )
                                    setFiltroEstado('todos')
                                    setFiltroMedio('todos')
                                    setBusqueda('')
                                }}
                                className="w-full mt-1.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[10px] font-black uppercase tracking-wider transition cursor-pointer"
                            >
                                {filtroTipo === 'gift_cards'
                                    ? 'Mostrar todos los movimientos'
                                    : `Ver detalle de Gift Cards (${stats.countGiftCards})`}
                            </button>
                        )}
                    </div>
                </div>
            </div>

            {/* Franja Compacta de Indicadores Operativos */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-white/90 border border-stone-200/80 rounded-2xl px-4 py-3 flex items-center justify-between shadow-2xs">
                    <div className="flex items-center gap-2.5">
                        <div className="p-2 bg-purple-50 text-purple-600 rounded-xl border border-purple-100">
                            <Users className="w-4 h-4" />
                        </div>
                        <div>
                            <span className="text-[10px] font-bold uppercase text-stone-400 block">
                                Clientas Atendidas Reales
                            </span>
                            <span className="text-lg font-black text-stone-900">
                                {stats.clientasAtendidasReales}
                            </span>
                        </div>
                    </div>
                    <span className="text-[11px] font-semibold text-stone-500">
                        {stats.turnosCompletadosCount} turnos
                    </span>
                </div>

                <div className="bg-white/90 border border-stone-200/80 rounded-2xl px-4 py-3 flex items-center justify-between shadow-2xs">
                    <div className="flex items-center gap-2.5">
                        <div className="p-2 bg-emerald-50 text-emerald-600 rounded-xl border border-emerald-100">
                            <Receipt className="w-4 h-4" />
                        </div>
                        <div>
                            <span className="text-[10px] font-bold uppercase text-stone-400 block">
                                Ticket Promedio Cobrado
                            </span>
                            <span className="text-lg font-black text-purple-700">
                                ${stats.ticketPromedioCobrado.toLocaleString('es-AR')}
                            </span>
                        </div>
                    </div>
                    <span className="text-[11px] font-semibold text-stone-500">
                        Turnos + Gift Cards
                    </span>
                </div>

                <div className="bg-white/90 border border-stone-200/80 rounded-2xl px-4 py-3 flex items-center justify-between shadow-2xs">
                    <div className="flex items-center gap-2.5">
                        <div className="p-2 bg-amber-50 text-amber-600 rounded-xl border border-amber-100">
                            <TrendingUp className="w-4 h-4" />
                        </div>
                        <div>
                            <span className="text-[10px] font-bold uppercase text-stone-400 block">
                                Efectividad de Turnos
                            </span>
                            <span
                                className={`text-lg font-black ${
                                    stats.tasaCumplimiento >= 85
                                        ? 'text-emerald-600'
                                        : 'text-amber-600'
                                }`}
                            >
                                {stats.tasaCumplimiento}%
                            </span>
                        </div>
                    </div>
                    <span className="text-[11px] font-semibold text-stone-500">
                        {stats.ausentesCount + stats.canceladosCount} bajas
                    </span>
                </div>
            </div>

            {/* Aviso de Ingresos No Percibidos por Bajas */}
            {stats.ingresosPerdidos > 0 && (
                <div className="bg-rose-50/80 border border-rose-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
                    <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                            <AlertTriangle className="w-4 h-4" />
                        </div>
                        <div className="text-xs text-rose-900">
                            <span className="font-bold">
                                Ingresos no percibidos por turnos caídos:
                            </span>{' '}
                            <strong>${stats.ingresosPerdidos.toLocaleString('es-AR')}</strong> en este período ({stats.ausentesCount} ausentes y {stats.canceladosCount} cancelaciones).
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => {
                            setFiltroTipo('turnos')
                            setFiltroEstado('baja')
                            setFiltroMedio('todos')
                            setBusqueda('')
                        }}
                        className="self-start sm:self-auto px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-xl transition shadow-xs shrink-0 cursor-pointer"
                    >
                        Ver Turnos Caídos
                    </button>
                </div>
            )}

            {/* TABLA UNIFICADA DE MOVIMIENTOS (TURNOS + SEÑAS + GIFT CARDS) */}
            <div className="bg-white/95 backdrop-blur-sm border border-stone-200/80 rounded-2xl p-5 shadow-sm">
                <div className="flex flex-col gap-3 mb-4 pb-4 border-b border-stone-100">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                            <h3 className="text-sm font-bold text-stone-900 uppercase tracking-wider flex items-center gap-2">
                                <Layers className="w-4 h-4 text-rose-500" />
                                Detalle Unificado de Movimientos ({movimientosFiltrados.length})
                            </h3>
                            <p className="text-xs text-stone-500 font-medium">
                                Combiná filtros por origen, estado y medio de pago para auditar cada cobro de turnos, señas y Gift Cards.
                            </p>
                        </div>

                        <div className="flex items-center gap-2">
                            {hayFiltrosActivos && (
                                <button
                                    type="button"
                                    onClick={limpiarFiltros}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-stone-200 bg-stone-50 hover:bg-stone-100 text-stone-600 text-xs font-bold transition cursor-pointer"
                                >
                                    <X className="w-3.5 h-3.5" />
                                    Limpiar
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={exportarCsv}
                                disabled={movimientosFiltrados.length === 0}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 disabled:opacity-40 text-white text-xs font-bold transition shadow-2xs cursor-pointer"
                            >
                                <Download className="w-3.5 h-3.5" />
                                Exportar CSV
                            </button>
                        </div>
                    </div>

                    {/* Barra de Filtros Combinables */}
                    <div className="flex flex-wrap items-center gap-2">
                        {/* 1. Filtro por Tipo / Origen */}
                        <div className="flex flex-wrap items-center gap-1 bg-stone-100 p-1 rounded-xl border border-stone-200/70 text-[11px] font-bold">
                            <span className="px-1.5 text-stone-400 flex items-center gap-1">
                                <Filter className="w-3 h-3" />
                            </span>
                            {(
                                [
                                    { id: 'todos', label: `Todos (${stats.movimientos.length})` },
                                    { id: 'turnos', label: `💅 Turnos (${stats.countTurnos})` },
                                    { id: 'senas', label: `✨ Con Seña (${stats.countSenas})` },
                                    { id: 'gift_cards', label: `🎁 Gift Cards (${stats.countGiftCards})` }
                                ] as const
                            ).map(opt => (
                                <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => setFiltroTipo(opt.id)}
                                    className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                                        filtroTipo === opt.id
                                            ? opt.id === 'gift_cards'
                                                ? 'bg-rose-500 text-white shadow-2xs'
                                                : 'bg-white text-stone-900 shadow-2xs'
                                            : 'text-stone-600 hover:text-stone-900'
                                    }`}
                                >
                                    {opt.label}
                                </button>
                            ))}
                        </div>

                        {/* 2. Filtro por Estado */}
                        <div className="flex flex-wrap items-center gap-1 bg-stone-100 p-1 rounded-xl border border-stone-200/70 text-[11px] font-bold">
                            {(
                                [
                                    { id: 'todos', label: 'Cualquier estado', activeCls: 'bg-white text-stone-900' },
                                    { id: 'cobrado', label: `✓ Cobrados (${stats.countCobrados})`, activeCls: 'bg-emerald-500 text-white' },
                                    { id: 'pendiente', label: `⏳ Pendientes (${stats.countPendientes})`, activeCls: 'bg-sky-500 text-white' },
                                    { id: 'baja', label: `✕ Bajas (${stats.countBajas})`, activeCls: 'bg-rose-500 text-white' }
                                ] as const
                            ).map(opt => (
                                <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => setFiltroEstado(opt.id)}
                                    className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                                        filtroEstado === opt.id
                                            ? `${opt.activeCls} shadow-2xs`
                                            : 'text-stone-600 hover:text-stone-900'
                                    }`}
                                >
                                    {opt.label}
                                </button>
                            ))}
                        </div>

                        {/* 3. Filtro por Medio de Pago */}
                        <select
                            aria-label="Filtrar por medio de pago"
                            value={filtroMedio}
                            onChange={e => setFiltroMedio(e.target.value as 'todos' | MedioPagoNorm)}
                            className="bg-stone-50 border border-stone-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-stone-700 focus:outline-none focus:ring-2 focus:ring-rose-400"
                        >
                            <option value="todos">💳 Todos los medios</option>
                            <option value="efectivo">💵 Efectivo</option>
                            <option value="transferencia">🏦 Transferencia</option>
                            <option value="mp">💳 Mercado Pago</option>
                            <option value="voucher">🎁 Voucher</option>
                        </select>

                        {/* 4. Buscador */}
                        <div className="relative flex-1 min-w-[180px]">
                            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
                            <input
                                type="text"
                                aria-label="Buscar clienta, código Gift Card o servicio"
                                placeholder="Buscar clienta, código GC, servicio..."
                                value={busqueda}
                                onChange={e => setBusqueda(e.target.value)}
                                className="pl-8 pr-3 py-1.5 text-xs bg-stone-50 border border-stone-200 rounded-xl text-stone-800 placeholder-stone-400 focus:outline-none focus:ring-2 focus:ring-rose-400 w-full"
                            />
                        </div>
                    </div>
                </div>

                {movimientosFiltrados.length === 0 ? (
                    <div className="py-12 text-center">
                        <p className="text-stone-400 text-sm font-medium">
                            No se encontraron movimientos en este período con los filtros seleccionados.
                        </p>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="border-b border-stone-200/80 text-[11px] font-bold text-stone-500 uppercase tracking-wider">
                                    <th className="py-2.5 px-3">Fecha</th>
                                    <th className="py-2.5 px-3">Tipo</th>
                                    <th className="py-2.5 px-3">Clienta / Comprador</th>
                                    <th className="py-2.5 px-3">Servicio & Detalle</th>
                                    <th className="py-2.5 px-3">Estado</th>
                                    <th className="py-2.5 px-3 text-right">Cobrado Real</th>
                                    <th className="py-2.5 px-3 text-right">Saldo / Total</th>
                                    <th className="py-2.5 px-3 text-center">Contacto</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-stone-100 text-xs">
                                {movimientosPaginados.map(m => {
                                    const fechaLatam = m.fecha.split('-').reverse().join('/')
                                    const esGc = m.tipo === 'gift_card'
                                    const wppNum = celularParaWhatsapp(m.celular)
                                    const saldoTxt =
                                        m.saldoPendiente > 0
                                            ? ` (saldo pendiente: *$${m.saldoPendiente.toLocaleString('es-AR')}*)`
                                            : ''
                                    const contextoMov = esGc
                                        ? ` por la Gift Card *${m.codigoGc}* (*${m.servicio}*)${saldoTxt}`
                                        : ` por tu turno de *${m.servicio}* del *${fechaLatam} a las ${m.horario} hs*${saldoTxt}`
                                    const wppMsg = renderizarPlantillaWhatsApp(
                                        'contacto_directo',
                                        {
                                            nombre: m.nombreContacto || m.tituloPersona,
                                            negocio: nombreNegocio,
                                            contexto: contextoMov,
                                            firma: obtenerFirmaSalon(nombreNegocio)
                                        },
                                        plantillasWhatsapp
                                    )
                                    const wppHref = wppNum ? construirUrlWhatsApp(wppNum, wppMsg) : '#'

                                    return (
                                        <tr
                                            key={m.uid}
                                            className={`transition-colors ${
                                                esGc
                                                    ? 'bg-rose-50/25 hover:bg-rose-50/60'
                                                    : 'hover:bg-stone-50/80'
                                            }`}
                                        >
                                            <td className="py-3 px-3 whitespace-nowrap">
                                                <div className="font-bold text-stone-900">
                                                    {fechaLatam}
                                                </div>
                                                <div className="text-[11px] text-stone-500 font-semibold">
                                                    {m.horario} hs
                                                </div>
                                            </td>

                                            <td className="py-3 px-3 whitespace-nowrap">
                                                {esGc ? (
                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black bg-rose-100 text-rose-800 border border-rose-200">
                                                        🎁 {m.codigoGc}
                                                    </span>
                                                ) : (
                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-stone-100 text-stone-700 border border-stone-200">
                                                        💅 Turno
                                                    </span>
                                                )}
                                            </td>

                                            <td className="py-3 px-3">
                                                <div className="font-bold text-stone-900">
                                                    {m.tituloPersona}
                                                </div>
                                                <div className="text-[11px] text-stone-500">
                                                    {m.celular || 'Sin WhatsApp'}
                                                </div>
                                            </td>

                                            <td className="py-3 px-3">
                                                <div className="font-bold text-stone-800">
                                                    {m.servicio}
                                                </div>
                                                {m.adicionales.length > 0 && (
                                                    <div className="text-[11px] font-semibold text-rose-600 mt-0.5">
                                                        ✨ +{m.adicionales.join(', ')} (+${m.montoAdicionales.toLocaleString('es-AR')})
                                                    </div>
                                                )}
                                                {m.montoDescuento > 0 && (
                                                    <div className="text-[10px] text-emerald-700 font-medium">
                                                        🎁 Descuento: -${m.montoDescuento.toLocaleString('es-AR')}
                                                    </div>
                                                )}
                                                {m.validoHasta && (
                                                    <div className="text-[10px] text-stone-400 font-medium">
                                                        Vence: {m.validoHasta.split('-').reverse().join('/')}
                                                    </div>
                                                )}
                                            </td>

                                            <td className="py-3 px-3 whitespace-nowrap">
                                                {m.estadoGrupo === 'cobrado' ? (
                                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-800 border border-emerald-300">
                                                        <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                                        {m.estadoEtiqueta}
                                                    </span>
                                                ) : m.estadoGrupo === 'pendiente' ? (
                                                    <span
                                                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                                                            m.estadoRaw === 'pendiente' ||
                                                            m.estadoRaw === 'pendiente_pago'
                                                                ? 'bg-amber-100 text-amber-800 border-amber-300'
                                                                : 'bg-sky-100 text-sky-800 border-sky-300'
                                                        }`}
                                                    >
                                                        <Clock className="w-3 h-3" />
                                                        {m.estadoEtiqueta}
                                                    </span>
                                                ) : (
                                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-rose-100 text-rose-800 border border-rose-300">
                                                        <Ban className="w-3 h-3 text-rose-600" />
                                                        {m.estadoEtiqueta}
                                                    </span>
                                                )}
                                            </td>

                                            <td className="py-3 px-3 text-right whitespace-nowrap">
                                                <div
                                                    className={`font-black text-sm ${
                                                        m.cobradoReal > 0
                                                            ? 'text-emerald-700'
                                                            : 'text-stone-400'
                                                    }`}
                                                >
                                                    ${m.cobradoReal.toLocaleString('es-AR')}
                                                </div>
                                                <div className="text-[10px] text-stone-500 font-semibold">
                                                    {m.cobradoReal > 0
                                                        ? m.tieneSena
                                                            ? m.estadoPago === 'pagado_total'
                                                                ? `Pago total (${m.metodoPagoLabel})`
                                                                : `Seña (${m.metodoPagoLabel})`
                                                            : m.metodoPagoLabel
                                                        : m.metodoPago === 'voucher'
                                                          ? 'Voucher'
                                                          : '—'}
                                                </div>
                                            </td>

                                            <td className="py-3 px-3 text-right whitespace-nowrap">
                                                {m.saldoPendiente > 0 ? (
                                                    <>
                                                        <div className="font-bold text-sky-800">
                                                            Resta ${m.saldoPendiente.toLocaleString('es-AR')}
                                                        </div>
                                                        <div className="text-[10px] text-stone-400">
                                                            Total: ${m.totalOperacion.toLocaleString('es-AR')}
                                                        </div>
                                                    </>
                                                ) : (
                                                    <div className="text-[11px] font-semibold text-stone-400">
                                                        Total ${m.totalOperacion.toLocaleString('es-AR')}
                                                    </div>
                                                )}
                                            </td>

                                            <td className="py-3 px-3 text-center whitespace-nowrap">
                                                {wppNum ? (
                                                    <a
                                                        href={wppHref}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-500 hover:bg-emerald-600 text-white rounded-lg font-bold text-[11px] shadow-2xs transition"
                                                    >
                                                        <MessageCircle className="w-3 h-3" />
                                                        <span>WhatsApp</span>
                                                    </a>
                                                ) : (
                                                    <span className="text-stone-300 text-xs">—</span>
                                                )}
                                            </td>
                                        </tr>
                                    )
                                })}
                            </tbody>
                            <tfoot>
                                <tr className="border-t-2 border-stone-200 bg-stone-50/90 text-xs font-black">
                                    <td colSpan={5} className="py-3 px-3 text-stone-700 uppercase tracking-wider">
                                        Totales del filtro actual ({movimientosFiltrados.length}{' '}
                                        {movimientosFiltrados.length === 1 ? 'registro' : 'registros'})
                                    </td>
                                    <td className="py-3 px-3 text-right text-emerald-700 text-sm whitespace-nowrap">
                                        ${totalesFiltrados.cobrado.toLocaleString('es-AR')}
                                    </td>
                                    <td className="py-3 px-3 text-right text-sky-800 whitespace-nowrap">
                                        {totalesFiltrados.pendiente > 0
                                            ? `Resta $${totalesFiltrados.pendiente.toLocaleString('es-AR')}`
                                            : `Total $${totalesFiltrados.total.toLocaleString('es-AR')}`}
                                    </td>
                                    <td />
                                </tr>
                            </tfoot>
                        </table>

                        {/* Barra de Paginación */}
                        <div className="mt-4 pt-3.5 border-t border-stone-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="flex flex-wrap items-center gap-3 text-xs text-stone-600 font-medium">
                                <span>
                                    Mostrando{' '}
                                    <strong className="text-stone-900">
                                        {inicioIndice + 1}–{finIndice}
                                    </strong>{' '}
                                    de{' '}
                                    <strong className="text-stone-900">{totalRegistros}</strong>{' '}
                                    {totalRegistros === 1 ? 'registro' : 'registros'}
                                </span>
                                <label className="inline-flex items-center gap-1.5">
                                    <span className="text-stone-500">Ver:</span>
                                    <select
                                        aria-label="Registros por página"
                                        value={registrosPorPagina}
                                        onChange={e => setRegistrosPorPagina(Number(e.target.value))}
                                        className="bg-stone-50 border border-stone-200 rounded-lg px-2 py-1 text-xs font-bold text-stone-800 focus:outline-none focus:ring-2 focus:ring-rose-400 cursor-pointer"
                                    >
                                        {[5, 10, 20, 30, 50].map(n => (
                                            <option key={n} value={n}>
                                                {n} por página
                                            </option>
                                        ))}
                                    </select>
                                </label>
                            </div>

                            <div className="flex items-center justify-between sm:justify-end gap-1.5">
                                <span className="text-[11px] font-semibold text-stone-400 mr-1.5 hidden md:inline">
                                    Página {paginaSegura} de {totalPaginas}
                                </span>

                                <button
                                    type="button"
                                    aria-label="Primera página"
                                    title="Primera página"
                                    disabled={paginaSegura <= 1}
                                    onClick={() => setPaginaActual(1)}
                                    className="p-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer"
                                >
                                    <ChevronsLeft className="w-4 h-4" />
                                </button>
                                <button
                                    type="button"
                                    aria-label="Página anterior"
                                    title="Página anterior"
                                    disabled={paginaSegura <= 1}
                                    onClick={() => setPaginaActual(p => Math.max(1, p - 1))}
                                    className="p-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer"
                                >
                                    <ChevronLeft className="w-4 h-4" />
                                </button>

                                <div className="flex items-center gap-1">
                                    {paginasVisibles.map(num => (
                                        <button
                                            key={num}
                                            type="button"
                                            onClick={() => setPaginaActual(num)}
                                            className={`min-w-[30px] h-[30px] px-2 rounded-lg text-xs font-bold border transition cursor-pointer ${
                                                num === paginaSegura
                                                    ? 'bg-rose-500 text-white border-rose-500 shadow-2xs'
                                                    : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50'
                                            }`}
                                        >
                                            {num}
                                        </button>
                                    ))}
                                </div>

                                <button
                                    type="button"
                                    aria-label="Página siguiente"
                                    title="Página siguiente"
                                    disabled={paginaSegura >= totalPaginas}
                                    onClick={() =>
                                        setPaginaActual(p => Math.min(totalPaginas, p + 1))
                                    }
                                    className="p-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer"
                                >
                                    <ChevronRight className="w-4 h-4" />
                                </button>
                                <button
                                    type="button"
                                    aria-label="Última página"
                                    title="Última página"
                                    disabled={paginaSegura >= totalPaginas}
                                    onClick={() => setPaginaActual(totalPaginas)}
                                    className="p-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer"
                                >
                                    <ChevronsRight className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>

            {/* Gráfico y Composición de Caja Real */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 bg-white/95 backdrop-blur-sm border border-stone-200/80 rounded-2xl p-5 shadow-sm">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                        <div>
                            <h3 className="text-sm font-bold text-stone-800 uppercase tracking-wider flex items-center gap-2">
                                <TrendingUp className="w-4 h-4 text-emerald-500" />
                                {filtro === 'hoy'
                                    ? 'Evolución de Ingresos de Hoy'
                                    : `Curva de Recaudación (${stats.rangoTexto})`}
                            </h3>
                            <p className="text-xs text-stone-400 font-medium">
                                Incluye turnos cobrados, señas ingresadas y Gift Cards cobradas vs saldo pendiente.
                            </p>
                        </div>

                        <div className="flex items-center gap-3 text-xs font-bold">
                            <span className="flex items-center gap-1 text-emerald-700">
                                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                                Caja Real Cobrada
                            </span>
                            <span className="flex items-center gap-1 text-sky-700">
                                <span className="w-2.5 h-2.5 rounded-full bg-sky-500" />
                                Por Cobrar
                            </span>
                        </div>
                    </div>

                    <div className="w-full h-[280px]">
                        <ResponsiveContainer width="100%" height="100%">
                            <AreaChart
                                data={stats.dataChart}
                                margin={{ top: 10, right: 10, left: -10, bottom: 0 }}
                            >
                                <defs>
                                    <linearGradient id="cobradoGrad" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                                        <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                                    </linearGradient>
                                    <linearGradient id="proyectadoGrad" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="5%" stopColor="#0ea5e9" stopOpacity={0.25} />
                                        <stop offset="95%" stopColor="#0ea5e9" stopOpacity={0.0} />
                                    </linearGradient>
                                </defs>
                                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                                <XAxis
                                    dataKey="name"
                                    stroke="#94a3b8"
                                    fontSize={11}
                                    tickLine={false}
                                    axisLine={false}
                                    dy={8}
                                />
                                <YAxis
                                    stroke="#94a3b8"
                                    fontSize={11}
                                    tickLine={false}
                                    axisLine={false}
                                    tickFormatter={v => `$${Number(v).toLocaleString('es-AR')}`}
                                />
                                <Tooltip
                                    contentStyle={{
                                        backgroundColor: '#ffffff',
                                        borderRadius: '0.75rem',
                                        border: '1px solid #e2e8f0',
                                        padding: '10px 14px',
                                        boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)'
                                    }}
                                    formatter={(value: any, name: any) => [
                                        `$${Number(value).toLocaleString('es-AR')}`,
                                        name === 'cobrado' ? 'Caja Real Cobrada' : 'Por Cobrar'
                                    ]}
                                    labelFormatter={(label: any) => `Período: ${label}`}
                                />
                                <Area
                                    type="monotone"
                                    dataKey="cobrado"
                                    stroke="#10b981"
                                    strokeWidth={3}
                                    fillOpacity={1}
                                    fill="url(#cobradoGrad)"
                                />
                                <Area
                                    type="monotone"
                                    dataKey="proyectado"
                                    stroke="#0ea5e9"
                                    strokeWidth={2}
                                    strokeDasharray="4 4"
                                    fillOpacity={1}
                                    fill="url(#proyectadoGrad)"
                                />
                            </AreaChart>
                        </ResponsiveContainer>
                    </div>
                </div>

                {/* Composición de Caja Real */}
                <div className="bg-white/95 backdrop-blur-sm border border-stone-200/80 rounded-2xl p-5 shadow-sm flex flex-col justify-between">
                    <div>
                        <h3 className="text-sm font-bold text-stone-800 uppercase tracking-wider flex items-center gap-2 mb-1">
                            <Sparkles className="w-4 h-4 text-amber-500" />
                            Composición de Caja Real
                        </h3>
                        <p className="text-xs text-stone-400 font-medium mb-4">
                            Origen exacto del dinero efectivamente cobrado en este período
                        </p>

                        <div className="space-y-3.5">
                            <div>
                                <div className="flex justify-between text-xs font-semibold text-stone-600 mb-1">
                                    <span>💅 Turnos Completados:</span>
                                    <span className="font-bold text-stone-900">
                                        ${stats.turnosCompletadosCaja.toLocaleString('es-AR')}
                                    </span>
                                </div>
                                <div className="w-full bg-stone-100 rounded-full h-2 overflow-hidden">
                                    <div
                                        className="bg-emerald-500 h-2 rounded-full"
                                        style={{
                                            width: `${
                                                stats.cajaRealCobrada > 0
                                                    ? (stats.turnosCompletadosCaja /
                                                          stats.cajaRealCobrada) *
                                                      100
                                                    : 0
                                            }%`
                                        }}
                                    />
                                </div>
                            </div>

                            <div>
                                <div className="flex justify-between text-xs font-semibold text-violet-700 mb-1">
                                    <span>✨ Señas Adelantadas:</span>
                                    <span className="font-bold">
                                        ${stats.senasCobradasAgenda.toLocaleString('es-AR')}
                                    </span>
                                </div>
                                <div className="w-full bg-stone-100 rounded-full h-2 overflow-hidden">
                                    <div
                                        className="bg-violet-500 h-2 rounded-full"
                                        style={{
                                            width: `${
                                                stats.cajaRealCobrada > 0
                                                    ? (stats.senasCobradasAgenda /
                                                          stats.cajaRealCobrada) *
                                                      100
                                                    : 0
                                            }%`
                                        }}
                                    />
                                </div>
                            </div>

                            <div>
                                <div className="flex justify-between text-xs font-semibold text-rose-700 mb-1">
                                    <span>🎁 Gift Cards Cobradas:</span>
                                    <span className="font-bold">
                                        ${stats.giftCardsCobradasTotal.toLocaleString('es-AR')}
                                    </span>
                                </div>
                                <div className="w-full bg-stone-100 rounded-full h-2 overflow-hidden">
                                    <div
                                        className="bg-rose-500 h-2 rounded-full"
                                        style={{
                                            width: `${
                                                stats.cajaRealCobrada > 0
                                                    ? (stats.giftCardsCobradasTotal /
                                                          stats.cajaRealCobrada) *
                                                      100
                                                    : 0
                                            }%`
                                        }}
                                    />
                                </div>
                            </div>

                            {stats.totalAdicionalesCobrado > 0 && (
                                <p className="text-[11px] text-emerald-700 font-semibold pt-1">
                                    Incluye +${stats.totalAdicionalesCobrado.toLocaleString('es-AR')} en adicionales / Nail Art.
                                </p>
                            )}
                            {stats.totalDescuentosCobrado > 0 && (
                                <p className="text-[11px] text-rose-600 font-semibold">
                                    Descuentos aplicados: -${stats.totalDescuentosCobrado.toLocaleString('es-AR')}.
                                </p>
                            )}
                        </div>
                    </div>

                    <div className="mt-6 pt-4 border-t border-stone-100 bg-stone-50/80 -mx-5 -mb-5 p-5 rounded-b-2xl">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-stone-700 uppercase tracking-wider">
                                Total Caja Real:
                            </span>
                            <span className="text-xl font-black text-emerald-600">
                                ${stats.cajaRealCobrada.toLocaleString('es-AR')}
                            </span>
                        </div>
                    </div>
                </div>
            </div>

            {/* Ranking de Servicios Más Rentables (Turnos + Gift Cards Cobradas) */}
            <div className="bg-white/95 backdrop-blur-sm border border-stone-200/80 rounded-2xl p-5 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                    <div>
                        <h3 className="text-sm font-bold text-stone-800 uppercase tracking-wider flex items-center gap-2">
                            <Flame className="w-4 h-4 text-orange-500" />
                            Servicios Más Rentables (Turnos & Gift Cards)
                        </h3>
                        <p className="text-xs text-stone-400 font-medium">
                            Distribución de ingresos generados por tratamientos atendidos y Gift Cards cobradas en este período
                        </p>
                    </div>
                </div>

                {stats.rankingServicios.length === 0 ? (
                    <p className="text-xs text-stone-400 py-6 text-center italic">
                        Aún no hay servicios o Gift Cards cobradas en este período.
                    </p>
                ) : (
                    <div className="space-y-3">
                        {stats.rankingServicios.map((s, index) => (
                            <div
                                key={s.nombre}
                                className="flex flex-col sm:flex-row sm:items-center justify-between p-3.5 rounded-xl bg-stone-50/70 border border-stone-200/60 hover:bg-white hover:shadow-xs transition-all gap-2"
                            >
                                <div className="flex items-center gap-3">
                                    <span className="w-6 h-6 rounded-lg bg-stone-200 text-stone-700 font-black text-xs flex items-center justify-center shrink-0">
                                        {index + 1}
                                    </span>
                                    <div>
                                        <h4 className="text-sm font-bold text-stone-900 leading-tight">
                                            {s.nombre}
                                        </h4>
                                        <p className="text-xs text-stone-500 font-medium mt-0.5">
                                            {s.count}{' '}
                                            {s.count === 1 ? 'operación cobrada' : 'operaciones cobradas'}
                                        </p>
                                    </div>
                                </div>

                                <div className="flex items-center justify-between sm:justify-end gap-4 pl-9 sm:pl-0">
                                    <div className="text-right">
                                        <p className="text-sm font-black text-stone-900">
                                            ${s.ingresos.toLocaleString('es-AR')}
                                        </p>
                                        <p className="text-[11px] font-bold text-emerald-600">
                                            {s.porcentaje}% del ranking
                                        </p>
                                    </div>
                                    <div className="w-20 hidden sm:block bg-stone-200 rounded-full h-2 overflow-hidden">
                                        <div
                                            className="bg-gradient-to-r from-emerald-500 to-teal-500 h-2 rounded-full"
                                            style={{ width: `${s.porcentaje}%` }}
                                        />
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    )
}
