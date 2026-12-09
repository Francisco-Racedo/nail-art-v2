'use client'

import React, { useState, useEffect, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
    AlertCircle,
    CheckCircle2,
    CalendarOff,
    RefreshCw,
    Send,
    Plus,
    X,
    Clock,
    SlidersHorizontal,
    Sun,
    Moon,
    Gift
} from 'lucide-react'
import WeekNavigator from './admin/WeekNavigator'
import EventGrid from './admin/EventGrid'
import TurnoModal from './admin/TurnoModal'
import GiftCardModal from './GiftCardModal'
import {
    DIRECCION_SALON_DEFAULT,
    construirUrlWhatsApp,
    obtenerFirmaSalon,
    renderizarPlantillaWhatsApp
} from '@/lib/whatsapp-templates'
import RecordatoriosMananaPanel from './admin/RecordatoriosMananaPanel'
import {
    PREGUNTAS_PLANILLA_SALUD,
    SECCIONES_PLANILLA_SALUD,
    calcularResumenSalud,
    resolverClaveCliente,
    type PlanillaSaludCliente,
    type PreguntaSaludId,
    type RespuestasPlanillaSalud
} from '@/lib/ficha-salud'
import PanoramaTurnosPanel from './admin/PanoramaTurnosPanel'
import BottomSheetModal from './ui/BottomSheetModal'
import {
    Reserva,
    ModalData,
    formatDateStr,
    getEstadoEfectivo,
    parseReservaMeta,
    getHoyUTC3
} from './admin/agendaTypes'
import {
    generarHorariosDisponibles,
    generarHorariosBaseParaFecha,
    getHorariosDelDia,
    mergeHorarioSemanal,
    normalizarListaHorarios,
    formatearDuracionLegible,
    HORARIOS_ESTANDAR_HABITUALES,
    HORARIOS_DOMINGO_DICIEMBRE,
    normalizarCelular,
    celularParaWhatsapp,
    getAhoraArgentina,
    esServicioPrincipal,
    formatearOpcionServicio,
    ADICIONALES_CATALOGO,
    calcularDesgloseReserva,
    calcularTotalAdicionales,
    esTurnoActivoEnGrilla,
    obtenerInfoGiftCardReserva,
    obtenerLabelsAdicionales,
    parsePrecioServicioBase
} from '@/lib/utils'
import {
    toggleTurnoNocturnoAction,
    type AvisoReprogramacionCliente
} from '@/app/admin/actions'
import { notificarCambioEnTiempoReal } from '@/app/providers'

const monthNames = [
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
const dayNamesLong = [
    'Domingo',
    'Lunes',
    'Martes',
    'Miércoles',
    'Jueves',
    'Viernes',
    'Sábado'
]

export default function AgendaCalendar({
    initialReservas,
    config,
    fichasCRM = {},
    planillasSalud = {},
    giftCards = []
}: {
    initialReservas: Reserva[]
    config: any
    fichasCRM?: Record<string, { etiqueta?: 'vip' | 'frecuente' | 'nueva' | 'atencion' | 'auto' }>
    planillasSalud?: Record<string, PlanillaSaludCliente>
    giftCards?: any[]
}) {
    const router = useRouter()
    const [reservasList, setReservasList] = useState<Reserva[]>(initialReservas)
    const [giftCardsLista, setGiftCardsLista] = useState<any[]>(giftCards)
    useEffect(() => {
        setGiftCardsLista(giftCards)
    }, [giftCards])
    const [planillasSaludState, setPlanillasSaludState] =
        useState<Record<string, PlanillaSaludCliente>>(planillasSalud)
    useEffect(() => {
        setPlanillasSaludState(planillasSalud)
    }, [planillasSalud])
    const [viewDate, setViewDate] = useState(() => {
        const now = getAhoraArgentina()
        return new Date(now.getFullYear(), now.getMonth(), 1)
    })
    const [selectedDate, setSelectedDate] = useState(() => getAhoraArgentina())
    const selectedDayStr = formatDateStr(selectedDate)

    const [localNocturnos, setLocalNocturnos] = useState<string[]>(
        Array.isArray(config?.fechas_nocturno_habilitado)
            ? config.fechas_nocturno_habilitado
            : []
    )
    useEffect(() => {
        setLocalNocturnos(
            Array.isArray(config?.fechas_nocturno_habilitado)
                ? config.fechas_nocturno_habilitado
                : []
        )
    }, [config?.fechas_nocturno_habilitado])

    const isNocturnoHabilitado = useMemo(() => {
        return localNocturnos.includes(selectedDayStr)
    }, [localNocturnos, selectedDayStr])

    const [togglingNocturno, setTogglingNocturno] = useState(false)

    const handleToggleNocturno = async () => {
        try {
            setTogglingNocturno(true)
            const nuevoEstado = !isNocturnoHabilitado
            const res = await toggleTurnoNocturnoAction(selectedDayStr, nuevoEstado)
            if (res.error) {
                toast.error(res.error)
                return
            }
            if (Array.isArray(res.fechas)) {
                setLocalNocturnos(res.fechas)
            }
            notificarCambioEnTiempoReal('config', { fecha: selectedDayStr, nocturno: nuevoEstado })
            toast.success(
                nuevoEstado
                    ? `Turno de las 21:00 hs HABILITADO para el ${selectedDayStr}`
                    : `Turno de las 21:00 hs deshabilitado para el ${selectedDayStr}`
            )
            router.refresh()
        } catch {
            toast.error('Error al cambiar el estado del turno nocturno')
        } finally {
            setTogglingNocturno(false)
        }
    }

    const [mounted, setMounted] = useState(false)
    const [modalData, setModalData] = useState<ModalData | null>(null)
    const [giftCardModalOpen, setGiftCardModalOpen] = useState(false)
    const [giftCardsPendientes, setGiftCardsPendientes] = useState(0)
    const [confirmandoId, setConfirmandoId] = useState<number | null>(null)
    const [giftCardsActivas, setGiftCardsActivas] = useState<any[]>([])
    const [giftCardIdSel, setGiftCardIdSel] = useState('')
    const [vistaActiva, setVistaActiva] = useState<
        'calendario' | 'recordatorios_manana' | 'panorama_turnos' | 'detalle_turno'
    >('calendario')
    const [mesesCliente, setMesesCliente] = useState<number>(
        Number(config?.meses_visibles_cliente) || 3
    )

    // Cálculo de la fecha de mañana en zona horaria Argentina (UTC-3) y turnos del día siguiente
    const mananaStr = useMemo(() => {
        const now = getAhoraArgentina()
        const tomorrow = new Date(
            now.getFullYear(),
            now.getMonth(),
            now.getDate() + 1,
            12,
            0,
            0
        )
        return formatDateStr(tomorrow)
    }, [])

    const resumenManana = useMemo(() => {
        const activos = reservasList.filter(r => {
            if (r.fecha !== mananaStr) return false
            const ef = getEstadoEfectivo(r)
            return ef === 'pendiente' || ef === 'confirmado' || ef === 'completado'
        })
        const sinAvisar = activos.filter(r => !r.notificacion_enviada).length
        return {
            total: activos.length,
            sinAvisar,
            avisados: activos.length - sinAvisar
        }
    }, [reservasList, mananaStr])

    useEffect(() => {
        setReservasList(initialReservas)
    }, [initialReservas])

    // Escuchar eventos Realtime para actualizar Gift Cards y contador de pendientes en vivo
    useEffect(() => {
        const onSync = (e: Event) => {
            const detail = (e as CustomEvent)?.detail
            const tipo = detail?.tipo
            if (
                !tipo ||
                [
                    'gift_card_actualizada',
                    'reserva_nueva',
                    'reserva_actualizada',
                    'reservas',
                    'focus'
                ].includes(tipo)
            ) {
                fetch('/api/admin/gift-cards', { cache: 'no-store' })
                    .then(r => (r.ok ? r.json() : null))
                    .then(data => {
                        if (Array.isArray(data?.giftCards)) {
                            setGiftCardsLista(data.giftCards)
                            setGiftCardsPendientes(
                                data.giftCards.filter((c: any) => c.estado === 'pendiente_pago')
                                    .length
                            )
                        }
                    })
                    .catch(() => {})
            }
        }
        window.addEventListener('nail_art_sync_event', onSync)
        return () => window.removeEventListener('nail_art_sync_event', onSync)
    }, [])

    // Mantener la Pestaña del Turno (`modalData`) sincronizada en tiempo real cuando una reserva cambia de estado (ej. auto-confirmación a los 10 min)
    useEffect(() => {
        if (!modalData) return
        const actualizada = reservasList.find(r => r.id === modalData.id)
        if (!actualizada) return
        const nuevoEstadoEfectivo = getEstadoEfectivo(actualizada)
        const meta = parseReservaMeta(actualizada.mp_preference_id, actualizada.id)
        const nuevaHoraClean = (actualizada.horario || '')
            .replace(/^~/, '')
            .split('#')[0]
            .substring(0, 5)
        if (
            nuevoEstadoEfectivo !== modalData.estado ||
            actualizada.fecha !== modalData.fecha ||
            nuevaHoraClean !== (modalData.hora || '').substring(0, 5) ||
            actualizada.reprogramado !== modalData.reprogramado ||
            actualizada.notificacion_enviada !== modalData.notificacion_enviada ||
            actualizada.mp_preference_id !== modalData.mp_preference_id
        ) {
            setModalData(prev =>
                prev
                    ? {
                          ...prev,
                          fecha: actualizada.fecha,
                          hora: nuevaHoraClean,
                          estado: nuevoEstadoEfectivo,
                          notificacion_enviada: actualizada.notificacion_enviada,
                          reprogramado: actualizada.reprogramado,
                          service_recordado: !!meta.serviceRecordado,
                          historial_eventos: meta.historial || prev.historial_eventos,
                          mp_preference_id: actualizada.mp_preference_id
                      }
                    : null
            )
        }
    }, [reservasList, modalData])

    const hayTurnosPendientesActivos = useMemo(() => {
        const hoyStr = getHoyUTC3()
        return reservasList.some(
            r => r.fecha >= hoyStr && getEstadoEfectivo(r) === 'pendiente'
        )
    }, [reservasList])

    // Sincronización instantánea en tiempo real ante cualquier cambio (reservas creadas/modificadas/eliminadas y auto-confirmación)
    useEffect(() => {
        let isMounted = true

        const refrescarTurnos = async () => {
            try {
                const limite = getAhoraArgentina()
                limite.setDate(limite.getDate() - 30)
                const desdeStr = `${limite.getFullYear()}-${String(limite.getMonth() + 1).padStart(2, '0')}-${String(limite.getDate()).padStart(2, '0')}`
                const res = await fetch(
                    `/api/reservas?desde=${desdeStr}&t=${Date.now()}`,
                    {
                        cache: 'no-store'
                    }
                )
                if (res.ok && isMounted) {
                    const data = await res.json()
                    if (Array.isArray(data.reservas)) {
                        setReservasList(prev => {
                            const historicas = prev.filter(r => r.fecha < desdeStr)
                            return [...historicas, ...data.reservas]
                        })
                    }
                }
            } catch {}
        }

        const refrescarGiftCardsPendientes = async () => {
            try {
                const res = await fetch('/api/admin/gift-cards', { cache: 'no-store' })
                if (res.ok && isMounted) {
                    const data = await res.json()
                    if (Array.isArray(data.giftCards)) {
                        setGiftCardsPendientes(
                            data.giftCards.filter(
                                (c: any) => c.estado === 'pendiente_pago'
                            ).length
                        )
                    }
                }
            } catch {}
        }

        refrescarGiftCardsPendientes()

        const handleSyncEvent = () => {
            refrescarTurnos()
            refrescarGiftCardsPendientes()
        }

        window.addEventListener('nail_art_sync_event', handleSyncEvent)

        // Si hay al menos un turno en estado PENDIENTE, verificar cada 12 segundos como respaldo de Realtime
        let pollId: ReturnType<typeof setInterval> | null = null
        if (hayTurnosPendientesActivos) {
            pollId = setInterval(() => {
                if (typeof document !== 'undefined' && !document.hidden) {
                    refrescarTurnos()
                }
            }, 12000)
        }

        return () => {
            isMounted = false
            window.removeEventListener('nail_art_sync_event', handleSyncEvent)
            if (pollId) clearInterval(pollId)
        }
    }, [hayTurnosPendientesActivos])

    // Asignación manual de turno desde un bloque libre de la grilla
    const [slotLibreElegido, setSlotLibreElegido] = useState<string | null>(null)
    const [nuevoNombre, setNuevoNombre] = useState('')
    const [nuevoCelular, setNuevoCelular] = useState('')
    const [nuevoFechaNac, setNuevoFechaNac] = useState('')
    const [nuevoServicio, setNuevoServicio] = useState('')
    const [nuevoAdicionales, setNuevoAdicionales] = useState<string[]>([])
    const [nuevoDescuento, setNuevoDescuento] = useState<number>(0)
    const [nuevoDescuentoMotivo, setNuevoDescuentoMotivo] = useState('')
    const [nuevoEstadoPago, setNuevoEstadoPago] = useState<'pendiente' | 'pagado_sena' | 'pagado_total'>('pendiente')
    const [nuevoMetodoPago, setNuevoMetodoPago] = useState<'local' | 'transferencia' | 'voucher' | 'mp'>('local')
    const [nuevoOcupaBloque, setNuevoOcupaBloque] = useState(false)
    const [nuevoNotas, setNuevoNotas] = useState('')
    const [nuevoPoliticaAceptada, setNuevoPoliticaAceptada] = useState(true)
    const [cargarSaludManual, setCargarSaludManual] = useState(false)
    const [respuestasSaludManual, setRespuestasSaludManual] = useState<
        Partial<Record<PreguntaSaludId, { valor?: 'si' | 'no'; detalle?: string }>>
    >({})
    const [serviciosLista, setServiciosLista] = useState<
        { id: number; nombre: string; precio: number; categoria: string }[]
    >([])
    const [guardandoManual, setGuardandoManual] = useState(false)

    const claveSaludManual = useMemo(() => {
        if (!nuevoCelular.trim() && !nuevoNombre.trim()) return ''
        return resolverClaveCliente(nuevoCelular, nuevoNombre)
    }, [nuevoCelular, nuevoNombre])

    const resumenSaludManualExistente = useMemo(() => {
        if (!claveSaludManual) return undefined
        const norm = normalizarCelular(nuevoCelular)
        const p =
            planillasSaludState[claveSaludManual] ||
            (norm ? planillasSaludState[norm] : undefined)
        return calcularResumenSalud(p)
    }, [claveSaludManual, nuevoCelular, planillasSaludState])

    const { totalEstimadoManual, montoDescuentoManual } = useMemo(() => {
        const base = parsePrecioServicioBase(nuevoServicio)
        const adic = calcularTotalAdicionales(nuevoAdicionales)
        const bruto = base + adic
        if (bruto <= 0) {
            return { totalEstimadoManual: 0, montoDescuentoManual: 0 }
        }
        const desc = Math.round(bruto * (nuevoDescuento / 100))
        return {
            totalEstimadoManual: Math.max(0, bruto - desc),
            montoDescuentoManual: desc
        }
    }, [nuevoServicio, nuevoAdicionales, nuevoDescuento])

    const sena50Manual = Math.round(totalEstimadoManual * 0.5)
    const montoAbonadoManual =
        nuevoEstadoPago === 'pagado_total'
            ? totalEstimadoManual
            : nuevoEstadoPago === 'pagado_sena'
              ? sena50Manual
              : 0
    const saldoRestanteManual = Math.max(0, totalEstimadoManual - montoAbonadoManual)

    // Panel de Configuración de Horarios del Día (Horario Especial / Reducido / Cerrado)
    const [showConfigHorarios, setShowConfigHorarios] = useState(false)
    const [horariosConfigSel, setHorariosConfigSel] = useState<string[]>([])
    const [horarioCustomDia, setHorarioCustomDia] = useState('')
    const [motivoConfigDia, setMotivoConfigDia] = useState('')
    const [guardandoConfigDia, setGuardandoConfigDia] = useState(false)

    // Panel de Reprogramación Masiva por Imprevisto (cuando hay turnos de clientes afectados)
    const [showReprogramarImprevisto, setShowReprogramarImprevisto] = useState(false)
    const [modoMasivo, setModoMasivo] = useState<'cliente_elige' | 'mover_dia'>('cliente_elige')
    const [motivoImprevisto, setMotivoImprevisto] = useState('')
    const [desdeHoraFiltro, setDesdeHoraFiltro] = useState('')
    const [fechaDestinoMasiva, setFechaDestinoMasiva] = useState('')
    const [bloquearDiaCheck, setBloquearDiaCheck] = useState(true)
    const [procesandoMasivo, setProcesandoMasivo] = useState(false)
    const [avisosCola, setAvisosCola] = useState<AvisoReprogramacionCliente[]>([])
    const [avisadosSet, setAvisadosSet] = useState<Record<number, boolean>>({})

    // Estado reactivo local de jornadas especiales para reflejar cambios instantáneamente
    const [localJornadas, setLocalJornadas] = useState<any[]>(() => config?.jornadas_especiales || [])

    useEffect(() => {
        if (!showConfigHorarios && config?.jornadas_especiales) {
            setLocalJornadas(config.jornadas_especiales)
        }
    }, [config?.jornadas_especiales, showConfigHorarios])

    useEffect(() => {
        setMounted(true)

        fetch('/api/servicios')
            .then(r => (r.ok ? r.json() : []))
            .then(data => {
                if (Array.isArray(data)) setServiciosLista(data)
            })
            .catch(() => {})
    }, [])

    const handleSelectDate = (d: Date) => {
        setSelectedDate(d)
        if (d.getMonth() !== viewDate.getMonth() || d.getFullYear() !== viewDate.getFullYear()) {
            setViewDate(new Date(d.getFullYear(), d.getMonth(), 1))
        }
    }

    // Mapa de historial por cliente (celular normalizado) incluyendo etiqueta CRM manual o automática
    const historialPorCliente = useMemo(() => {
        const hoyStr = getHoyUTC3()
        const map = new Map<
            string,
            {
                totalTurnos: number
                completados: number
                ausencias: number
                etiqueta?: 'vip' | 'frecuente' | 'nueva' | 'atencion'
            }
        >()
        for (const r of reservasList) {
            const norm = normalizarCelular(r.celular)
            const nombreLimpio = (r.nombre || '').toLowerCase().trim()
            const key =
                norm && norm !== '3813013850'
                    ? norm
                    : norm === '3813013850'
                      ? `${norm}_${nombreLimpio}`
                      : `nombre:${nombreLimpio}`
            const ef = getEstadoEfectivo(r)
            const cur = map.get(key) || { totalTurnos: 0, completados: 0, ausencias: 0 }
            cur.totalTurnos += 1
            if (ef === 'completado' || (ef === 'confirmado' && r.fecha <= hoyStr)) {
                cur.completados += 1
            }
            if (ef === 'ausente') cur.ausencias += 1
            map.set(key, cur)
        }
        for (const [k, cur] of map.entries()) {
            const crmEt = fichasCRM?.[k]?.etiqueta
            if (crmEt && crmEt !== 'auto') {
                cur.etiqueta = crmEt
            } else if (cur.ausencias >= 2) {
                cur.etiqueta = 'atencion'
            } else if (cur.completados >= 5) {
                cur.etiqueta = 'vip'
            } else if (cur.completados >= 2) {
                cur.etiqueta = 'frecuente'
            } else {
                cur.etiqueta = 'nueva'
            }
        }
        return map
    }, [reservasList, fichasCRM])

    // Lista de turnos PENDIENTES futuros para confirmar con 1 toque
    const pendientesFuturos = useMemo(() => {
        const hoyStr = getHoyUTC3()
        return reservasList
            .filter(r => r.fecha >= hoyStr && getEstadoEfectivo(r) === 'pendiente')
            .sort((a, b) => `${a.fecha}_${a.horario}`.localeCompare(`${b.fecha}_${b.horario}`))
    }, [reservasList])

    const handlePrevMonth = () => {
        setViewDate(prev => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))
    }

    const handleNextMonth = () => {
        setViewDate(prev => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))
    }

    const handleGoToday = () => {
        const now = getAhoraArgentina()
        setViewDate(new Date(now.getFullYear(), now.getMonth(), 1))
        setSelectedDate(now)
    }

    const handleCambiarMesesCliente = async (nuevosMeses: number) => {
        setMesesCliente(nuevosMeses)
        const toastId = toast.loading('Actualizando meses visibles para clientes...')
        try {
            const { actualizarMesesVisiblesAction } = await import('@/app/admin/actions')
            const { notificarCambioEnTiempoReal } = await import('@/app/providers')
            const res = await actualizarMesesVisiblesAction(nuevosMeses)
            if (res.error) {
                toast.error(res.error, { id: toastId })
            } else {
                notificarCambioEnTiempoReal('config')
                toast.success(
                    `El calendario del cliente ahora muestra ${nuevosMeses} ${nuevosMeses === 1 ? 'mes' : 'meses'}`,
                    { id: toastId }
                )
                router.refresh()
            }
        } catch {
            toast.error('No se pudo guardar el ajuste', { id: toastId })
        }
    }

    const handleEventClick = (reserva: Reserva) => {
        const meta = parseReservaMeta(reserva.mp_preference_id, reserva.id)
        const estadoEfectivo = getEstadoEfectivo(reserva)
        setModalData({
            id: reserva.id,
            cliente: reserva.nombre,
            servicio: reserva.servicio,
            fecha: reserva.fecha,
            hora: (reserva.horario || '').replace(/^~/, '').split('#')[0].substring(0, 5),
            estado: estadoEfectivo,
            celular: reserva.celular,
            email: reserva.email,
            notificacion_enviada: reserva.notificacion_enviada,
            fecha_nacimiento: reserva.fecha_nacimiento,
            descuento_aplicado: reserva.descuento_aplicado,
            descuento_motivo: meta.descuentoMotivo,
            monto_sena: reserva.monto_sena,
            metodo_pago: reserva.metodo_pago,
            estado_pago: reserva.estado_pago,
            reprogramado: reserva.reprogramado,
            codigo: meta.codigo,
            ocupa_bloque_siguiente: meta.ocupaBloqueSiguiente,
            dias_recordatorio_service: meta.diasRecordatorioService || 18,
            service_recordado: !!meta.serviceRecordado,
            notas_turno: meta.notasTurno || '',
            precio_personalizado: meta.precioPersonalizado,
            adicionales: meta.adicionalesSeleccionados || [],
            historial_eventos: meta.historial || [],
            mp_preference_id: reserva.mp_preference_id
        })
        setVistaActiva('detalle_turno')
    }

    const confirmarRapido = async (r: Reserva) => {
        if (confirmandoId === r.id) return
        setConfirmandoId(r.id)
        const toastId = toast.loading(`Confirmando turno de ${r.nombre}...`)
        try {
            const res = await fetch(`/api/admin/reservas/${r.id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ estado: 'confirmado' })
            })
            if (!res.ok) throw new Error()
            setReservasList(prev =>
                prev.map(item =>
                    item.id === r.id ? { ...item, estado: 'confirmado' } : item
                )
            )
            toast.success(`Turno de ${r.nombre} confirmado`, { id: toastId })
            router.refresh()
            notificarCambioEnTiempoReal('reservas')
        } catch {
            toast.error('No se pudo confirmar el turno', { id: toastId })
        } finally {
            setConfirmandoId(null)
        }
    }

    const dayReservas = useMemo(() => {
        return reservasList
            .filter(r => r.fecha === selectedDayStr)
            .sort((a, b) => a.horario.localeCompare(b.horario))
    }, [reservasList, selectedDayStr])

    const jornadaEspecialDelDia = useMemo(() => {
        const list = localJornadas || []
        return list.find((j: any) => j.fecha === selectedDayStr)
    }, [localJornadas, selectedDayStr])

    // Sincronizar automáticamente la selección de horarios cuando cambia el día seleccionado o su jornada
    useEffect(() => {
        if (jornadaEspecialDelDia) {
            if (jornadaEspecialDelDia.tipo === 'reducido') {
                setHorariosConfigSel(
                    Array.isArray(jornadaEspecialDelDia.horarios) ? [...jornadaEspecialDelDia.horarios] : []
                )
            } else {
                setHorariosConfigSel([])
            }
            setMotivoConfigDia(jornadaEspecialDelDia.motivo || '')
        } else {
            const resDia = getHorariosDelDia(selectedDayStr, {
                horario_semanal: config?.horario_semanal,
                fechas_nocturno_habilitado: localNocturnos
            })
            setHorariosConfigSel(resDia.cerrado ? [] : [...resDia.horarios])
            setMotivoConfigDia('')
        }
    }, [selectedDayStr, jornadaEspecialDelDia, config?.horario_semanal, localNocturnos])

    const infoEstadoDia = useMemo(() => {
        const isSun = selectedDate.getDay() === 0
        if (jornadaEspecialDelDia?.tipo === 'cerrado') {
            return {
                badge: '🔴 Cerrado',
                detalle: jornadaEspecialDelDia.motivo || 'Feriado / Sin atención',
                tipo: 'cerrado'
            }
        }
        if (jornadaEspecialDelDia?.tipo === 'reducido') {
            const count = Array.isArray(jornadaEspecialDelDia.horarios)
                ? jornadaEspecialDelDia.horarios.length
                : 0
            if (count === 0) {
                return {
                    badge: '🔴 Cerrado',
                    detalle: jornadaEspecialDelDia.motivo || 'Sin horarios habilitados',
                    tipo: 'cerrado'
                }
            }
            return {
                badge: `⚡ Especial: ${count} ${count === 1 ? 'turno' : 'turnos'}`,
                detalle: (jornadaEspecialDelDia.horarios || []).join(', ') + ' hs',
                tipo: 'reducido'
            }
        }
        const resSemanal = getHorariosDelDia(selectedDayStr, {
            horario_semanal: config?.horario_semanal,
            fechas_nocturno_habilitado: localNocturnos
        })
        if (resSemanal.cerrado) {
            return {
                badge: isSun ? '⚪ Domingo Cerrado' : '⚪ Día Cerrado',
                detalle: 'Cerrado por configuración semanal',
                tipo: 'cerrado'
            }
        }
        const hs = resSemanal.horarios
        return {
            badge: isSun ? `☀️ Domingo Activo (${hs.length})` : `🟢 Horario Habitual (${hs.length} turnos)`,
            detalle: hs.length > 0 ? `${hs[0]} a ${hs[hs.length - 1]} hs (${hs.length} turnos)` : 'Sin turnos',
            tipo: 'habitual'
        }
    }, [selectedDate, selectedDayStr, jornadaEspecialDelDia, config?.horario_semanal, localNocturnos])

    const intervaloActual = Number(config?.intervalo_minutos) || 90

    const formatearFin = (h: string) => {
        const parts = (h || '08:30').split(':')
        let hora = parseInt(parts[0], 10) || 0
        let min = parseInt(parts[1], 10) || 0
        min += intervaloActual
        hora += Math.floor(min / 60)
        min = min % 60
        return `${String(hora).padStart(2, '0')}:${String(min).padStart(2, '0')} hs`
    }

    const toggleSlot = (h: string) => {
        setHorariosConfigSel(prev => {
            if (prev.includes(h)) {
                return prev.filter(x => x !== h)
            } else {
                return [...prev, h].sort()
            }
        })
    }

    const resetFormularioManual = () => {
        setNuevoNombre('')
        setNuevoCelular('')
        setNuevoFechaNac('')
        setNuevoServicio('')
        setNuevoAdicionales([])
        setNuevoDescuento(0)
        setNuevoDescuentoMotivo('')
        setNuevoEstadoPago('pendiente')
        setNuevoMetodoPago('local')
        setNuevoOcupaBloque(false)
        setNuevoNotas('')
        setNuevoPoliticaAceptada(true)
        setCargarSaludManual(false)
        setRespuestasSaludManual({})
    }

    const handleCrearTurnoManual = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!slotLibreElegido || !nuevoNombre || !nuevoServicio) {
            toast.error('Completá el nombre de la clienta y el servicio.')
            return
        }

        let respuestasSaludValidas: RespuestasPlanillaSalud | undefined
        if (cargarSaludManual && !resumenSaludManualExistente) {
            const payloadSalud: Record<string, { valor: 'si' | 'no'; detalle?: string }> = {}
            for (const def of PREGUNTAS_PLANILLA_SALUD) {
                const item = respuestasSaludManual[def.id]
                if (!item?.valor) {
                    toast.error(`Respondé la pregunta ${def.numero} de la Planilla Pre-Turno.`)
                    return
                }
                const det = (item.detalle || '').trim()
                if (def.requiereDetalleSiSi && item.valor === 'si' && det.length < 2) {
                    toast.error(`Especificá el detalle en la pregunta ${def.numero} de la Planilla Pre-Turno.`)
                    return
                }
                payloadSalud[def.id] = { valor: item.valor, ...(det ? { detalle: det } : {}) }
            }
            respuestasSaludValidas = payloadSalud as RespuestasPlanillaSalud
        }

        setGuardandoManual(true)
        const toastId = toast.loading('Asignando turno...')
        try {
            const gcSeleccionada = giftCardIdSel
                ? giftCardsActivas.find((g: any) => g.id === giftCardIdSel)
                : null
            const { crearTurnoManualAdmin } = await import('@/app/admin/actions')
            const res = await crearTurnoManualAdmin({
                nombre: nuevoNombre,
                celular: nuevoCelular,
                fecha_nacimiento: nuevoFechaNac || undefined,
                servicio: nuevoServicio,
                adicionales: nuevoAdicionales,
                descuento_aplicado: nuevoDescuento,
                descuento_motivo: nuevoDescuentoMotivo || undefined,
                estado_pago: nuevoEstadoPago,
                metodo_pago: nuevoMetodoPago,
                ocupaBloqueSiguiente: nuevoOcupaBloque,
                notas_turno: nuevoNotas || undefined,
                politica_aceptada: nuevoPoliticaAceptada,
                fecha: selectedDayStr,
                horario: slotLibreElegido,
                estado: 'confirmado',
                respuestasSalud: respuestasSaludValidas,
                gift_card_id: gcSeleccionada?.id || undefined,
                gift_card_codigo: gcSeleccionada?.codigo || undefined
            })
            if (res.error) {
                toast.error(res.error, { id: toastId })
            } else {
                toast.success('Turno asignado y confirmado ✓', { id: toastId })
                if (res.reserva) {
                    setReservasList(prev => {
                        const sinDuplicado = prev.filter(r => r.id !== res.reserva.id)
                        return [...sinDuplicado, res.reserva]
                    })
                }
                if (res.planillaSalud) {
                    setPlanillasSaludState(prev => ({
                        ...prev,
                        [res.planillaSalud!.key]: res.planillaSalud!
                    }))
                }
                if (giftCardIdSel) {
                    setGiftCardsActivas(prev => prev.filter(g => g.id !== giftCardIdSel))
                }
                setGiftCardIdSel('')
                setSlotLibreElegido(null)
                resetFormularioManual()
                router.refresh()
                notificarCambioEnTiempoReal('reservas')
            }
        } catch {
            toast.error('Error al asignar el turno', { id: toastId })
        }
        setGuardandoManual(false)
    }

    const guardarHorariosDia = async () => {
        setGuardandoConfigDia(true)
        const toastId = toast.loading('Guardando horarios para este día...')
        try {
            const { guardarJornadaEspecialAction } = await import('@/app/admin/actions')
            const tipoFinal = horariosConfigSel.length === 0 ? 'cerrado' : 'reducido'
            const horariosOrdenados = [...horariosConfigSel].sort()
            const activosAfectados = dayReservas.filter(r => {
                if (!esTurnoActivoEnGrilla(r)) return false
                if (tipoFinal === 'cerrado') return true
                const hClean = (r.horario || '').replace(/^~/, '').split('#')[0].substring(0, 5)
                return !horariosOrdenados.includes(hClean)
            })
            const motivoFinal =
                motivoConfigDia ||
                (tipoFinal === 'cerrado'
                    ? 'Día cerrado'
                    : selectedDate.getDay() === 0
                      ? 'Atención en domingo'
                      : 'Horario especial')

            const res = await guardarJornadaEspecialAction({
                fecha: selectedDayStr,
                tipo: tipoFinal,
                horarios: tipoFinal === 'cerrado' ? [] : horariosOrdenados,
                motivo: motivoFinal
            })

            if (res.error) {
                toast.error(res.error, { id: toastId })
            } else {
                setLocalJornadas(prev => {
                    const resto = prev.filter((j: any) => j.fecha !== selectedDayStr)
                    return [
                        ...resto,
                        {
                            fecha: selectedDayStr,
                            tipo: tipoFinal,
                            horarios: tipoFinal === 'cerrado' ? [] : horariosOrdenados,
                            motivo: motivoFinal
                        }
                    ]
                })
                if (activosAfectados.length > 0) {
                    toast.warning(
                        `Atención: guardamos el cambio, pero hay ${activosAfectados.length} turno(s) activo(s) fuera del nuevo horario. Usá "Reprogramar por Imprevisto" para avisar a las clientas.`,
                        { id: toastId, duration: 7000 }
                    )
                } else {
                    toast.success(
                        tipoFinal === 'cerrado'
                            ? 'Día configurado como CERRADO'
                            : `Horarios guardados: ${horariosOrdenados.length} turnos habilitados`,
                        { id: toastId }
                    )
                }
                setShowConfigHorarios(false)
                router.refresh()
                notificarCambioEnTiempoReal('config')
            }
        } catch {
            toast.error('Error al guardar la configuración de horarios', { id: toastId })
        } finally {
            setGuardandoConfigDia(false)
        }
    }

    const ejecutarReprogramacionMasiva = async () => {
        setProcesandoMasivo(true)
        const toastId = toast.loading('Aplicando reprogramación por imprevisto...')
        try {
            const { reprogramarMasivoImprevisto } = await import('@/app/admin/actions')

            const res = await reprogramarMasivoImprevisto({
                fecha: selectedDayStr,
                desdeHora: desdeHoraFiltro || undefined,
                motivo: motivoImprevisto || undefined,
                modo: modoMasivo,
                fechaDestino: modoMasivo === 'mover_dia' ? fechaDestinoMasiva : undefined,
                bloquearDia: bloquearDiaCheck
            })

            if (res.error) {
                toast.error(res.error, { id: toastId })
            } else {
                toast.success(
                    res.avisos && res.avisos.length > 0
                        ? `Se reprogramaron ${res.avisos.length} turnos. Avisales por WhatsApp abajo.`
                        : res.mensaje || 'Cambios aplicados',
                    { id: toastId }
                )
                setAvisosCola(res.avisos || [])
                router.refresh()
                notificarCambioEnTiempoReal('reservas')
                if (bloquearDiaCheck) {
                    setLocalJornadas(prev => {
                        const resto = prev.filter((j: any) => j.fecha !== selectedDayStr)
                        return [
                            ...resto,
                            {
                                fecha: selectedDayStr,
                                tipo: 'cerrado',
                                horarios: [],
                                motivo: motivoImprevisto || 'Cerrado por imprevisto'
                            }
                        ]
                    })
                    notificarCambioEnTiempoReal('config')
                }
            }
        } catch {
            toast.error('Error al procesar la reprogramación masiva', { id: toastId })
        } finally {
            setProcesandoMasivo(false)
        }
    }

    const restaurarDiaNormal = async () => {
        const toastId = toast.loading('Restaurando horario habitual...')
        try {
            const { eliminarJornadaEspecialAction } = await import('@/app/admin/actions')
            await eliminarJornadaEspecialAction(selectedDayStr)
            setLocalJornadas(prev => prev.filter((j: any) => j.fecha !== selectedDayStr))
            toast.success('Día restaurado a su horario habitual', { id: toastId })
            setShowConfigHorarios(false)
            router.refresh()
            notificarCambioEnTiempoReal('config')
        } catch {
            toast.error('Error al restaurar el día', { id: toastId })
        }
    }

    const armarWppAvisoCola = (a: AvisoReprogramacionCliente) => {
        const origin = typeof window !== 'undefined' ? window.location.origin : ''
        const link = `${origin}/mi-turno/${a.codigo}?accion=reprogramar`
        const fAnt = a.fechaAnterior.split('-').reverse().join('/')
        const srv = a.servicio.split('(')[0].trim()
        const nombreNeg = config?.nombre_negocio || 'Pintaditas Nails'
        const direccionSalon =
            config?.cms?.footer?.ubicacion ||
            config?.cms?.footer?.direccion ||
            config?.direccion ||
            DIRECCION_SALON_DEFAULT
        const firma = obtenerFirmaSalon(nombreNeg)

        const msg = a.nuevaFecha
            ? renderizarPlantillaWhatsApp(
                  'reprogramacion_turno',
                  {
                      nombre: a.nombre,
                      negocio: nombreNeg,
                      cambio_anterior: `\n• *Turno anterior:* ${fAnt} a las ${a.horarioAnterior} hs`,
                      fecha: a.nuevaFecha.split('-').reverse().join('/'),
                      horario: a.nuevoHorario || a.horarioAnterior,
                      servicio: srv,
                      direccion: direccionSalon,
                      link,
                      firma
                  },
                  config?.plantillas_whatsapp
              )
            : renderizarPlantillaWhatsApp(
                  'imprevisto_masivo',
                  {
                      nombre: a.nombre,
                      negocio: nombreNeg,
                      servicio: srv,
                      fecha_anterior: fAnt,
                      horario_anterior: a.horarioAnterior,
                      link,
                      firma
                  },
                  config?.plantillas_whatsapp
              )

        return construirUrlWhatsApp(a.wppPhone, msg)
    }

    const selectedDateLabel = `${dayNamesLong[selectedDate.getDay()]}, ${selectedDate.getDate()} de ${monthNames[selectedDate.getMonth()]}`

    const cargarGiftCardsActivas = () => {
        fetch('/api/admin/gift-cards', { cache: 'no-store' })
            .then(r => (r.ok ? r.json() : null))
            .then(d => {
                if (Array.isArray(d?.giftCards)) {
                    setGiftCardsActivas(
                        d.giftCards.filter((g: any) => g.estado === 'activa' && !g.reserva_id)
                    )
                }
            })
            .catch(() => {})
    }

    const dayReservasActivas = useMemo(
        () => dayReservas.filter(r => esTurnoActivoEnGrilla(r)),
        [dayReservas]
    )

    const horasActivasUnicasDia = useMemo(() => {
        const set = new Set<string>()
        for (const r of dayReservasActivas) {
            const h = (r.horario || '').replace(/^~/, '').split('#')[0].substring(0, 5)
            if (h) set.add(h)
        }
        return Array.from(set).sort()
    }, [dayReservasActivas])

    const clienteHistModal = (() => {
        if (!modalData) return undefined
        const norm = normalizarCelular(modalData.celular)
        const nom = (modalData.cliente || '').toLowerCase().trim()
        const key =
            norm && norm !== '3813013850'
                ? norm
                : norm === '3813013850'
                  ? `${norm}_${nom}`
                  : `nombre:${nom}`
        return historialPorCliente.get(key)
    })()

    if (!mounted) {
        return (
            <div className="w-full flex justify-center items-center py-20 min-h-[400px] bg-white/90 backdrop-blur-sm rounded-[2rem] border border-orange-200/50">
                <div className="flex flex-col items-center gap-3">
                    <div className="w-8 h-8 border-4 border-rose-300 border-t-transparent rounded-full animate-spin" />
                    <span className="text-stone-500 font-medium text-sm">
                        Sincronizando agenda...
                    </span>
                </div>
            </div>
        )
    }

    return (
        <div className="w-full">
            <div className="w-full relative bg-white/90 backdrop-blur-sm p-4 md:p-6 rounded-[1.5rem] md:rounded-[2rem] border border-orange-200/50 shadow-md overflow-hidden">
                {/* Barra de Pestañas (Tabs) de la Agenda */}
                <div className="flex flex-wrap items-center gap-2 mb-6 pb-3 border-b border-stone-200">
                    <button
                        type="button"
                        onClick={() => setVistaActiva('calendario')}
                        className={`px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-black transition flex items-center justify-start gap-2 text-left cursor-pointer ${
                            vistaActiva === 'calendario' ||
                            (vistaActiva === 'detalle_turno' && !modalData)
                                ? 'bg-stone-900 text-white shadow-sm'
                                : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                        }`}
                    >
                        <span className="shrink-0 leading-none">📅</span>
                        <span className="text-left">Calendario y Grilla del Día</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => setVistaActiva('recordatorios_manana')}
                        className={`px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-black transition flex items-center justify-start gap-2 text-left cursor-pointer ${
                            vistaActiva === 'recordatorios_manana'
                                ? 'bg-stone-900 text-white shadow-sm'
                                : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                        }`}
                    >
                        <span className="shrink-0 leading-none">🔔</span>
                        <span className="text-left">Turnos de Mañana</span>
                        {resumenManana.total === 0 ? (
                            <span
                                className={`text-[10px] px-2 py-0.5 rounded-full font-black shrink-0 ${
                                    vistaActiva === 'recordatorios_manana'
                                        ? 'bg-stone-700 text-stone-200'
                                        : 'bg-stone-200 text-stone-600'
                                }`}
                            >
                                0
                            </span>
                        ) : resumenManana.sinAvisar > 0 ? (
                            <span className="text-[10px] px-2 py-0.5 rounded-full font-black bg-amber-400 text-stone-950 shadow-2xs shrink-0">
                                {resumenManana.sinAvisar} por avisar
                            </span>
                        ) : (
                            <span className="text-[10px] px-2 py-0.5 rounded-full font-black bg-emerald-500 text-white shadow-2xs shrink-0">
                                ✓ {resumenManana.total}/{resumenManana.total} avisadas
                            </span>
                        )}
                    </button>

                    <button
                        type="button"
                        onClick={() => setVistaActiva('panorama_turnos')}
                        className={`px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-black transition flex items-center justify-start gap-2 text-left cursor-pointer ${
                            vistaActiva === 'panorama_turnos'
                                ? 'bg-stone-900 text-white shadow-sm'
                                : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                        }`}
                    >
                        <span className="shrink-0 leading-none">📊</span>
                        <span className="text-left">Panorama (Semana / Quincena / Mes)</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => setGiftCardModalOpen(true)}
                        className="px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-black transition flex items-center justify-start gap-2 text-left bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 cursor-pointer"
                    >
                        <Gift className="w-4 h-4 text-rose-600 shrink-0" />
                        <span className="text-left">Gift Cards</span>
                        {giftCardsPendientes > 0 && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full font-black bg-amber-400 text-stone-950 shadow-2xs shrink-0">
                                {giftCardsPendientes} por cobrar
                            </span>
                        )}
                    </button>

                    {modalData && (
                        <div
                            className={`inline-flex items-center rounded-2xl border transition overflow-hidden ${
                                vistaActiva === 'detalle_turno'
                                    ? 'bg-gradient-to-r from-rose-500 to-orange-500 text-white border-transparent shadow-sm'
                                    : 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100'
                            }`}
                        >
                            <button
                                type="button"
                                onClick={() => setVistaActiva('detalle_turno')}
                                className="px-4 py-2.5 text-xs sm:text-sm font-black flex items-center gap-2 cursor-pointer"
                            >
                                <span>
                                    💅 Pestaña del Turno: {modalData.cliente} ({modalData.hora} hs)
                                </span>
                            </button>
                            <button
                                type="button"
                                title="Cerrar pestaña del turno"
                                onClick={() => {
                                    setModalData(null)
                                    setVistaActiva('calendario')
                                }}
                                className={`px-2.5 py-2.5 border-l transition cursor-pointer ${
                                    vistaActiva === 'detalle_turno'
                                        ? 'border-white/25 hover:bg-black/15 text-white'
                                        : 'border-rose-200 hover:bg-rose-200/60 text-rose-700'
                                }`}
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        </div>
                    )}
                </div>

                {vistaActiva === 'recordatorios_manana' ? (
                    <RecordatoriosMananaPanel
                        mananaStr={mananaStr}
                        reservas={reservasList}
                        config={config}
                        historialPorCliente={historialPorCliente}
                        planillasSalud={planillasSaludState}
                        giftCards={giftCardsLista}
                        onOpenTurno={r => handleEventClick(r)}
                        onIrAGrillaFecha={fechaStr => {
                            const [y, m, d] = (fechaStr || '').split('-').map(Number)
                            if (y && m && d) {
                                handleSelectDate(new Date(y, m - 1, d, 12, 0, 0))
                            }
                            setVistaActiva('calendario')
                        }}
                        onUpdateReservaLocal={(id, changes) => {
                            setReservasList(prev =>
                                prev.map(r => (r.id === id ? { ...r, ...changes } : r))
                            )
                        }}
                    />
                ) : vistaActiva === 'panorama_turnos' ? (
                    <PanoramaTurnosPanel
                        reservas={reservasList}
                        config={config}
                        localJornadas={localJornadas}
                        historialPorCliente={historialPorCliente}
                        onOpenTurno={r => handleEventClick(r)}
                        onIrAGrillaFecha={fechaStr => {
                            const [y, m, d] = (fechaStr || '').split('-').map(Number)
                            if (y && m && d) {
                                handleSelectDate(new Date(y, m - 1, d, 12, 0, 0))
                            }
                            setVistaActiva('calendario')
                        }}
                    />
                ) : modalData && vistaActiva === 'detalle_turno' ? (
                    <TurnoModal
                        modalData={modalData}
                        setModalData={val => {
                            setModalData(val)
                            if (!val) setVistaActiva('calendario')
                        }}
                        config={config}
                        serviciosCatalogo={serviciosLista}
                        historialCliente={clienteHistModal}
                        planillasSalud={planillasSaludState}
                        giftCards={giftCardsLista}
                        onUpdated={partial => {
                            if (partial?.id) {
                                setReservasList(prev =>
                                    prev.map(r =>
                                        r.id === partial.id
                                            ? {
                                                  ...r,
                                                  ...(partial.nombre !== undefined
                                                      ? { nombre: partial.nombre }
                                                      : {}),
                                                  ...(partial.servicio !== undefined
                                                      ? { servicio: partial.servicio }
                                                      : {}),
                                                  ...(partial.fecha !== undefined
                                                      ? { fecha: partial.fecha }
                                                      : {}),
                                                  ...(partial.horario !== undefined
                                                      ? { horario: partial.horario }
                                                      : {}),
                                                  ...(partial.estado !== undefined
                                                      ? { estado: partial.estado }
                                                      : {}),
                                                  ...(partial.estado_pago !== undefined
                                                      ? { estado_pago: partial.estado_pago }
                                                      : {}),
                                                  ...(partial.metodo_pago !== undefined
                                                      ? { metodo_pago: partial.metodo_pago }
                                                      : {}),
                                                  ...(partial.notificacion_enviada !== undefined
                                                      ? {
                                                            notificacion_enviada:
                                                                partial.notificacion_enviada
                                                        }
                                                      : {}),
                                                  ...(partial.descuento_aplicado !== undefined
                                                      ? {
                                                            descuento_aplicado:
                                                                partial.descuento_aplicado
                                                        }
                                                      : {}),
                                                  ...(partial.mp_preference_id !== undefined
                                                      ? {
                                                            mp_preference_id:
                                                                partial.mp_preference_id
                                                        }
                                                      : {})
                                              }
                                            : r
                                    )
                                )
                            }
                        }}
                    />
                ) : (
                <>
                    {/* Barra rápida de turnos PENDIENTES (Confirmación en 1 toque) */}
                    {pendientesFuturos.length > 0 && (
                <div className="mb-6 bg-amber-50/95 border border-amber-300 rounded-2xl p-4 shadow-sm">
                    <div className="flex items-center justify-between mb-2.5">
                        <span className="text-xs font-black uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                            <AlertCircle className="w-4 h-4 text-amber-600" />
                            Turnos pendientes de confirmación ({pendientesFuturos.length})
                        </span>
                        <span className="text-[11px] text-amber-700 font-medium">
                            Auto-confirmación a los {config?.minutos_autoconfirmacion || 10} min
                        </span>
                    </div>
                    <div className="flex flex-col gap-2">
                        {pendientesFuturos.slice(0, 5).map(p => {
                            const meta = parseReservaMeta(p.mp_preference_id, p.id)
                            const desglosePend = calcularDesgloseReserva(p)
                            const infoGcPend = obtenerInfoGiftCardReserva(p)
                            const origin =
                                typeof window !== 'undefined' ? window.location.origin : ''
                            const nombreNeg = config?.nombre_negocio || 'Pintaditas Nails'
                            const direccionSalon =
                                config?.cms?.footer?.ubicacion ||
                                config?.cms?.footer?.direccion ||
                                config?.direccion ||
                                DIRECCION_SALON_DEFAULT
                            const pagoInfoPend = infoGcPend.esGiftCard
                                ? desglosePend.saldoRestante > 0 && p.estado_pago === 'pagado_sena'
                                    ? `\n🎁 *Gift Card:* ${infoGcPend.codigo || 'Regalo'} (Servicio cubierto) · Extras a abonar en salón: $${desglosePend.saldoRestante.toLocaleString('es-AR')}`
                                    : infoGcPend.montoExtrasFueraGc > 0
                                      ? `\n🎁 *Gift Card:* ${infoGcPend.codigo || 'Regalo'} (Servicio cubierto) · Extras a abonar en salón: $${infoGcPend.montoExtrasFueraGc.toLocaleString('es-AR')}`
                                      : `\n🎁 *Gift Card:* ${infoGcPend.codigo ? `${infoGcPend.codigo} (Cubierto por regalo)` : 'Cubierto por regalo'}`
                                : p.estado_pago === 'pagado_total'
                                  ? '\n✅ *Estado de pago:* Abonado en su totalidad'
                                  : p.estado_pago === 'pagado_sena'
                                    ? `\n💳 *Estado de pago:* Seña abonada ($${desglosePend.montoAbonado.toLocaleString('es-AR')}) · Saldo en salón: $${desglosePend.saldoRestante.toLocaleString('es-AR')}`
                                    : ''
                            const labelsAdicPend = obtenerLabelsAdicionales(
                                desglosePend.adicionalesIds
                            )
                            const adicPendTxt =
                                labelsAdicPend.length > 0
                                    ? `\n✨ *Adicionales:* ${labelsAdicPend.join(', ')}`
                                    : ''
                            const msgConfirmPend = renderizarPlantillaWhatsApp(
                                'confirmacion_turno',
                                {
                                    nombre: p.nombre,
                                    negocio: nombreNeg,
                                    fecha: p.fecha.split('-').reverse().join('/'),
                                    horario: p.horario.substring(0, 5),
                                    servicio: p.servicio.split('(')[0].trim(),
                                    adicionales: adicPendTxt,
                                    total: infoGcPend.esGiftCard
                                        ? `Cubierto por Gift Card${infoGcPend.codigo ? ` ${infoGcPend.codigo}` : ''} 🎁`
                                        : `$${desglosePend.totalFinal.toLocaleString('es-AR')}`,
                                    pago_info: pagoInfoPend,
                                    direccion: direccionSalon,
                                    link: `${origin}/mi-turno/${meta.codigo}`,
                                    firma: obtenerFirmaSalon(nombreNeg)
                                },
                                config?.plantillas_whatsapp
                            )
                            const wpp = p.celular
                                ? construirUrlWhatsApp(celularParaWhatsapp(p.celular), msgConfirmPend)
                                : '#'
                            return (
                                <div
                                    key={p.id}
                                    className="bg-white rounded-xl p-3 border border-amber-200 flex flex-wrap items-center justify-between gap-2"
                                >
                                    <div className="min-w-0">
                                        <p className="text-sm font-bold text-stone-900 flex flex-wrap items-center gap-1.5">
                                            <span className="truncate">{p.nombre}</span>
                                            {infoGcPend.esGiftCard && (
                                                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-gradient-to-r from-rose-500 to-pink-600 text-white shrink-0">
                                                    🎁 Gift Card{infoGcPend.codigo ? ` · ${infoGcPend.codigo}` : ''}
                                                </span>
                                            )}
                                            <span className="text-xs font-normal text-stone-500">
                                                • {p.servicio.split('(')[0]}
                                            </span>
                                        </p>
                                        <p className="text-xs font-semibold text-amber-800">
                                            📅 {p.fecha.split('-').reverse().join('/')} a las{' '}
                                            {p.horario.substring(0, 5)} hs
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <button
                                            type="button"
                                            disabled={confirmandoId === p.id}
                                            onClick={() => confirmarRapido(p)}
                                            className="bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1 shadow-sm cursor-pointer"
                                        >
                                            <CheckCircle2 className="w-3.5 h-3.5" />{' '}
                                            {confirmandoId === p.id ? 'Confirmando...' : 'Confirmar'}
                                        </button>
                                        {p.celular && (
                                            <a
                                                href={wpp}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="bg-[#25D366] hover:bg-[#20b857] text-white text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1 shadow-sm"
                                            >
                                                <Send className="w-3.5 h-3.5" /> WhatsApp
                                            </a>
                                        )}
                                    </div>
                                </div>
                            )
                        })}
                    </div>
                </div>
            )}

            <WeekNavigator
                viewDate={viewDate}
                handlePrevMonth={handlePrevMonth}
                handleNextMonth={handleNextMonth}
                handleGoToday={handleGoToday}
                selectedDate={selectedDate}
                setSelectedDate={handleSelectDate}
                reservas={reservasList}
                jornadasEspeciales={localJornadas}
                fechasNocturnoHabilitado={localNocturnos}
                horarioSemanal={config?.horario_semanal}
                horaInicio={config?.hora_inicio}
                horaFin={config?.hora_fin}
                mesesVisiblesCliente={mesesCliente}
                onChangeMesesVisiblesCliente={handleCambiarMesesCliente}
            />

            {/* Barra de herramientas del día */}
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 bg-stone-50 border border-stone-200/80 rounded-2xl p-3.5 shadow-sm">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                        className={`px-3 py-1 rounded-full font-bold border flex items-center gap-1.5 ${
                            infoEstadoDia.tipo === 'cerrado'
                                ? 'bg-rose-100 text-rose-800 border-rose-300'
                                : infoEstadoDia.tipo === 'reducido'
                                  ? 'bg-amber-100 text-amber-900 border-amber-300'
                                  : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                        }`}
                    >
                        {infoEstadoDia.badge}
                    </span>
                    <span className="text-stone-600 font-medium hidden sm:inline">
                        {infoEstadoDia.detalle}
                    </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {/* Botón 1: Configurar Horarios del Día */}
                    <button
                        type="button"
                        onClick={() => {
                            setShowConfigHorarios(!showConfigHorarios)
                            setShowReprogramarImprevisto(false)
                        }}
                        className={`text-xs font-bold px-3.5 py-2 rounded-xl transition-all flex items-center gap-1.5 border shadow-sm ${
                            showConfigHorarios
                                ? 'bg-stone-900 text-white border-stone-900 ring-2 ring-rose-400/50'
                                : 'bg-white hover:bg-stone-50 text-stone-800 border-stone-300'
                        }`}
                        title="Elegí qué bloques de horarios habilitar o cerrar para este día"
                    >
                        <SlidersHorizontal className="w-3.5 h-3.5 text-rose-500" />
                        <span>Configurar Horarios del Día</span>
                    </button>

                    {/* Botón 2: Turno nocturno 21:00 hs */}
                    <button
                        type="button"
                        onClick={handleToggleNocturno}
                        disabled={togglingNocturno}
                        className={`text-xs font-bold px-3 py-2 rounded-xl transition-all flex items-center gap-1.5 border shadow-sm ${
                            isNocturnoHabilitado
                                ? 'bg-amber-500 hover:bg-amber-600 text-stone-950 border-amber-400 ring-2 ring-amber-300/50'
                                : 'bg-white hover:bg-stone-50 text-stone-700 border-stone-200'
                        }`}
                        title="Habilita o deshabilita el turno de las 21:00 hs para que los clientes puedan reservarlo online en esta fecha"
                    >
                        <span>🌙 Turno 21:00 hs:</span>
                        <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${
                                isNocturnoHabilitado
                                    ? 'bg-stone-950 text-amber-300'
                                    : 'bg-stone-200 text-stone-600'
                            }`}
                        >
                            {isNocturnoHabilitado ? 'Habilitado' : 'Deshabilitado'}
                        </span>
                    </button>

                    {/* Botón 3: Reprogramar por Imprevisto */}
                    <button
                        type="button"
                        onClick={() => {
                            setShowReprogramarImprevisto(!showReprogramarImprevisto)
                            setShowConfigHorarios(false)
                            setAvisosCola([])
                            setAvisadosSet({})
                        }}
                        className={`text-xs font-bold px-3.5 py-2 rounded-xl transition-all flex items-center gap-1.5 border shadow-sm cursor-pointer ${
                            showReprogramarImprevisto
                                ? 'bg-indigo-600 text-white border-indigo-700'
                                : 'bg-white hover:bg-stone-50 text-indigo-700 border-indigo-200'
                        }`}
                        title="Reprogramación masiva en caso de imprevistos con clientas agendadas"
                    >
                        <RefreshCw
                            className={`w-3.5 h-3.5 ${
                                showReprogramarImprevisto ? 'text-white' : 'text-indigo-600'
                            }`}
                        />
                        <span>Reprogramar por Imprevisto</span>
                        {dayReservasActivas.length > 0 && (
                            <span
                                className={`text-[10px] px-1.5 py-0.2 rounded-full font-black ${
                                    showReprogramarImprevisto
                                        ? 'bg-white/20 text-white'
                                        : 'bg-indigo-100 text-indigo-800'
                                }`}
                            >
                                {dayReservasActivas.length}
                            </span>
                        )}
                    </button>

                    {/* Botón 4: Restaurar Horario Habitual (si el día está personalizado) */}
                    {jornadaEspecialDelDia && (
                        <button
                            type="button"
                            onClick={restaurarDiaNormal}
                            className="text-xs font-bold text-stone-600 hover:text-stone-900 bg-white border border-stone-200 hover:bg-stone-100 px-3 py-2 rounded-xl"
                            title="Quitar cambios especiales y volver al horario estándar de este día"
                        >
                            Restaurar Habitual
                        </button>
                    )}
                </div>
            </div>

            {/* Modal Slide-Up 1: Configuración de Horarios del Día */}
            <BottomSheetModal
                isOpen={showConfigHorarios}
                onClose={() => setShowConfigHorarios(false)}
                maxWidthClass="max-w-2xl"
                headerClassName="bg-gradient-to-r from-rose-50/70 via-pink-50/40 to-white"
                icon={
                    <div className="w-10 h-10 rounded-2xl bg-rose-100 text-rose-600 border border-rose-200 flex items-center justify-center shadow-2xs">
                        <Clock className="w-5 h-5" />
                    </div>
                }
                badge={<span className="text-rose-500">Jornada & Atención</span>}
                title={`Configuración de Horarios: ${selectedDateLabel}`}
                subtitle="Seleccioná con 1 toque qué turnos estarán habilitados para reserva y atención en esta fecha, o cerrá el día completo."
                footer={
                    <div className="flex flex-wrap items-center gap-2 w-full">
                        <button
                            type="button"
                            onClick={() => setShowConfigHorarios(false)}
                            className="px-4 py-3 rounded-xl border border-stone-300 bg-white hover:bg-stone-100 text-stone-700 text-xs sm:text-sm font-bold transition cursor-pointer"
                        >
                            Cancelar
                        </button>
                        {jornadaEspecialDelDia && (
                            <button
                                type="button"
                                onClick={restaurarDiaNormal}
                                className="bg-amber-50 border border-amber-200 hover:bg-amber-100 text-amber-900 text-xs sm:text-sm font-bold px-4 py-3 rounded-xl transition cursor-pointer"
                            >
                                Restaurar Habitual
                            </button>
                        )}
                        <button
                            type="button"
                            disabled={guardandoConfigDia}
                            onClick={guardarHorariosDia}
                            className="flex-1 bg-stone-900 hover:bg-stone-800 text-white text-xs sm:text-sm font-black px-5 py-3 rounded-xl shadow-md disabled:opacity-50 flex items-center justify-center gap-2 transition cursor-pointer"
                        >
                            {guardandoConfigDia ? 'Guardando...' : 'Aplicar y Guardar Horarios'}
                        </button>
                    </div>
                }
            >
                <div className="space-y-4">
                    {/* Plantillas rápidas */}
                    <div className="bg-stone-50 border border-stone-200/90 rounded-2xl p-3.5 sm:p-4">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-3">
                            <span className="text-[11px] font-black uppercase text-stone-500 tracking-wider flex items-center gap-1.5">
                                ⚡ Plantillas Rápidas de Horario:
                            </span>
                            <button
                                type="button"
                                onClick={() => setHorariosConfigSel([])}
                                className="w-full sm:w-auto text-xs font-bold px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 transition flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer"
                                title="Desmarcar todos los turnos para indicar que el día no tendrá atención"
                            >
                                <X className="w-3.5 h-3.5 text-rose-600" />
                                <span>Desmarcar todos (Cerrar día)</span>
                            </button>
                        </div>
                        <div className="flex flex-wrap gap-2">
                            <button
                                type="button"
                                onClick={() => {
                                    const semanal = mergeHorarioSemanal(config?.horario_semanal)
                                    const hsDia = semanal[String(selectedDate.getDay())]?.horarios || []
                                    const generados = generarHorariosDisponibles(
                                        config?.hora_inicio || '08:30',
                                        config?.hora_fin || '20:00',
                                        intervaloActual
                                    )
                                    setHorariosConfigSel(
                                        hsDia.length > 0
                                            ? [...hsDia]
                                            : generados.length > 0
                                              ? generados
                                              : [...HORARIOS_ESTANDAR_HABITUALES]
                                    )
                                }}
                                className="text-xs font-bold px-3 py-1.5 rounded-xl border border-stone-200 bg-white hover:bg-rose-50 hover:border-rose-300 text-stone-700 transition shadow-2xs cursor-pointer"
                            >
                                🌿 Horario Habitual ({formatearDuracionLegible(intervaloActual)})
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    const semanal = mergeHorarioSemanal(config?.horario_semanal)
                                    const dom = semanal['0']?.horarios || []
                                    setHorariosConfigSel(
                                        dom.length > 0 ? [...dom] : [...HORARIOS_DOMINGO_DICIEMBRE]
                                    )
                                }}
                                className="text-xs font-bold px-3 py-1.5 rounded-xl border border-stone-200 bg-white hover:bg-rose-50 hover:border-rose-300 text-stone-700 transition shadow-2xs cursor-pointer"
                            >
                                ☀️ Horario Domingo
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    const semanal = mergeHorarioSemanal(config?.horario_semanal)
                                    const hsDia = semanal[String(selectedDate.getDay())]?.horarios || []
                                    const base = hsDia.length > 0 ? hsDia : HORARIOS_ESTANDAR_HABITUALES
                                    const manana = base.filter(h => h < '13:00')
                                    setHorariosConfigSel(
                                        manana.length > 0 ? manana : base.slice(0, 2)
                                    )
                                }}
                                className="text-xs font-bold px-3 py-1.5 rounded-xl border border-stone-200 bg-white hover:bg-rose-50 hover:border-rose-300 text-stone-700 transition shadow-2xs cursor-pointer"
                            >
                                🌅 Solo Mañana
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    const semanal = mergeHorarioSemanal(config?.horario_semanal)
                                    const hsDia = semanal[String(selectedDate.getDay())]?.horarios || []
                                    const base = hsDia.length > 0 ? hsDia : HORARIOS_ESTANDAR_HABITUALES
                                    const tarde = base.filter(h => h >= '13:00')
                                    setHorariosConfigSel(tarde.length > 0 ? tarde : base)
                                }}
                                className="text-xs font-bold px-3 py-1.5 rounded-xl border border-stone-200 bg-white hover:bg-rose-50 hover:border-rose-300 text-stone-700 transition shadow-2xs cursor-pointer"
                            >
                                🌆 Solo Tarde
                            </button>
                            <button
                                type="button"
                                onClick={() =>
                                    setHorariosConfigSel(prev =>
                                        prev.includes('21:00') ? prev : [...prev, '21:00'].sort()
                                    )
                                }
                                className="text-xs font-bold px-3 py-1.5 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 transition shadow-2xs cursor-pointer"
                            >
                                🌙 + Turno Noche (21:00)
                            </button>
                        </div>
                    </div>

                    {/* Bloques de turnos organizados */}
                    <div className="space-y-4">
                        {/* Bloques de Semana */}
                        <div>
                            <p className="text-[11px] font-bold text-stone-700 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                                <Sun className="w-3.5 h-3.5 text-amber-500" />
                                Turnos de Semana y Sábados (Turnos de {formatearDuracionLegible(intervaloActual)}):
                            </p>
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                {normalizarListaHorarios([
                                    ...HORARIOS_ESTANDAR_HABITUALES,
                                    ...(mergeHorarioSemanal(config?.horario_semanal)[String(selectedDate.getDay())]?.horarios || []),
                                    ...horariosConfigSel.filter(h => !HORARIOS_DOMINGO_DICIEMBRE.includes(h) && h !== '21:00')
                                ]).map(h => {
                                    const activo = horariosConfigSel.includes(h)
                                    const fin = formatearFin(h)
                                    return (
                                        <button
                                            key={h}
                                            type="button"
                                            onClick={() => toggleSlot(h)}
                                            className={`p-3 rounded-2xl border text-left transition flex flex-col justify-between cursor-pointer ${
                                                activo
                                                    ? 'bg-emerald-500 text-white border-emerald-600 shadow-sm'
                                                    : 'bg-white hover:bg-stone-50 text-stone-600 border-stone-200'
                                            }`}
                                        >
                                            <div className="flex items-center justify-between">
                                                <span className="text-sm font-black">{h} hs</span>
                                                {activo && (
                                                    <CheckCircle2 className="w-3.5 h-3.5 text-white" />
                                                )}
                                            </div>
                                            <span
                                                className={`text-[10px] mt-1 ${
                                                    activo ? 'text-emerald-100' : 'text-stone-400'
                                                }`}
                                            >
                                                Hasta las {fin}
                                            </span>
                                        </button>
                                    )
                                })}
                            </div>
                        </div>

                        {/* Bloques de Domingo */}
                        <div>
                            <p className="text-[11px] font-bold text-stone-700 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                                <CalendarOff className="w-3.5 h-3.5 text-rose-500" />
                                Turnos de Domingos / Horario Verano (11:00 a 16:00 hs):
                            </p>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                {HORARIOS_DOMINGO_DICIEMBRE.map(h => {
                                    const activo = horariosConfigSel.includes(h)
                                    const fin = formatearFin(h)
                                    return (
                                        <button
                                            key={h}
                                            type="button"
                                            onClick={() => toggleSlot(h)}
                                            className={`p-3 rounded-2xl border text-left transition flex flex-col justify-between cursor-pointer ${
                                                activo
                                                    ? 'bg-emerald-500 text-white border-emerald-600 shadow-sm'
                                                    : 'bg-white hover:bg-stone-50 text-stone-600 border-stone-200'
                                            }`}
                                        >
                                            <div className="flex items-center justify-between">
                                                <span className="text-sm font-black">{h} hs</span>
                                                {activo && (
                                                    <CheckCircle2 className="w-3.5 h-3.5 text-white" />
                                                )}
                                            </div>
                                            <span
                                                className={`text-[10px] mt-1 ${
                                                    activo ? 'text-emerald-100' : 'text-stone-400'
                                                }`}
                                            >
                                                Hasta las {fin}
                                            </span>
                                        </button>
                                    )
                                })}
                            </div>
                        </div>

                        {/* Turno Nocturno Extra */}
                        <div>
                            <p className="text-[11px] font-bold text-stone-700 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                                <Moon className="w-3.5 h-3.5 text-indigo-500" />
                                Turno Nocturno Extra:
                            </p>
                            <div className="w-full sm:w-1/2">
                                {(() => {
                                    const h = '21:00'
                                    const activo = horariosConfigSel.includes(h)
                                    const fin = formatearFin(h)
                                    return (
                                        <button
                                            key={h}
                                            type="button"
                                            onClick={() => toggleSlot(h)}
                                            className={`w-full p-3 rounded-2xl border text-left transition flex flex-col justify-between cursor-pointer ${
                                                activo
                                                    ? 'bg-amber-500 text-stone-950 border-amber-600 shadow-sm font-bold'
                                                    : 'bg-white hover:bg-stone-50 text-stone-600 border-stone-200'
                                            }`}
                                        >
                                            <div className="flex items-center justify-between">
                                                <span className="text-sm font-black">🌙 21:00 hs</span>
                                                {activo && (
                                                    <CheckCircle2 className="w-3.5 h-3.5 text-stone-950" />
                                                )}
                                            </div>
                                            <span
                                                className={`text-[10px] mt-1 ${
                                                    activo ? 'text-stone-900' : 'text-stone-400'
                                                }`}
                                            >
                                                Hasta las {fin}
                                            </span>
                                        </button>
                                    )
                                })()}
                            </div>
                        </div>
                        {/* Agregar horario personalizado para esta fecha puntual */}
                        <div className="bg-stone-50 border border-stone-200/80 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-stone-700 uppercase tracking-wider">
                                + Agregar otro horario puntual:
                            </span>
                            <div className="flex items-center gap-2">
                                <input
                                    type="time"
                                    value={horarioCustomDia}
                                    onChange={e => setHorarioCustomDia(e.target.value)}
                                    className="bg-white border border-stone-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-stone-800"
                                />
                                <button
                                    type="button"
                                    onClick={() => {
                                        const clean = (horarioCustomDia || '').trim().substring(0, 5)
                                        if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(clean)) {
                                            toast.error('Ingresá una hora válida (HH:MM).')
                                            return
                                        }
                                        setHorariosConfigSel(prev =>
                                            normalizarListaHorarios([...prev, clean])
                                        )
                                        setHorarioCustomDia('')
                                    }}
                                    className="px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-black text-white text-xs font-bold transition cursor-pointer"
                                >
                                    Agregar
                                </button>
                            </div>
                        </div>
                    </div>

                    {/* Motivo o detalle visible para el cliente */}
                    <div>
                        <label className="block text-[11px] font-bold text-stone-600 uppercase mb-1">
                            Motivo / Aclaración (visible para clientas al consultar o reservar):
                        </label>
                        <input
                            type="text"
                            value={motivoConfigDia}
                            onChange={e => setMotivoConfigDia(e.target.value)}
                            placeholder="Ej: Horario especial de domingo / Feriado / Atención reducida"
                            className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2.5 text-xs text-stone-800"
                        />
                    </div>

                    {/* Resumen del resultado */}
                    <div className="p-3.5 rounded-2xl bg-stone-50 border border-stone-200 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            {horariosConfigSel.length > 0 ? (
                                <span className="text-xs font-bold text-emerald-800 flex items-center gap-1.5">
                                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                    <span>
                                        {horariosConfigSel.length}{' '}
                                        {horariosConfigSel.length === 1
                                            ? 'turno habilitado'
                                            : 'turnos habilitados'}
                                        :{' '}
                                        <span className="font-semibold text-stone-700">
                                            {[...horariosConfigSel].sort().join(', ')} hs
                                        </span>
                                    </span>
                                </span>
                            ) : (
                                <span className="text-xs font-bold text-rose-700 flex items-center gap-1.5">
                                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                                    Día CERRADO (no habrá turnos disponibles para clientas en esta fecha)
                                </span>
                            )}
                        </div>
                    </div>
                </div>
            </BottomSheetModal>

            {/* Modal Slide-Up 2: Reprogramación Masiva por Imprevisto */}
            <BottomSheetModal
                isOpen={showReprogramarImprevisto}
                onClose={() => setShowReprogramarImprevisto(false)}
                maxWidthClass="max-w-xl"
                headerClassName="bg-gradient-to-r from-indigo-50/80 via-blue-50/40 to-white"
                icon={
                    <div className="w-10 h-10 rounded-2xl bg-indigo-100 text-indigo-600 border border-indigo-200 flex items-center justify-center shadow-2xs">
                        <RefreshCw className="w-5 h-5" />
                    </div>
                }
                badge={<span className="text-indigo-600">Gestión de Imprevistos</span>}
                title={`Reprogramación Masiva (${selectedDateLabel})`}
                subtitle="Gestioná avisos urgentes o traslado en lote para clientas con turnos tomados en esta fecha."
                footer={
                    <div className="flex items-center gap-2.5 w-full">
                        <button
                            type="button"
                            onClick={() => setShowReprogramarImprevisto(false)}
                            className="flex-1 sm:flex-initial px-4 py-3 rounded-xl border border-stone-300 bg-white hover:bg-stone-100 text-stone-700 text-xs sm:text-sm font-bold transition cursor-pointer"
                        >
                            Cerrar
                        </button>
                        {dayReservasActivas.length > 0 && (
                            <button
                                type="button"
                                disabled={procesandoMasivo}
                                onClick={ejecutarReprogramacionMasiva}
                                className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold px-5 py-3 rounded-xl shadow-md shadow-indigo-200 disabled:opacity-50 transition cursor-pointer"
                            >
                                {procesandoMasivo ? 'Procesando...' : 'Aplicar Reprogramación'}
                            </button>
                        )}
                    </div>
                }
            >
                <div className="space-y-4">
                    {dayReservasActivas.length === 0 ? (
                        <div className="bg-indigo-50/60 border border-indigo-100 rounded-2xl p-6 text-center">
                            <AlertCircle className="w-8 h-8 text-indigo-400 mx-auto mb-2" />
                            <p className="text-xs font-bold text-indigo-900 mb-1">
                                No hay turnos activos registrados en este día
                            </p>
                            <p className="text-[11px] text-stone-500 max-w-md mx-auto">
                                No hay clientas con reservas para reprogramar. Si querés cambiar los horarios de atención o cerrar el día, utilizá el botón <b>&ldquo;Configurar Horarios del Día&rdquo;</b>.
                            </p>
                        </div>
                    ) : (
                        <>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <button
                                    type="button"
                                    onClick={() => setModoMasivo('cliente_elige')}
                                    className={`p-3 rounded-2xl text-xs font-bold border text-left transition cursor-pointer ${
                                        modoMasivo === 'cliente_elige'
                                            ? 'bg-indigo-600 text-white border-indigo-700 shadow-sm'
                                            : 'bg-white text-stone-700 border-stone-200'
                                    }`}
                                >
                                    1. El cliente elige nuevo horario (Link WhatsApp)
                                    <span className="block text-[10px] font-normal opacity-80 mt-0.5">
                                        Libera los turnos y genera enlaces de autogestión directa.
                                    </span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setModoMasivo('mover_dia')}
                                    className={`p-3 rounded-2xl text-xs font-bold border text-left transition cursor-pointer ${
                                        modoMasivo === 'mover_dia'
                                            ? 'bg-indigo-600 text-white border-indigo-700 shadow-sm'
                                            : 'bg-white text-stone-700 border-stone-200'
                                    }`}
                                >
                                    2. Mover día completo a otra fecha
                                    <span className="block text-[10px] font-normal opacity-80 mt-0.5">
                                        Traslada todos los turnos manteniendo su horario original.
                                    </span>
                                </button>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-[11px] font-bold text-stone-600 uppercase mb-1">
                                        Motivo (visible para la clienta en el mensaje)
                                    </label>
                                    <input
                                        type="text"
                                        value={motivoImprevisto}
                                        onChange={e => setMotivoImprevisto(e.target.value)}
                                        placeholder="Ej: Imprevisto de fuerza mayor / Problema edilicio"
                                        className="w-full bg-white border border-indigo-200 rounded-xl px-3 py-2.5 text-xs text-stone-800"
                                    />
                                </div>

                                <div>
                                    <label className="block text-[11px] font-bold text-stone-600 uppercase mb-1">
                                        Afectar turnos desde las (opcional, vacío = todo el día)
                                    </label>
                                    <select
                                        value={desdeHoraFiltro}
                                        onChange={e => setDesdeHoraFiltro(e.target.value)}
                                        className="w-full bg-white border border-indigo-200 rounded-xl px-3 py-2.5 text-xs text-stone-800"
                                    >
                                        <option value="">
                                            Todo el día ({dayReservasActivas.length} turnos activos)
                                        </option>
                                        {horasActivasUnicasDia.map(h => (
                                            <option key={h} value={h}>
                                                Desde las {h} hs en adelante
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </div>

                            {modoMasivo === 'mover_dia' && (
                                <div>
                                    <label className="block text-[11px] font-bold text-stone-600 uppercase mb-1">
                                        Nueva fecha de destino para todos los turnos
                                    </label>
                                    <input
                                        type="date"
                                        min={getHoyUTC3()}
                                        value={fechaDestinoMasiva}
                                        onChange={e => setFechaDestinoMasiva(e.target.value)}
                                        className="w-full bg-white border border-indigo-200 rounded-xl px-3 py-2.5 text-xs font-bold text-stone-800"
                                    />
                                </div>
                            )}

                            <label className="flex items-center gap-2.5 text-xs font-semibold text-stone-700 p-3 rounded-xl bg-indigo-50/70 border border-indigo-200/70 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={bloquearDiaCheck}
                                    onChange={e => setBloquearDiaCheck(e.target.checked)}
                                    className="w-4 h-4 accent-indigo-600 rounded"
                                />
                                Cerrar este día en el calendario público para que nadie más reserve
                            </label>
                        </>
                    )}

                    {/* Cola de avisos por WhatsApp generada tras aplicar reprogramación masiva */}
                    {avisosCola.length > 0 && (
                        <div className="pt-4 border-t border-indigo-200">
                            <p className="text-xs font-black uppercase tracking-wider text-indigo-900 mb-2">
                                📲 Cola de avisos por WhatsApp ({avisosCola.length} clientes)
                            </p>
                            <div className="flex flex-col gap-2">
                                {avisosCola.map(a => (
                                    <div
                                        key={a.id}
                                        className="bg-stone-50 rounded-xl p-3 border border-indigo-100 flex items-center justify-between gap-2"
                                    >
                                        <div>
                                            <p className="text-xs font-bold text-stone-800">
                                                {a.nombre} ({a.horarioAnterior} hs)
                                            </p>
                                            <p className="text-[11px] text-stone-500">
                                                {a.servicio.split('(')[0]}
                                            </p>
                                        </div>
                                        {a.wppPhone ? (
                                            <a
                                                href={armarWppAvisoCola(a)}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                onClick={() =>
                                                    setAvisadosSet(prev => ({
                                                        ...prev,
                                                        [a.id]: true
                                                    }))
                                                }
                                                className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 ${
                                                    avisadosSet[a.id]
                                                        ? 'bg-stone-200 text-stone-700'
                                                        : 'bg-[#25D366] text-white shadow-sm'
                                                }`}
                                            >
                                                <Send className="w-3.5 h-3.5" />
                                                {avisadosSet[a.id]
                                                    ? 'Avisado ✓'
                                                    : 'Enviar link por WhatsApp'}
                                            </a>
                                        ) : (
                                            <span className="text-xs text-stone-400">
                                                Sin celular
                                            </span>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            </BottomSheetModal>

            {/* Modal Slide-Up 3: Asignar turno cuando se hace clic en un horario libre */}
            <BottomSheetModal
                isOpen={!!slotLibreElegido}
                onClose={() => {
                    setSlotLibreElegido(null)
                    resetFormularioManual()
                }}
                maxWidthClass="max-w-lg"
                headerClassName="bg-gradient-to-r from-emerald-50/80 via-teal-50/40 to-white"
                icon={
                    <div className="w-10 h-10 rounded-2xl bg-emerald-100 text-emerald-700 border border-emerald-200 flex items-center justify-center shadow-2xs">
                        <Plus className="w-5 h-5" />
                    </div>
                }
                badge={<span className="text-emerald-600">Horario Disponible</span>}
                title={`Asignar turno a las ${slotLibreElegido || ''} hs`}
                subtitle={selectedDateLabel}
                footer={
                    <div className="flex items-center gap-2.5 w-full">
                        <button
                            type="button"
                            onClick={() => {
                                setSlotLibreElegido(null)
                                resetFormularioManual()
                            }}
                            className="px-4 py-3 rounded-xl border border-stone-300 bg-white hover:bg-stone-100 text-stone-700 text-xs sm:text-sm font-bold transition cursor-pointer"
                        >
                            Cancelar
                        </button>
                        <button
                            type="submit"
                            form="form-turno-manual-agenda"
                            disabled={guardandoManual}
                            className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold px-5 py-3 rounded-xl shadow-md shadow-emerald-200 disabled:opacity-50 transition cursor-pointer"
                        >
                            {guardandoManual ? 'Guardando...' : 'Guardar y Confirmar Turno'}
                        </button>
                    </div>
                }
            >
                <form
                    id="form-turno-manual-agenda"
                    onSubmit={handleCrearTurnoManual}
                    className="space-y-4"
                >
                    {/* 1. Datos de la clienta */}
                    <div className="space-y-3">
                        <div>
                            <label className="block text-xs font-bold text-stone-600 uppercase mb-1">
                                Nombre y Apellido de la Clienta *
                            </label>
                            <input
                                type="text"
                                required
                                value={nuevoNombre}
                                onChange={e => setNuevoNombre(e.target.value)}
                                placeholder="Ej: Sofía González"
                                className="w-full bg-white border border-stone-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-stone-800"
                            />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="block text-xs font-bold text-stone-600 uppercase mb-1">
                                    WhatsApp (sin 0 ni 15)
                                </label>
                                <input
                                    type="tel"
                                    value={nuevoCelular}
                                    onChange={e =>
                                        setNuevoCelular(e.target.value.replace(/\D/g, ''))
                                    }
                                    placeholder="Ej: 3814556677"
                                    className="w-full bg-white border border-stone-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-stone-800"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-stone-600 uppercase mb-1">
                                    Fecha de Cumpleaños / Nac.
                                </label>
                                <input
                                    type="date"
                                    value={nuevoFechaNac}
                                    onChange={e => setNuevoFechaNac(e.target.value)}
                                    className="w-full bg-white border border-stone-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-stone-800"
                                />
                            </div>
                        </div>
                    </div>

                    {/* 2. Servicio principal, adicionales, descuento y duración */}
                    <div className="space-y-3 pt-2 border-t border-stone-100">
                        <div>
                            <label className="block text-xs font-bold text-stone-600 uppercase mb-1">
                                Servicio a Realizar *
                            </label>
                            <select
                                required
                                value={nuevoServicio}
                                onChange={e => setNuevoServicio(e.target.value)}
                                className="w-full bg-white border border-stone-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-stone-800"
                            >
                                <option value="">Seleccionar servicio *</option>
                                {serviciosLista
                                    .filter(s => esServicioPrincipal(s))
                                    .map(s => {
                                        const val = formatearOpcionServicio(
                                            s.nombre,
                                            s.precio
                                        )
                                        return (
                                            <option key={s.id} value={val}>
                                                {val}
                                            </option>
                                        )
                                    })}
                            </select>
                        </div>

                        <div>
                            <label className="block text-xs font-bold text-stone-600 uppercase mb-1">
                                Adicionales / Nail Art / Retirado (Opcional)
                            </label>
                            <select
                                value=""
                                onChange={e => {
                                    const val = e.target.value
                                    if (!val) return
                                    if (val === '__clear__') {
                                        setNuevoAdicionales([])
                                        return
                                    }
                                    setNuevoAdicionales(prev =>
                                        prev.includes(val)
                                            ? prev.filter(x => x !== val)
                                            : [...prev, val]
                                    )
                                }}
                                className="w-full bg-white border border-stone-200 focus:border-rose-400 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-stone-800 transition"
                            >
                                <option value="">
                                    {nuevoAdicionales.length === 0
                                        ? 'Sin adicionales (Seleccionar para agregar...)'
                                        : `✓ ${nuevoAdicionales.length} ${
                                              nuevoAdicionales.length === 1
                                                  ? 'adicional seleccionado'
                                                  : 'adicionales seleccionados'
                                          } (Sumar otro o quitar)`}
                                </option>
                                {nuevoAdicionales.length > 0 && (
                                    <option value="__clear__">
                                        ✕ Quitar todos los adicionales
                                    </option>
                                )}
                                {ADICIONALES_CATALOGO.map(adic => {
                                    const activo = nuevoAdicionales.includes(adic.id)
                                    return (
                                        <option key={adic.id} value={adic.id}>
                                            {activo ? '✓ ' : '+ '}
                                            {adic.label} (+${adic.precio.toLocaleString('es-AR')})
                                        </option>
                                    )
                                })}
                            </select>
                            {nuevoAdicionales.length > 0 && (
                                <div className="flex flex-wrap gap-1.5 mt-2">
                                    {nuevoAdicionales.map(id => {
                                        const item = ADICIONALES_CATALOGO.find(a => a.id === id)
                                        if (!item) return null
                                        return (
                                            <button
                                                key={id}
                                                type="button"
                                                onClick={() =>
                                                    setNuevoAdicionales(prev =>
                                                        prev.filter(x => x !== id)
                                                    )
                                                }
                                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-600 text-white text-[11px] font-bold cursor-pointer hover:bg-rose-700 transition"
                                            >
                                                <span>
                                                    {item.label} (+$
                                                    {item.precio.toLocaleString('es-AR')})
                                                </span>
                                                <X className="w-3 h-3" />
                                            </button>
                                        )
                                    })}
                                </div>
                            )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="block text-xs font-bold text-stone-600 uppercase mb-1">
                                    Descuento / Promo (%)
                                </label>
                                <div className="flex flex-wrap gap-1">
                                    {[0, 10, 15, 20, 25, 100].map(pct => (
                                        <button
                                            key={pct}
                                            type="button"
                                            onClick={() => {
                                                setNuevoDescuento(pct)
                                                if (pct === 100) {
                                                    setNuevoDescuentoMotivo('Voucher / Gift Card 🎁')
                                                    setNuevoEstadoPago('pagado_total')
                                                    setNuevoMetodoPago('voucher')
                                                    cargarGiftCardsActivas()
                                                } else if (pct === 10) {
                                                    setNuevoDescuentoMotivo('Descuento Fidelidad / Cumple')
                                                } else if (pct === 0) {
                                                    setNuevoDescuentoMotivo('')
                                                }
                                            }}
                                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                                                nuevoDescuento === pct
                                                    ? 'bg-rose-600 text-white border-rose-600'
                                                    : 'bg-white text-stone-700 border-stone-200 hover:border-rose-300'
                                            }`}
                                        >
                                            {pct === 0
                                                ? '0%'
                                                : pct === 100
                                                  ? '100% Voucher'
                                                  : `-${pct}%`}
                                        </button>
                                    ))}
                                </div>
                                {nuevoDescuento > 0 && (
                                    <select
                                        value={nuevoDescuentoMotivo}
                                        onChange={e => setNuevoDescuentoMotivo(e.target.value)}
                                        className="mt-2 w-full bg-white border border-stone-200 rounded-xl px-3 py-2 text-xs font-semibold text-stone-800"
                                    >
                                        <option value="">Motivo del descuento (opcional)...</option>
                                        <option value="Cliente frecuente ⭐">Cliente frecuente ⭐</option>
                                        <option value="Descuento Fidelidad / Cumple">Descuento Fidelidad / Cumple 🎂</option>
                                        <option value="Promo / Lanzamiento">Promo / Lanzamiento 🎉</option>
                                        <option value="Amiga / Familiar">Amiga / Familiar 💖</option>
                                        <option value="Compensación / Cortesía">Compensación / Cortesía 🙏</option>
                                        <option value="Voucher / Gift Card 🎁">Voucher / Gift Card 🎁</option>
                                    </select>
                                )}
                            </div>
                            <div className="flex items-end">
                                <label className="flex items-center gap-2.5 w-full rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2.5 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={nuevoOcupaBloque}
                                        onChange={e => setNuevoOcupaBloque(e.target.checked)}
                                        className="w-4 h-4 accent-amber-600 shrink-0"
                                    />
                                    <span className="text-[11px] font-bold text-amber-950 leading-tight">
                                        Servicio largo (ocupar también el bloque siguiente)
                                    </span>
                                </label>
                            </div>
                        </div>
                    </div>

                    {/* 3. Cobro y Notas */}
                    <div className="space-y-3 pt-2 border-t border-stone-100">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="block text-xs font-bold text-stone-600 uppercase mb-1">
                                    Medio de Pago
                                </label>
                                <select
                                    value={nuevoMetodoPago}
                                    onChange={e => {
                                        const val = e.target.value as
                                            | 'local'
                                            | 'transferencia'
                                            | 'voucher'
                                            | 'mp'
                                        setNuevoMetodoPago(val)
                                        if (val === 'voucher') {
                                            cargarGiftCardsActivas()
                                        }
                                        if (val !== 'voucher') {
                                            setGiftCardIdSel('')
                                        }
                                    }}
                                    className="w-full bg-white border border-stone-200 rounded-xl px-3 py-2.5 text-xs font-bold text-stone-800"
                                >
                                    <option value="local">💵 Efectivo / En el Salón</option>
                                    <option value="transferencia">🏦 Transferencia / Alias</option>
                                    <option value="voucher">🎁 Voucher / Gift Card de Regalo</option>
                                    <option value="mp">💳 Mercado Pago</option>
                                </select>
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-stone-600 uppercase mb-1">
                                    Estado del Cobro
                                </label>
                                <select
                                    value={nuevoEstadoPago}
                                    onChange={e =>
                                        setNuevoEstadoPago(
                                            e.target.value as
                                                | 'pendiente'
                                                | 'pagado_sena'
                                                | 'pagado_total'
                                        )
                                    }
                                    className="w-full bg-white border border-stone-200 rounded-xl px-3 py-2.5 text-xs font-bold text-stone-800"
                                >
                                    <option value="pendiente">⏳ Pendiente de cobro</option>
                                    <option value="pagado_sena">✨ Seña abonada</option>
                                    <option value="pagado_total">✅ Pagado Total</option>
                                </select>
                            </div>
                        </div>

                        {(nuevoMetodoPago === 'voucher' || nuevoDescuento === 100) &&
                            giftCardsActivas.length > 0 && (
                                <div className="rounded-xl bg-rose-50/70 border border-rose-200 p-3">
                                    <label className="block text-[11px] font-bold text-rose-800 uppercase mb-1">
                                        🎁 Vincular Gift Card Activa (quedará asociada a este turno)
                                    </label>
                                    <select
                                        value={giftCardIdSel}
                                        onChange={e => {
                                            const idSel = e.target.value
                                            setGiftCardIdSel(idSel)
                                            const gc = giftCardsActivas.find(
                                                (g: any) => g.id === idSel
                                            )
                                            if (gc) {
                                                if (!nuevoNombre.trim() && gc.para_nombre) {
                                                    setNuevoNombre(gc.para_nombre)
                                                }
                                                if (!nuevoCelular.trim() && gc.celular_destino) {
                                                    setNuevoCelular(gc.celular_destino)
                                                }
                                                const gcCobrada =
                                                    gc.pagado !== false &&
                                                    !gc.cobro_pendiente_eleccion
                                                setNuevoDescuento(gcCobrada ? 100 : 0)
                                                setNuevoDescuentoMotivo('Voucher / Gift Card 🎁')
                                                setNuevoEstadoPago(
                                                    gcCobrada ? 'pagado_total' : 'pendiente'
                                                )
                                            }
                                        }}
                                        className="w-full bg-white border border-rose-200 rounded-xl px-3 py-2 text-xs font-bold text-stone-900"
                                    >
                                        <option value="">
                                            Sin vincular código (voucher genérico)...
                                        </option>
                                        {giftCardsActivas.map((g: any) => (
                                            <option key={g.id} value={g.id}>
                                                {g.codigo} — Para: {g.para_nombre} ({g.servicio})
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            )}

                        {nuevoServicio && (
                            <div className="rounded-xl bg-stone-900 text-white px-4 py-3 space-y-1.5 text-xs">
                                {montoDescuentoManual > 0 && (
                                    <div className="flex items-center justify-between text-[11px] text-rose-300">
                                        <span>Descuento ({nuevoDescuento}%):</span>
                                        <span className="font-bold">
                                            -${montoDescuentoManual.toLocaleString('es-AR')}
                                        </span>
                                    </div>
                                )}
                                <div className="flex items-center justify-between">
                                    <span className="font-semibold text-stone-300">
                                        Total del turno:
                                    </span>
                                    <span className="text-base font-black text-white">
                                        ${totalEstimadoManual.toLocaleString('es-AR')}
                                    </span>
                                </div>
                                <div className="flex items-center justify-between text-[11px] border-t border-stone-800 pt-1.5">
                                    <span className="text-stone-400">
                                        {nuevoEstadoPago === 'pagado_sena'
                                            ? `✨ Seña abonada (${nuevoMetodoPago || '50%'}):`
                                            : nuevoEstadoPago === 'pagado_total'
                                              ? `✅ Abonado total (${nuevoMetodoPago || 'Salón'}):`
                                              : 'Seña sugerida (50%):'}
                                    </span>
                                    <span
                                        className={`font-bold ${
                                            nuevoEstadoPago === 'pendiente'
                                                ? 'text-stone-300'
                                                : 'text-emerald-400'
                                        }`}
                                    >
                                        {nuevoEstadoPago === 'pendiente' ? '' : '-'}$
                                        {(nuevoEstadoPago === 'pagado_total'
                                            ? totalEstimadoManual
                                            : sena50Manual
                                        ).toLocaleString('es-AR')}
                                    </span>
                                </div>
                                <div className="flex items-center justify-between text-xs border-t border-stone-800 pt-1.5">
                                    <span className="font-bold text-stone-200">
                                        Resta cobrar en el salón:
                                    </span>
                                    <span
                                        className={`text-sm font-black ${
                                            saldoRestanteManual === 0
                                                ? 'text-emerald-400'
                                                : 'text-amber-300'
                                        }`}
                                    >
                                        ${saldoRestanteManual.toLocaleString('es-AR')}
                                    </span>
                                </div>
                            </div>
                        )}

                        <div>
                            <label className="block text-xs font-bold text-stone-600 uppercase mb-1">
                                Notas del Turno (Opcional)
                            </label>
                            <textarea
                                rows={2}
                                value={nuevoNotas}
                                onChange={e => setNuevoNotas(e.target.value)}
                                placeholder="Ej: Pidió diseño floral, viene con retirado de otro salón..."
                                className="w-full bg-white border border-stone-200 rounded-xl px-3.5 py-2 text-xs font-medium text-stone-800"
                            />
                        </div>

                        <label className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3 py-2.5 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={nuevoPoliticaAceptada}
                                onChange={e => setNuevoPoliticaAceptada(e.target.checked)}
                                className="mt-0.5 w-4 h-4 accent-emerald-600 shrink-0"
                            />
                            <span className="text-[11px] font-bold text-emerald-950 leading-snug">
                                Clienta informada y acepta la Política de Reserva de Turnos y Seña
                                (50% no reembolsable en caso de inasistencia).
                            </span>
                        </label>
                    </div>

                    {/* 4. Planilla Pre-Turno de Salud (Verificación automática + carga opcional) */}
                    <div className="pt-2 border-t border-stone-100">
                        {resumenSaludManualExistente ? (
                            <div
                                className={`rounded-2xl border p-3 text-xs space-y-1 ${
                                    resumenSaludManualExistente.alertas.length > 0
                                        ? 'bg-rose-50 border-rose-200 text-rose-900'
                                        : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                                }`}
                            >
                                <p className="font-extrabold">
                                    {resumenSaludManualExistente.alertas.length > 0
                                        ? `✓ Planilla Pre-Turno ya registrada (${resumenSaludManualExistente.alertas.length} alerta/s)`
                                        : '✓ Planilla Pre-Turno ya registrada (sin alertas)'}
                                </p>
                                {resumenSaludManualExistente.alertas.length > 0 && (
                                    <div className="flex flex-wrap gap-1 pt-0.5">
                                        {resumenSaludManualExistente.alertas.map(a => (
                                            <span
                                                key={a.id}
                                                className="bg-white border border-rose-200 px-2 py-0.5 rounded-md text-[10px] font-bold"
                                            >
                                                {a.etiqueta}
                                                {a.detalle ? `: ${a.detalle}` : ''}
                                            </span>
                                        ))}
                                    </div>
                                )}
                            </div>
                        ) : (
                            <div className="rounded-2xl border border-rose-200/80 bg-rose-50/40 p-3 space-y-3">
                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                    <div>
                                        <p className="text-xs font-extrabold text-stone-900">
                                            🩺 Planilla Pre-Turno de Salud (Opcional)
                                        </p>
                                        <p className="text-[11px] text-stone-500">
                                            Si ya tenés los datos de salud de la clienta, podés
                                            cargarlos ahora.
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setCargarSaludManual(v => !v)}
                                        className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold border transition cursor-pointer ${
                                            cargarSaludManual
                                                ? 'bg-rose-600 text-white border-rose-600'
                                                : 'bg-white text-rose-700 border-rose-300 hover:bg-rose-50'
                                        }`}
                                    >
                                        {cargarSaludManual
                                            ? 'Ocultar planilla'
                                            : 'Cargar las 13 preguntas'}
                                    </button>
                                </div>

                                {cargarSaludManual && (
                                    <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                                        {[
                                            {
                                                titulo: SECCIONES_PLANILLA_SALUD[1],
                                                items: PREGUNTAS_PLANILLA_SALUD.filter(
                                                    p => p.seccion === 1
                                                )
                                            },
                                            {
                                                titulo: SECCIONES_PLANILLA_SALUD[2],
                                                items: PREGUNTAS_PLANILLA_SALUD.filter(
                                                    p => p.seccion === 2
                                                )
                                            }
                                        ].map(bloque => (
                                            <div key={bloque.titulo} className="space-y-2">
                                                <h5 className="text-[11px] font-black uppercase tracking-wider text-stone-700 border-b border-rose-200 pb-1">
                                                    {bloque.titulo}
                                                </h5>
                                                {bloque.items.map(def => {
                                                    const cur = respuestasSaludManual[def.id]
                                                    return (
                                                        <div
                                                            key={def.id}
                                                            className="rounded-xl bg-white border border-stone-200 p-2.5 space-y-1.5"
                                                        >
                                                            <p className="text-[11px] font-semibold text-stone-800">
                                                                {def.numero}. {def.pregunta}
                                                            </p>
                                                            <div className="flex gap-1.5">
                                                                {(['si', 'no'] as const).map(
                                                                    op => (
                                                                        <button
                                                                            key={op}
                                                                            type="button"
                                                                            onClick={() =>
                                                                                setRespuestasSaludManual(
                                                                                    prev => ({
                                                                                        ...prev,
                                                                                        [def.id]: {
                                                                                            valor: op,
                                                                                            detalle:
                                                                                                op ===
                                                                                                'no'
                                                                                                    ? ''
                                                                                                    : prev[
                                                                                                          def
                                                                                                              .id
                                                                                                      ]
                                                                                                          ?.detalle ||
                                                                                                      ''
                                                                                        }
                                                                                    })
                                                                                )
                                                                            }
                                                                            className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold uppercase border cursor-pointer ${
                                                                                cur?.valor === op
                                                                                    ? op === 'si'
                                                                                        ? 'bg-rose-600 text-white border-rose-600'
                                                                                        : 'bg-stone-800 text-white border-stone-800'
                                                                                    : 'bg-stone-50 text-stone-700 border-stone-200'
                                                                            }`}
                                                                        >
                                                                            {op === 'si'
                                                                                ? 'Sí'
                                                                                : 'No'}
                                                                        </button>
                                                                    )
                                                                )}
                                                            </div>
                                                            {def.requiereDetalleSiSi &&
                                                                cur?.valor === 'si' && (
                                                                    <input
                                                                        type="text"
                                                                        required
                                                                        value={cur.detalle || ''}
                                                                        onChange={e =>
                                                                            setRespuestasSaludManual(
                                                                                prev => ({
                                                                                    ...prev,
                                                                                    [def.id]: {
                                                                                        ...prev[
                                                                                            def.id
                                                                                        ],
                                                                                        detalle:
                                                                                            e.target
                                                                                                .value
                                                                                    }
                                                                                })
                                                                            )
                                                                        }
                                                                        placeholder={`${def.placeholderDetalle || 'Especificar'} *`}
                                                                        className="w-full rounded-lg border border-rose-300 bg-rose-50/30 px-2.5 py-1.5 text-[11px] text-stone-900"
                                                                    />
                                                                )}
                                                        </div>
                                                    )
                                                })}
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </form>
            </BottomSheetModal>

            <EventGrid
                dayReservas={dayReservas}
                selectedDateStr={selectedDayStr}
                selectedDateLabel={selectedDateLabel}
                isSunday={selectedDate.getDay() === 0}
                jornadaEspecial={jornadaEspecialDelDia}
                config={{
                    ...config,
                    jornadas_especiales: localJornadas
                }}
                handleEventClick={handleEventClick}
                onSelectFreeSlot={h => setSlotLibreElegido(h)}
                onConfirmarRapido={confirmarRapido}
                confirmandoId={confirmandoId}
                giftCards={giftCardsLista}
            />
                </>
            )}
            </div>

            <GiftCardModal
                isOpen={giftCardModalOpen}
                onClose={() => setGiftCardModalOpen(false)}
                isAdmin={true}
                defaultTab={giftCardsPendientes > 0 ? 'historial' : 'emitir'}
                defaultServicio="Servicio de Manicuría a Elección"
                config={config}
                serviciosCatalogo={serviciosLista}
                onUpdated={() => {
                    fetch('/api/admin/gift-cards', { cache: 'no-store' })
                        .then(r => (r.ok ? r.json() : null))
                        .then(data => {
                            if (Array.isArray(data?.giftCards)) {
                                setGiftCardsLista(data.giftCards)
                                setGiftCardsPendientes(
                                    data.giftCards.filter(
                                        (c: any) => c.estado === 'pendiente_pago'
                                    ).length
                                )
                            }
                        })
                        .catch(() => {})
                    notificarCambioEnTiempoReal('reservas')
                    router.refresh()
                }}
            />
        </div>
    )
}
