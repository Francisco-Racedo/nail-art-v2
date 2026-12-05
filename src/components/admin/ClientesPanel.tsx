'use client'

import React, { useState, useMemo, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
    Cake,
    Search,
    Send,
    UserPlus,
    Edit3,
    ClipboardList,
    CalendarPlus,
    BellRing,
    Users,
    Crown,
    Trash2,
    X,
    Gift,
    Award,
    Filter,
    ChevronLeft,
    ChevronRight,
    ChevronsLeft,
    ChevronsRight,
    ArrowUpDown,
    PhoneOff,
    CalendarCheck,
    Download,
    Mail,
    AlertTriangle,
    Sparkles
} from 'lucide-react'
import GiftCardModal from '../GiftCardModal'
import BottomSheetModal, { ConfirmBottomSheetModal } from '../ui/BottomSheetModal'
import WhatsAppActionPrompt, { abrirWhatsAppSeguro } from '../ui/WhatsAppActionPrompt'
import { FichaSaludContent } from './FichaSaludModal'
import DarTurnoClienteModal from './DarTurnoClienteModal'
import { suscribirCambiosRealtime } from '@/lib/realtime'
import {
    celularParaWhatsapp,
    formatearFechaHoraArg,
    ConfigHorariosBase
} from '@/lib/utils'
import type { ResumenCliente, EtiquetaCliente } from '@/lib/reservas-server'
import {
    guardarFichaClienteAction,
    cambiarEtiquetaClienteAction,
    eliminarFichaClienteAction
} from '@/app/admin/dashboard/clientes/actions'

type FiltroClientes =
    | 'todas'
    | 'nuevas'
    | 'frecuentes'
    | 'solo_vip'
    | 'solo_frecuentes'
    | 'con_turno_futuro'
    | 'sin_turno_futuro'
    | 'service'
    | 'inactivas'
    | 'cumple_hoy'
    | 'cumple_mes'
    | 'fidelidad_12'
    | 'con_ausencias'
    | 'sin_celular'
    | 'sin_salud'
    | 'alertas_salud'
    | 'novedad_salud'

type OrdenClientes = 'recientes' | 'inversion' | 'servicios' | 'nombre'

const AVATAR_GRADIENTS = [
    'from-rose-400 to-pink-500',
    'from-amber-400 to-orange-500',
    'from-pink-400 to-rose-500',
    'from-purple-400 to-indigo-500',
    'from-emerald-400 to-teal-500',
    'from-sky-400 to-blue-500'
]

function getAvatarGradient(nombre: string): string {
    let hash = 0
    const str = nombre || 'Cliente'
    for (let i = 0; i < str.length; i++) {
        hash = str.charCodeAt(i) + ((hash << 5) - hash)
    }
    return AVATAR_GRADIENTS[Math.abs(hash) % AVATAR_GRADIENTS.length]
}

function obtenerIniciales(nombre: string): string {
    const partes = (nombre || '').trim().split(/\s+/)
    if (partes.length === 0 || !partes[0]) return 'CL'
    if (partes.length === 1) return partes[0].substring(0, 2).toUpperCase()
    return (partes[0][0] + partes[partes.length - 1][0]).toUpperCase()
}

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

const ETIQUETAS_FILTRO: Record<FiltroClientes, string> = {
    todas: 'Todas',
    nuevas: 'Nuevas (≤1 servicio)',
    frecuentes: 'Frecuentes / VIP',
    solo_vip: '👑 Solo VIP',
    solo_frecuentes: '💖 Solo Frecuentes',
    con_turno_futuro: 'Con Turno Futuro',
    sin_turno_futuro: 'Sin Próximo Turno',
    service: 'Para Service',
    inactivas: 'Inactivas (+45 d)',
    cumple_hoy: '¡Cumple Hoy!',
    cumple_mes: 'Cumple este Mes',
    fidelidad_12: '12° Servicio / 10% OFF',
    con_ausencias: 'Con Ausencias',
    sin_celular: 'Sin Celular',
    sin_salud: '🩺 Sin Planilla Pre-Turno',
    alertas_salud: '⚠ Con Alertas Médicas',
    novedad_salud: '🔔 Con Novedad de Salud'
}

const FILTROS_AVANZADOS: FiltroClientes[] = [
    'solo_vip',
    'solo_frecuentes',
    'nuevas',
    'con_turno_futuro',
    'sin_turno_futuro',
    'inactivas',
    'cumple_hoy',
    'fidelidad_12',
    'con_ausencias',
    'sin_celular',
    'novedad_salud',
    'alertas_salud',
    'sin_salud'
]

function calcularEtiquetaAutoLocal(completados: number, ausencias: number): EtiquetaCliente {
    if (ausencias >= 2) return 'atencion'
    if (completados >= 5) return 'vip'
    if (completados >= 2) return 'frecuente'
    return 'nueva'
}

const ETIQUETA_BADGE: Record<EtiquetaCliente, { label: string; cls: string }> = {
    vip: {
        label: '👑 Clienta VIP',
        cls: 'bg-amber-100 text-amber-800 border-amber-300'
    },
    frecuente: {
        label: '💖 Frecuente',
        cls: 'bg-pink-100 text-pink-800 border-pink-300'
    },
    nueva: {
        label: '🆕 Nueva',
        cls: 'bg-sky-100 text-sky-800 border-sky-200'
    },
    atencion: {
        label: '⚠️ Revisar ausencias',
        cls: 'bg-red-100 text-red-700 border-red-200'
    }
}

function generarRangoPaginas(actual: number, total: number): (number | '...')[] {
    if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1)
    if (actual <= 4) return [1, 2, 3, 4, 5, '...', total]
    if (actual >= total - 3) return [1, '...', total - 4, total - 3, total - 2, total - 1, total]
    return [1, '...', actual - 1, actual, actual + 1, '...', total]
}

export default function ClientesPanel({
    clientes,
    nombreNegocio,
    horariosBase,
    servicios,
    config
}: {
    clientes: ResumenCliente[]
    nombreNegocio: string
    horariosBase: string[]
    servicios: { id: number; nombre: string; precio: number; categoria: string }[]
    config?: ConfigHorariosBase & { intervalo_minutos?: number }
}) {
    const router = useRouter()
    const [listaClientes, setListaClientes] = useState<ResumenCliente[]>(clientes)
    useEffect(() => {
        setListaClientes(clientes)
    }, [clientes])

    // Sincronización en tiempo real ante reservas, cobros o planillas de salud
    useEffect(() => {
        const unsub = suscribirCambiosRealtime(evento => {
            if (
                [
                    'reservas',
                    'reserva_nueva',
                    'reserva_actualizada',
                    'reserva_eliminada',
                    'all'
                ].includes(evento.tipo)
            ) {
                router.refresh()
            }
        })
        return () => unsub()
    }, [router])

    const [busqueda, setBusqueda] = useState('')
    const [filtro, setFiltro] = useState<FiltroClientes>('todas')
    const [orden, setOrden] = useState<OrdenClientes>('recientes')
    const [elementosPorPagina, setElementosPorPagina] = useState<number>(10)
    const [paginaActual, setPaginaActual] = useState<number>(1)
    const [actualizandoEtiquetaKey, setActualizandoEtiquetaKey] = useState<string | null>(null)
    const [wppPendienteCard, setWppPendienteCard] = useState<{
        key: string
        titulo: string
        destinatario: string
        url: string
        texto: string
        bloqueado: boolean
    } | null>(null)

    useEffect(() => {
        setPaginaActual(1)
    }, [busqueda, filtro, orden, elementosPorPagina])

    // Modales
    const [clienteHistorial, setClienteHistorial] = useState<ResumenCliente | null>(null)
    const [clienteAgendar, setClienteAgendar] = useState<ResumenCliente | null>(null)
    const [giftCardClient, setGiftCardClient] = useState<ResumenCliente | null>(null)

    // Modal de Edición / Creación de Ficha Técnica
    const [modalFichaOpen, setModalFichaOpen] = useState(false)
    const [editandoKey, setEditandoKey] = useState<string | undefined>(undefined)
    const [editandoReservaIds, setEditandoReservaIds] = useState<number[]>([])
    const [formNombre, setFormNombre] = useState('')
    const [formCelular, setFormCelular] = useState('')
    const [formFechaNac, setFormFechaNac] = useState('')
    const [formEmail, setFormEmail] = useState('')
    const [formNotas, setFormNotas] = useState('')
    const [formEtiqueta, setFormEtiqueta] = useState<EtiquetaCliente | 'auto'>('auto')
    const [formDiasService, setFormDiasService] = useState<number>(18)
    const [guardandoFicha, setGuardandoFicha] = useState(false)
    const [confirmOcultarOpen, setConfirmOcultarOpen] = useState(false)
    const [confirmEliminarDefOpen, setConfirmEliminarDefOpen] = useState(false)
    const [tabModalFicha, setTabModalFicha] = useState<'datos' | 'salud' | 'historial'>('datos')

    const clienteEditando = useMemo(
        () => (editandoKey ? listaClientes.find(c => c.key === editandoKey) || null : null),
        [listaClientes, editandoKey]
    )

    // Métricas superiores de cartera
    const kpis = useMemo(() => {
        return {
            total: listaClientes.length,
            nuevas: listaClientes.filter(c => c.etiqueta === 'nueva' || c.completados <= 1).length,
            frecuentes: listaClientes.filter(
                c => c.etiqueta === 'vip' || c.etiqueta === 'frecuente'
            ).length,
            soloVip: listaClientes.filter(c => c.etiqueta === 'vip').length,
            soloFrecuentes: listaClientes.filter(c => c.etiqueta === 'frecuente').length,
            conTurnoFuturo: listaClientes.filter(c => !!c.proximoTurno).length,
            sinTurnoFuturo: listaClientes.filter(c => !c.proximoTurno).length,
            paraService: listaClientes.filter(c => c.necesitaService).length,
            inactivas: listaClientes.filter(
                c => (c.diasDesdeUltimoTurno ?? 0) >= 45 && !c.proximoTurno
            ).length,
            cumpleHoy: listaClientes.filter(c => c.esCumpleHoy).length,
            cumpleSemana: listaClientes.filter(c => c.esCumpleSemana).length,
            cumpleMes: listaClientes.filter(c => c.esCumpleMes).length,
            fidelidad12: listaClientes.filter(c => c.completados >= 11).length,
            conAusencias: listaClientes.filter(
                c => c.ausencias > 0 || c.etiqueta === 'atencion'
            ).length,
            sinCelular: listaClientes.filter(c => !c.celularDisplay).length,
            sinSalud: listaClientes.filter(c => !c.resumenSalud?.completada).length,
            alertasSalud: listaClientes.filter(c => (c.resumenSalud?.alertas.length || 0) > 0).length,
            novedadSalud: listaClientes.filter(
                c => (c.resumenSalud?.novedadesNoLeidas || 0) > 0
            ).length
        }
    }, [listaClientes])

    // Filtrado y ordenamiento
    const filtradosYOrdenados = useMemo(() => {
        const q = busqueda.toLowerCase().trim()
        const filtradas = listaClientes.filter(c => {
            if (filtro === 'nuevas' && c.etiqueta !== 'nueva' && c.completados > 1) return false
            if (filtro === 'frecuentes' && c.etiqueta !== 'vip' && c.etiqueta !== 'frecuente') {
                return false
            }
            if (filtro === 'solo_vip' && c.etiqueta !== 'vip') return false
            if (filtro === 'solo_frecuentes' && c.etiqueta !== 'frecuente') return false
            if (filtro === 'con_turno_futuro' && !c.proximoTurno) return false
            if (filtro === 'sin_turno_futuro' && !!c.proximoTurno) return false
            if (filtro === 'service' && !c.necesitaService) return false
            if (
                filtro === 'inactivas' &&
                ((c.diasDesdeUltimoTurno ?? 0) < 45 || !!c.proximoTurno)
            ) {
                return false
            }
            if (filtro === 'cumple_hoy' && !c.esCumpleHoy) return false
            if (filtro === 'cumple_mes' && !c.esCumpleMes) return false
            if (filtro === 'fidelidad_12' && c.completados < 11) return false
            if (filtro === 'con_ausencias' && c.ausencias <= 0 && c.etiqueta !== 'atencion') {
                return false
            }
            if (filtro === 'sin_celular' && !!c.celularDisplay) return false
            if (filtro === 'sin_salud' && !!c.resumenSalud?.completada) return false
            if (filtro === 'alertas_salud' && (c.resumenSalud?.alertas.length || 0) === 0) {
                return false
            }
            if (filtro === 'novedad_salud' && (c.resumenSalud?.novedadesNoLeidas || 0) === 0) {
                return false
            }

            if (!q) return true
            return (
                c.nombre.toLowerCase().includes(q) ||
                c.celularDisplay.includes(q) ||
                (c.email && c.email.toLowerCase().includes(q)) ||
                (c.notas_tecnicas && c.notas_tecnicas.toLowerCase().includes(q))
            )
        })

        return filtradas.sort((a, b) => {
            if (orden === 'inversion') return b.totalInvertido - a.totalInvertido
            if (orden === 'servicios') return b.completados - a.completados
            if (orden === 'nombre') return a.nombre.localeCompare(b.nombre)
            const diasA = a.diasDesdeUltimoTurno ?? 9999
            const diasB = b.diasDesdeUltimoTurno ?? 9999
            if (diasA !== diasB) return diasA - diasB
            return b.completados - a.completados
        })
    }, [listaClientes, busqueda, filtro, orden])

    // Paginación
    const totalElementos = filtradosYOrdenados.length
    const totalPaginas = Math.max(1, Math.ceil(totalElementos / elementosPorPagina))
    const paginaSegura = Math.min(Math.max(1, paginaActual), totalPaginas)
    const indiceInicio = (paginaSegura - 1) * elementosPorPagina
    const indiceFin = Math.min(indiceInicio + elementosPorPagina, totalElementos)

    const clientasPaginadas = useMemo(() => {
        return filtradosYOrdenados.slice(indiceInicio, indiceFin)
    }, [filtradosYOrdenados, indiceInicio, indiceFin])

    const cambiarPagina = (nuevaPagina: number) => {
        setPaginaActual(nuevaPagina)
        const el = document.getElementById('seccion-clientas-grilla')
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }

    const exportarCsv = () => {
        if (filtradosYOrdenados.length === 0) {
            toast.error('No hay clientas para exportar con el filtro actual.')
            return
        }
        const headers = [
            'Nombre',
            'WhatsApp',
            'Email',
            'Cumpleaños',
            'Categoría',
            'Visitas Completadas',
            'Total Pagado ($)',
            'Último Turno',
            'Próximo Turno',
            'Planilla Salud',
            'Alertas Salud',
            'Notas Técnicas'
        ]
        const rows = filtradosYOrdenados.map(c => [
            escaparCeldaCsv(c.nombre),
            escaparCeldaCsv(c.celularDisplay || ''),
            escaparCeldaCsv(c.email || ''),
            escaparCeldaCsv(c.fecha_nacimiento || ''),
            escaparCeldaCsv(c.etiqueta || 'nueva'),
            escaparCeldaCsv(c.completados),
            escaparCeldaCsv(c.totalInvertido),
            escaparCeldaCsv(c.ultimoTurno || ''),
            escaparCeldaCsv(
                c.proximoTurno ? `${c.proximoTurno.fecha} ${c.proximoTurno.horario}` : ''
            ),
            escaparCeldaCsv(c.resumenSalud?.completada ? 'Completa' : 'Pendiente'),
            escaparCeldaCsv(c.resumenSalud?.alertas.map(a => a.etiqueta).join(' | ') || ''),
            escaparCeldaCsv(c.notas_tecnicas || '')
        ])
        const csv = '\uFEFF' + [headers.join(';'), ...rows.map(r => r.join(';'))].join('\n')
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `cartera-clientas-${filtro}.csv`
        a.click()
        URL.revokeObjectURL(url)
        toast.success(`Exportadas ${filtradosYOrdenados.length} clientas a CSV ✓`)
    }

    const abrirNuevaClienta = () => {
        setEditandoKey(undefined)
        setEditandoReservaIds([])
        setFormNombre('')
        setFormCelular('')
        setFormFechaNac('')
        setFormEmail('')
        setFormNotas('')
        setFormEtiqueta('auto')
        setFormDiasService(18)
        setTabModalFicha('datos')
        setModalFichaOpen(true)
    }

    const abrirEditarClienta = (
        c: ResumenCliente,
        tabInicial: 'datos' | 'salud' | 'historial' = 'datos'
    ) => {
        setEditandoKey(c.key)
        setEditandoReservaIds(c.reservaIds || [])
        setFormNombre(c.nombre)
        setFormCelular(c.celularDisplay || '')
        setFormFechaNac(c.fecha_nacimiento || '')
        setFormEmail(c.email || '')
        setFormNotas(c.notas_tecnicas || '')
        setFormEtiqueta(c.etiquetaManual && c.etiqueta ? c.etiqueta : 'auto')
        setFormDiasService(c.dias_recordatorio_service || 18)
        setTabModalFicha(tabInicial)
        setModalFichaOpen(true)
    }

    const handleCambiarEtiquetaRapida = async (
        c: ResumenCliente,
        nuevaSeleccion: EtiquetaCliente | 'auto'
    ) => {
        const esManual = nuevaSeleccion !== 'auto'
        const etiquetaFinal = esManual
            ? (nuevaSeleccion as EtiquetaCliente)
            : calcularEtiquetaAutoLocal(c.completados, c.ausencias)

        setActualizandoEtiquetaKey(c.key)
        setListaClientes(prev =>
            prev.map(item =>
                item.key === c.key
                    ? { ...item, etiqueta: etiquetaFinal, etiquetaManual: esManual }
                    : item
            )
        )

        try {
            const res = await cambiarEtiquetaClienteAction({
                key: c.key,
                nombre: c.nombre,
                celular: c.celularDisplay,
                etiqueta: nuevaSeleccion
            })
            if (res.error) {
                toast.error(res.error)
                setListaClientes(clientes)
            } else {
                toast.success(
                    esManual
                        ? `Estado de ${c.nombre} actualizado a ${ETIQUETA_BADGE[etiquetaFinal].label}`
                        : `Estado de ${c.nombre} puesto en Automático (${ETIQUETA_BADGE[etiquetaFinal].label})`
                )
                router.refresh()
            }
        } catch {
            toast.error('No se pudo actualizar el estado de la clienta')
            setListaClientes(clientes)
        } finally {
            setActualizandoEtiquetaKey(null)
        }
    }

    const handleGuardarFicha = async (e: React.FormEvent) => {
        e.preventDefault()
        setGuardandoFicha(true)
        const toastId = toast.loading('Guardando ficha de la clienta...')
        try {
            const res = await guardarFichaClienteAction({
                keyOriginal: editandoKey,
                nombre: formNombre,
                celular: formCelular,
                email: formEmail,
                fecha_nacimiento: formFechaNac,
                notas_tecnicas: formNotas,
                etiqueta: formEtiqueta,
                dias_recordatorio_service: Math.max(5, Math.min(90, Number(formDiasService) || 18)),
                reservaIds: editandoReservaIds
            })
            if (res.error) {
                toast.error(res.error, { id: toastId })
            } else {
                toast.success('Ficha de clienta actualizada', { id: toastId })
                setModalFichaOpen(false)
                router.refresh()
            }
        } catch {
            toast.error('No se pudo guardar la ficha', { id: toastId })
        }
        setGuardandoFicha(false)
    }

    const handleEliminarFicha = async (c: ResumenCliente, borrarReservas: boolean) => {
        const toastId = toast.loading('Eliminando ficha...')
        try {
            const res = await eliminarFichaClienteAction({
                key: c.key,
                reservaIds: c.reservaIds,
                borrarReservas
            })
            if (res.error) {
                toast.error(res.error, { id: toastId })
            } else {
                toast.success('Ficha eliminada correctamente', { id: toastId })
                setModalFichaOpen(false)
                router.refresh()
            }
        } catch {
            toast.error('Error al eliminar la ficha', { id: toastId })
        }
    }

    const enviarLinkPlanillaSalud = (c: ResumenCliente) => {
        if (!c.celularDisplay) return
        const origin = typeof window !== 'undefined' ? window.location.origin : ''
        const params = new URLSearchParams({
            tel: c.celularDisplay,
            nombre: c.nombre
        })
        const link = `${origin}/ficha-salud?${params.toString()}`
        const texto = `¡Hola ${c.nombre}! 💅\nTe compartimos el enlace de tu Planilla Pre-Turno obligatoria de *${nombreNegocio}* para cuidar la salud de tus uñas antes de tu cita:\n${link}`
        const url = `https://wa.me/${celularParaWhatsapp(c.celularDisplay)}?text=${encodeURIComponent(texto)}`
        const { bloqueado } = abrirWhatsAppSeguro(url)
        setWppPendienteCard({
            key: c.key,
            titulo: 'Enviar Planilla Pre-Turno',
            destinatario: c.nombre,
            url,
            texto,
            bloqueado
        })
    }

    const payloadSaludoCumple = (c: ResumenCliente) => {
        const num = celularParaWhatsapp(c.celularDisplay)
        const msg = `¡Hola *${c.nombre}*! 🎂✨\nDesde *${nombreNegocio}* queremos desearte un muy feliz cumpleaños y regalarte un beneficio especial en tu próximo turno con nosotras. ¡Escribinos cuando quieras coordinar tu día! 💅🎉`
        return { url: `https://wa.me/${num}?text=${encodeURIComponent(msg)}`, texto: msg }
    }

    const payloadRecordatorioService = (c: ResumenCliente) => {
        const num = celularParaWhatsapp(c.celularDisplay)
        const msg = `¡Hola *${c.nombre}*! 👋✨\nTe escribimos de *${nombreNegocio}*. Ya pasaron unos ${c.diasDesdeUltimoTurno || c.dias_recordatorio_service || 18} días desde tu último servicio y queríamos consultarte si te gustaría agendar tu próximo turno de mantenimiento/service para mantener tus uñas impecables. 💅💖`
        return { url: `https://wa.me/${num}?text=${encodeURIComponent(msg)}`, texto: msg }
    }

    const payloadWhatsappDirecto = (c: ResumenCliente) => {
        const num = celularParaWhatsapp(c.celularDisplay)
        const msg = `¡Hola *${c.nombre}*! 👋 Te escribimos de *${nombreNegocio}*. 💅`
        return { url: `https://wa.me/${num}?text=${encodeURIComponent(msg)}`, texto: msg }
    }

    return (
        <div className="w-full space-y-5">
            {/* Alerta destacada si existen novedades de salud sin leer */}
            {kpis.novedadSalud > 0 && filtro !== 'novedad_salud' && (
                <div className="bg-amber-50 border border-amber-300 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
                    <div className="flex items-center gap-2.5 text-amber-950 text-xs sm:text-sm font-semibold">
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                        <span>
                            Hay{' '}
                            <strong className="font-black">
                                {kpis.novedadSalud}{' '}
                                {kpis.novedadSalud === 1 ? 'clienta' : 'clientas'}
                            </strong>{' '}
                            con novedades nuevas en su Planilla Pre-Turno de Salud sin revisar.
                        </span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setFiltro('novedad_salud')}
                        className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition cursor-pointer"
                    >
                        Revisar ahora →
                    </button>
                </div>
            )}

            {/* 1. Tarjetas Superiores de Resumen de Cartera */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
                {/* Total Cartera */}
                <button
                    type="button"
                    onClick={() => setFiltro('todas')}
                    className={`rounded-3xl p-5 border text-left transition-all relative overflow-hidden shadow-2xs hover:shadow-md cursor-pointer ${
                        filtro === 'todas'
                            ? 'bg-white border-rose-400 ring-2 ring-rose-400/30'
                            : 'bg-white/95 border-stone-200/80 hover:border-rose-300'
                    }`}
                >
                    <div className="flex items-center justify-between mb-3">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-stone-500 flex items-center gap-1.5">
                            <Users className="w-4 h-4 text-rose-500" />
                            Total Cartera
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                            {kpis.total - kpis.sinCelular} con WA
                        </span>
                    </div>
                    <p className="text-3xl font-black text-stone-900 tracking-tight">
                        {kpis.total}
                    </p>
                    <p className="text-[11px] text-stone-500 font-medium mt-1">
                        Clientas registradas en el salón
                    </p>
                </button>

                {/* Frecuentes / VIP */}
                <button
                    type="button"
                    onClick={() => setFiltro('frecuentes')}
                    className={`rounded-3xl p-5 border text-left transition-all relative overflow-hidden shadow-2xs hover:shadow-md cursor-pointer ${
                        filtro === 'frecuentes'
                            ? 'bg-white border-amber-400 ring-2 ring-amber-400/30'
                            : 'bg-white/95 border-stone-200/80 hover:border-amber-300'
                    }`}
                >
                    <div className="flex items-center justify-between mb-3">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-stone-500 flex items-center gap-1.5">
                            <Crown className="w-4 h-4 text-amber-500" />
                            Frecuentes / VIP
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                            {Math.round((kpis.frecuentes / (kpis.total || 1)) * 100)}% lealtad
                        </span>
                    </div>
                    <p className="text-3xl font-black text-stone-900 tracking-tight">
                        {kpis.frecuentes}
                    </p>
                    <p className="text-[11px] text-stone-500 font-medium mt-1">
                        Con 2 o más servicios realizados
                    </p>
                </button>

                {/* Para Service */}
                <button
                    type="button"
                    onClick={() => setFiltro('service')}
                    className={`rounded-3xl p-5 border text-left transition-all relative overflow-hidden shadow-2xs hover:shadow-md cursor-pointer ${
                        filtro === 'service'
                            ? 'bg-white border-indigo-400 ring-2 ring-indigo-400/30'
                            : 'bg-white/95 border-stone-200/80 hover:border-indigo-300'
                    }`}
                >
                    <div className="flex items-center justify-between mb-3">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-stone-500 flex items-center gap-1.5">
                            <BellRing className="w-4 h-4 text-indigo-500" />
                            Para Service
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200">
                            Retoque
                        </span>
                    </div>
                    <p className="text-3xl font-black text-stone-900 tracking-tight">
                        {kpis.paraService}
                    </p>
                    <p className="text-[11px] text-stone-500 font-medium mt-1">
                        Listas para mantenimiento (+18d)
                    </p>
                </button>

                {/* Cumpleaños */}
                <button
                    type="button"
                    onClick={() => setFiltro(kpis.cumpleHoy > 0 ? 'cumple_hoy' : 'cumple_mes')}
                    className={`rounded-3xl p-5 border text-left transition-all relative overflow-hidden shadow-2xs hover:shadow-md cursor-pointer ${
                        filtro === 'cumple_hoy' || filtro === 'cumple_mes'
                            ? 'bg-white border-pink-400 ring-2 ring-pink-400/30'
                            : 'bg-white/95 border-stone-200/80 hover:border-pink-300'
                    }`}
                >
                    <div className="flex items-center justify-between mb-3">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-stone-500 flex items-center gap-1.5">
                            <Cake className="w-4 h-4 text-pink-500" />
                            Cumpleaños
                        </span>
                        {kpis.cumpleHoy > 0 ? (
                            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-gradient-to-r from-rose-500 to-amber-500 text-white shadow-2xs animate-pulse">
                                ¡{kpis.cumpleHoy} Hoy!
                            </span>
                        ) : (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-pink-50 text-pink-700 border border-pink-200">
                                Este mes
                            </span>
                        )}
                    </div>
                    <p className="text-3xl font-black text-stone-900 tracking-tight">
                        {kpis.cumpleHoy > 0 ? kpis.cumpleHoy : kpis.cumpleMes}
                        <span className="text-xs font-semibold text-stone-400 ml-1.5">
                            {kpis.cumpleHoy > 0 ? 'hoy' : 'en el mes'}
                        </span>
                    </p>
                    <p className="text-[11px] text-stone-500 font-medium mt-1">
                        Festejos y beneficios de fidelización
                    </p>
                </button>
            </div>

            {/* 2. Barra de Filtros y Control Unificada */}
            <div className="bg-white/95 rounded-3xl p-4 sm:p-5 border border-stone-200/90 shadow-2xs space-y-3.5">
                {/* Fila 1: Pestañas Principales + Más Filtros (incluyendo Salud) */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="bg-stone-100/90 p-1 rounded-2xl border border-stone-200/80 flex flex-wrap items-center gap-1">
                        <button
                            type="button"
                            onClick={() => setFiltro('todas')}
                            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                                filtro === 'todas'
                                    ? 'bg-white text-stone-900 shadow-xs'
                                    : 'text-stone-600 hover:text-stone-900'
                            }`}
                        >
                            <span>👥 Todas</span>
                            <span
                                className={`text-[10px] px-1.5 py-0.2 rounded-full font-black ${
                                    filtro === 'todas'
                                        ? 'bg-stone-900 text-white'
                                        : 'bg-stone-200 text-stone-700'
                                }`}
                            >
                                {kpis.total}
                            </span>
                        </button>

                        <button
                            type="button"
                            onClick={() => setFiltro('frecuentes')}
                            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                                filtro === 'frecuentes'
                                    ? 'bg-amber-500 text-white shadow-xs'
                                    : 'text-stone-600 hover:text-stone-900'
                            }`}
                        >
                            <span>⭐ VIP / Frecuentes</span>
                            <span
                                className={`text-[10px] px-1.5 py-0.2 rounded-full font-black ${
                                    filtro === 'frecuentes'
                                        ? 'bg-white/20 text-white'
                                        : 'bg-stone-200 text-stone-700'
                                }`}
                            >
                                {kpis.frecuentes}
                            </span>
                        </button>

                        <button
                            type="button"
                            onClick={() => setFiltro('service')}
                            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                                filtro === 'service'
                                    ? 'bg-indigo-600 text-white shadow-xs'
                                    : 'text-stone-600 hover:text-stone-900'
                            }`}
                        >
                            <span>🔔 Para Service</span>
                            <span
                                className={`text-[10px] px-1.5 py-0.2 rounded-full font-black ${
                                    filtro === 'service'
                                        ? 'bg-white/20 text-white'
                                        : 'bg-stone-200 text-stone-700'
                                }`}
                            >
                                {kpis.paraService}
                            </span>
                        </button>

                        <button
                            type="button"
                            onClick={() => setFiltro('cumple_mes')}
                            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                                filtro === 'cumple_mes' || filtro === 'cumple_hoy'
                                    ? 'bg-pink-500 text-white shadow-xs'
                                    : 'text-stone-600 hover:text-stone-900'
                            }`}
                        >
                            <span>🎂 Cumpleaños</span>
                            <span
                                className={`text-[10px] px-1.5 py-0.2 rounded-full font-black ${
                                    filtro === 'cumple_mes' || filtro === 'cumple_hoy'
                                        ? 'bg-white/20 text-white'
                                        : 'bg-stone-200 text-stone-700'
                                }`}
                            >
                                {kpis.cumpleMes}
                            </span>
                        </button>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                        <div className="relative">
                            <select
                                value={FILTROS_AVANZADOS.includes(filtro) ? filtro : ''}
                                onChange={e => {
                                    const val = e.target.value as FiltroClientes
                                    if (val) setFiltro(val)
                                }}
                                className="bg-stone-50 hover:bg-stone-100 border border-stone-200 text-stone-700 text-xs font-bold px-3.5 py-2 rounded-2xl focus:outline-none focus:border-rose-400 cursor-pointer transition appearance-none pr-8 shadow-2xs"
                            >
                                <option value="">⚡ Más Filtros...</option>
                                <optgroup label="Salud Pre-Turno">
                                    <option value="novedad_salud">
                                        🔔 Con Novedad de Salud ({kpis.novedadSalud})
                                    </option>
                                    <option value="alertas_salud">
                                        ⚠️ Con Alertas Médicas ({kpis.alertasSalud})
                                    </option>
                                    <option value="sin_salud">
                                        🩺 Sin Planilla Pre-Turno ({kpis.sinSalud})
                                    </option>
                                </optgroup>
                                <optgroup label="Agenda y Fidelización">
                                    <option value="solo_vip">👑 Solo VIP ({kpis.soloVip})</option>
                                    <option value="solo_frecuentes">
                                        💖 Solo Frecuentes ({kpis.soloFrecuentes})
                                    </option>
                                    <option value="nuevas">🆕 Nuevas ({kpis.nuevas})</option>
                                    <option value="con_turno_futuro">
                                        📅 Con Turno Agendado ({kpis.conTurnoFuturo})
                                    </option>
                                    <option value="sin_turno_futuro">
                                        ⏳ Sin Próximo Turno ({kpis.sinTurnoFuturo})
                                    </option>
                                    <option value="inactivas">
                                        💤 Inactivas (+45 días) ({kpis.inactivas})
                                    </option>
                                    <option value="cumple_hoy">
                                        🎂 ¡Cumpleaños de Hoy! ({kpis.cumpleHoy})
                                    </option>
                                    <option value="fidelidad_12">
                                        🏆 12° Servicio / 10% OFF ({kpis.fidelidad12})
                                    </option>
                                    <option value="con_ausencias">
                                        ⚠️ Con Ausencias ({kpis.conAusencias})
                                    </option>
                                    <option value="sin_celular">
                                        📱 Fichas Sin Celular ({kpis.sinCelular})
                                    </option>
                                </optgroup>
                            </select>
                            <Filter className="w-3.5 h-3.5 text-stone-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        </div>

                        {filtro !== 'todas' && (
                            <button
                                type="button"
                                onClick={() => setFiltro('todas')}
                                className="text-xs font-bold text-rose-600 hover:text-rose-700 flex items-center gap-1 bg-rose-50 border border-rose-200 px-3 py-2 rounded-2xl transition shadow-2xs cursor-pointer"
                            >
                                <X className="w-3.5 h-3.5" />
                                <span>Limpiar</span>
                            </button>
                        )}
                    </div>
                </div>

                {/* Badge del filtro avanzado activo */}
                {!['todas', 'frecuentes', 'service', 'cumple_mes'].includes(filtro) && (
                    <div className="flex items-center gap-2 pt-1 text-xs">
                        <span className="text-stone-400 font-medium">Filtro aplicado:</span>
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-bold bg-rose-50 text-rose-700 border border-rose-200">
                            {ETIQUETAS_FILTRO[filtro]} ({totalElementos} clientas)
                            <button
                                type="button"
                                onClick={() => setFiltro('todas')}
                                className="hover:text-rose-900 ml-1 cursor-pointer"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        </span>
                    </div>
                )}

                {/* Fila 2: Buscador + Orden + Ver + Exportar CSV + Registrar Clienta */}
                <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 pt-3 border-t border-stone-100">
                    <div className="relative flex-1">
                        <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                            type="text"
                            value={busqueda}
                            onChange={e => setBusqueda(e.target.value)}
                            placeholder="Buscar por nombre, WhatsApp, email o notas técnicas..."
                            className="w-full pl-10 pr-9 py-2.5 bg-stone-50 border border-stone-200 rounded-2xl text-sm text-stone-800 focus:outline-none focus:border-rose-400 transition"
                        />
                        {busqueda && (
                            <button
                                type="button"
                                onClick={() => setBusqueda('')}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 cursor-pointer"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <div className="flex items-center gap-1.5 bg-stone-50 border border-stone-200 rounded-2xl px-3 py-2 text-xs text-stone-700">
                            <ArrowUpDown className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                            <span className="text-[11px] font-bold text-stone-400 uppercase">
                                Orden:
                            </span>
                            <select
                                value={orden}
                                onChange={e => setOrden(e.target.value as OrdenClientes)}
                                className="bg-transparent font-bold text-stone-800 text-xs focus:outline-none cursor-pointer"
                            >
                                <option value="recientes">Más Recientes</option>
                                <option value="inversion">Mayor Inversión ($)</option>
                                <option value="servicios">Más Servicios</option>
                                <option value="nombre">Nombre (A - Z)</option>
                            </select>
                        </div>

                        <div className="flex items-center gap-1.5 bg-stone-50 border border-stone-200 rounded-2xl px-3 py-2 text-xs text-stone-700">
                            <span className="text-[11px] font-bold text-stone-400 uppercase">
                                Ver:
                            </span>
                            <select
                                value={elementosPorPagina}
                                onChange={e => {
                                    setElementosPorPagina(Number(e.target.value))
                                    setPaginaActual(1)
                                }}
                                className="bg-transparent font-bold text-stone-800 text-xs focus:outline-none cursor-pointer"
                            >
                                <option value={5}>5 por pág.</option>
                                <option value={10}>10 por pág.</option>
                                <option value={20}>20 por pág.</option>
                                <option value={30}>30 por pág.</option>
                                <option value={50}>50 por pág.</option>
                            </select>
                        </div>

                        <button
                            type="button"
                            onClick={exportarCsv}
                            className="bg-stone-100 hover:bg-stone-200 text-stone-700 border border-stone-200 px-3.5 py-2.5 rounded-2xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
                            title="Exportar clientas visibles en formato CSV"
                        >
                            <Download className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">CSV</span>
                        </button>

                        <button
                            type="button"
                            onClick={abrirNuevaClienta}
                            className="bg-gradient-to-r from-rose-500 to-amber-500 hover:from-rose-600 hover:to-amber-600 text-white px-4 py-2.5 rounded-2xl text-xs font-bold flex items-center justify-center gap-2 shadow-xs shrink-0 transition cursor-pointer"
                        >
                            <UserPlus className="w-4 h-4" />
                            <span>Registrar Clienta</span>
                        </button>
                    </div>
                </div>
            </div>

            {/* 3. Grilla de Tarjetas Rediseñadas (Limpias, Sin Duplicaciones, Ultra Escaneables) */}
            <div id="seccion-clientas-grilla" className="scroll-mt-4 space-y-4">
                {totalElementos > 0 && (
                    <div className="flex items-center justify-between text-xs text-stone-500 font-medium px-1">
                        <p>
                            Mostrando clientas{' '}
                            <span className="font-bold text-stone-800">{indiceInicio + 1}</span> a{' '}
                            <span className="font-bold text-stone-800">{indiceFin}</span> de{' '}
                            <span className="font-bold text-stone-800">{totalElementos}</span>
                        </p>
                        <p className="text-[11px] text-stone-400">
                            Página {paginaSegura} de {totalPaginas}
                        </p>
                    </div>
                )}

                {totalElementos === 0 ? (
                    <div className="bg-white/90 rounded-3xl p-10 text-center border border-stone-200 shadow-2xs">
                        <p className="text-stone-700 font-bold text-base mb-1">
                            No hay clientas que coincidan con los criterios seleccionados
                        </p>
                        <p className="text-stone-400 text-xs mb-4">
                            Probá cambiar o limpiar el filtro activo, o registrar una nueva clienta.
                        </p>
                        {filtro !== 'todas' && (
                            <button
                                type="button"
                                onClick={() => setFiltro('todas')}
                                className="bg-rose-50 text-rose-700 border border-rose-200 font-bold text-xs px-4 py-2 rounded-2xl hover:bg-rose-100 transition shadow-2xs cursor-pointer"
                            >
                                Ver todas las clientas
                            </button>
                        )}
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {clientasPaginadas.map((c, idx) => {
                            const badgeEtiqueta =
                                ETIQUETA_BADGE[c.etiqueta || 'nueva'] || ETIQUETA_BADGE.nueva
                            const progresoFidelidad =
                                c.completados > 0 && c.completados % 12 === 0
                                    ? 12
                                    : c.completados % 12
                            const ultimoServicioNombre = c.turnos[0]?.servicio
                                ?.split('(')[0]
                                ?.trim()

                            const saludDotCls =
                                (c.resumenSalud?.novedadesNoLeidas || 0) > 0
                                    ? 'bg-amber-500'
                                    : c.resumenSalud?.completada
                                      ? (c.resumenSalud.alertas.length || 0) > 0
                                          ? 'bg-rose-500'
                                          : 'bg-emerald-500'
                                      : 'bg-stone-300'

                            return (
                                <div
                                    key={`${c.key}-${idx}`}
                                    className="bg-white rounded-3xl p-5 border border-stone-200/90 shadow-2xs hover:shadow-md hover:border-rose-200/80 transition-all flex flex-col justify-between gap-3.5 relative overflow-hidden"
                                >
                                    <div className="space-y-3.5">
                                        {/* A. Encabezado limpio */}
                                        <div className="flex items-start gap-3">
                                            <div className="relative shrink-0">
                                                <div
                                                    className={`w-11 h-11 rounded-2xl bg-gradient-to-tr ${getAvatarGradient(
                                                        c.nombre
                                                    )} text-white font-black text-sm flex items-center justify-center shadow-xs`}
                                                >
                                                    {obtenerIniciales(c.nombre)}
                                                </div>
                                                {c.etiqueta === 'vip' && (
                                                    <span className="absolute -top-1.5 -right-1.5 bg-amber-400 text-stone-900 w-5 h-5 rounded-full flex items-center justify-center text-[10px] shadow-xs ring-2 ring-white font-bold">
                                                        👑
                                                    </span>
                                                )}
                                                <span
                                                    title={
                                                        c.resumenSalud?.completada
                                                            ? 'Planilla Pre-Turno registrada'
                                                            : 'Sin Planilla Pre-Turno'
                                                    }
                                                    className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full ring-2 ring-white ${saludDotCls}`}
                                                />
                                            </div>

                                            <div className="flex-1 min-w-0">
                                                <div className="flex items-start justify-between gap-2">
                                                    <h3 className="font-extrabold text-[15px] text-stone-900 truncate leading-tight">
                                                        {c.nombre}
                                                    </h3>
                                                    <select
                                                        aria-label={`Cambiar estado de ${c.nombre}`}
                                                        disabled={actualizandoEtiquetaKey === c.key}
                                                        value={
                                                            c.etiquetaManual && c.etiqueta
                                                                ? c.etiqueta
                                                                : 'auto'
                                                        }
                                                        onChange={e =>
                                                            handleCambiarEtiquetaRapida(
                                                                c,
                                                                e.target.value as
                                                                    | EtiquetaCliente
                                                                    | 'auto'
                                                            )
                                                        }
                                                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border cursor-pointer focus:outline-none shrink-0 transition ${badgeEtiqueta.cls}`}
                                                    >
                                                        <option
                                                            value="auto"
                                                            className="bg-white text-stone-800"
                                                        >
                                                            ✨ Auto (
                                                            {
                                                                ETIQUETA_BADGE[
                                                                    calcularEtiquetaAutoLocal(
                                                                        c.completados,
                                                                        c.ausencias
                                                                    )
                                                                ].label
                                                            }
                                                            )
                                                        </option>
                                                        <option
                                                            value="vip"
                                                            className="bg-white text-amber-800"
                                                        >
                                                            👑 Clienta VIP
                                                        </option>
                                                        <option
                                                            value="frecuente"
                                                            className="bg-white text-pink-800"
                                                        >
                                                            💖 Frecuente
                                                        </option>
                                                        <option
                                                            value="nueva"
                                                            className="bg-white text-sky-800"
                                                        >
                                                            🆕 Nueva
                                                        </option>
                                                        <option
                                                            value="atencion"
                                                            className="bg-white text-red-700"
                                                        >
                                                            ⚠️ Revisar ausencias
                                                        </option>
                                                    </select>
                                                </div>

                                                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 mt-1 text-xs text-stone-500">
                                                    {c.celularDisplay ? (
                                                        <a
                                                            href={`https://wa.me/${celularParaWhatsapp(
                                                                c.celularDisplay
                                                            )}`}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="font-semibold text-stone-700 hover:text-emerald-600 transition flex items-center gap-1"
                                                        >
                                                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                                            {c.celularDisplay}
                                                        </a>
                                                    ) : (
                                                        <span className="text-amber-600 font-semibold text-[11px] flex items-center gap-1">
                                                            <PhoneOff className="w-3 h-3" /> Sin
                                                            teléfono
                                                        </span>
                                                    )}

                                                    {c.email && (
                                                        <span className="text-stone-400 text-[11px] flex items-center gap-1 truncate max-w-[160px]">
                                                            <Mail className="w-3 h-3 shrink-0" />
                                                            <span className="truncate">
                                                                {c.email}
                                                            </span>
                                                        </span>
                                                    )}

                                                    {c.esCumpleHoy ? (
                                                        <span className="bg-gradient-to-r from-rose-500 to-amber-500 text-white text-[10px] font-black px-2 py-0.5 rounded-full">
                                                            🎂 ¡Cumple HOY!
                                                        </span>
                                                    ) : c.esCumpleMes ? (
                                                        <span className="bg-pink-50 text-pink-700 border border-pink-200 text-[10px] font-bold px-2 py-0.5 rounded-full">
                                                            🎂{' '}
                                                            {c.fecha_nacimiento
                                                                ?.split('-')
                                                                .slice(1)
                                                                .reverse()
                                                                .join('/')}
                                                        </span>
                                                    ) : c.fecha_nacimiento ? (
                                                        <span className="text-stone-400 text-[11px]">
                                                            🎂{' '}
                                                            {c.fecha_nacimiento
                                                                .split('-')
                                                                .reverse()
                                                                .join('/')}
                                                        </span>
                                                    ) : null}
                                                </div>
                                            </div>
                                        </div>

                                        {/* B. Franja de 4 Métricas Compactas (incluye Fidelidad integrada) */}
                                        <div className="grid grid-cols-4 gap-1.5 bg-stone-50/90 p-2.5 rounded-2xl border border-stone-200/60 text-center">
                                            <div>
                                                <span className="text-[9px] font-bold uppercase text-stone-400 block">
                                                    Visitas
                                                </span>
                                                <span className="text-xs font-black text-stone-800">
                                                    {c.completados}
                                                </span>
                                            </div>
                                            <div className="border-l border-stone-200/70">
                                                <span className="text-[9px] font-bold uppercase text-stone-400 block">
                                                    Pagado
                                                </span>
                                                <span className="text-xs font-black text-emerald-700">
                                                    ${c.totalInvertido.toLocaleString('es-AR')}
                                                </span>
                                            </div>
                                            <div className="border-l border-stone-200/70">
                                                <span className="text-[9px] font-bold uppercase text-stone-400 block">
                                                    Última
                                                </span>
                                                <span className="text-xs font-black text-stone-800">
                                                    {c.diasDesdeUltimoTurno === null
                                                        ? '—'
                                                        : c.diasDesdeUltimoTurno === 0
                                                          ? 'Hoy'
                                                          : `${c.diasDesdeUltimoTurno}d`}
                                                </span>
                                            </div>
                                            <div className="border-l border-stone-200/70 px-1 flex flex-col justify-center">
                                                <span className="text-[9px] font-bold uppercase text-amber-700 flex items-center justify-center gap-0.5">
                                                    <Award className="w-2.5 h-2.5" />
                                                    {progresoFidelidad}/12
                                                </span>
                                                <div className="w-full bg-stone-200 h-1.5 rounded-full overflow-hidden mt-1">
                                                    <div
                                                        className="bg-gradient-to-r from-amber-400 to-rose-500 h-full rounded-full"
                                                        style={{
                                                            width: `${Math.min(100, (progresoFidelidad / 12) * 100)}%`
                                                        }}
                                                    />
                                                </div>
                                            </div>
                                        </div>

                                        {/* C. Estado Contextual (Próximo Turno o Service) */}
                                        {c.proximoTurno ? (
                                            <div className="bg-emerald-50/80 border border-emerald-200/80 rounded-2xl px-3 py-2 text-xs text-emerald-950 flex items-center justify-between gap-2">
                                                <div className="flex items-center gap-2 min-w-0">
                                                    <CalendarCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                                                    <p className="truncate">
                                                        <strong>
                                                            {c.proximoTurno.fecha
                                                                .split('-')
                                                                .reverse()
                                                                .join('/')}
                                                        </strong>{' '}
                                                        · <strong>{c.proximoTurno.horario} hs</strong>
                                                        <span className="text-emerald-700 ml-1">
                                                            —{' '}
                                                            {c.proximoTurno.servicio
                                                                .split('(')[0]
                                                                .trim()}
                                                        </span>
                                                    </p>
                                                </div>
                                                <span className="text-[9px] bg-emerald-200 text-emerald-900 font-black px-2 py-0.5 rounded-full uppercase shrink-0">
                                                    Agendado
                                                </span>
                                            </div>
                                        ) : c.necesitaService ? (
                                            <div className="bg-indigo-50/80 border border-indigo-200/80 rounded-2xl px-3 py-2 text-xs text-indigo-950 flex items-center justify-between gap-2">
                                                <span className="flex items-center gap-2 font-medium">
                                                    <BellRing className="w-4 h-4 text-indigo-600 shrink-0" />
                                                    <span>
                                                        Service oportuno: pasaron{' '}
                                                        <strong>
                                                            {c.diasDesdeUltimoTurno} días
                                                        </strong>
                                                    </span>
                                                </span>
                                                <span className="text-[9px] bg-indigo-200 text-indigo-900 font-black px-2 py-0.5 rounded-full uppercase shrink-0">
                                                    +{c.dias_recordatorio_service || 18}d
                                                </span>
                                            </div>
                                        ) : null}

                                        {/* D. Fila Única de Salud Pre-Turno (sin duplicación) */}
                                        <div
                                            className={`rounded-2xl px-3 py-2 border text-[11px] space-y-1 ${
                                                (c.resumenSalud?.novedadesNoLeidas || 0) > 0
                                                    ? 'bg-amber-50 border-amber-300'
                                                    : c.resumenSalud?.completada
                                                      ? (c.resumenSalud.alertas.length || 0) > 0
                                                          ? 'bg-rose-50/70 border-rose-200'
                                                          : 'bg-emerald-50/50 border-emerald-200/80'
                                                      : 'bg-stone-50 border-stone-200/80'
                                            }`}
                                        >
                                            <div className="flex items-center justify-between gap-2 flex-wrap">
                                                <span
                                                    className={`font-extrabold ${
                                                        (c.resumenSalud?.novedadesNoLeidas || 0) > 0
                                                            ? 'text-amber-900'
                                                            : c.resumenSalud?.completada
                                                              ? (c.resumenSalud.alertas.length ||
                                                                    0) > 0
                                                                  ? 'text-rose-800'
                                                                  : 'text-emerald-800'
                                                              : 'text-stone-600'
                                                    }`}
                                                >
                                                    {(c.resumenSalud?.novedadesNoLeidas || 0) > 0
                                                        ? `🔔 Novedad de salud sin leer`
                                                        : c.resumenSalud?.completada
                                                          ? (c.resumenSalud.alertas.length || 0) > 0
                                                              ? `⚠ Salud · ${c.resumenSalud.alertas.length} ${c.resumenSalud.alertas.length === 1 ? 'alerta' : 'alertas'}`
                                                              : '✓ Planilla Pre-Turno OK'
                                                          : '🩺 Sin Planilla Pre-Turno'}
                                                </span>
                                                <div className="flex items-center gap-1.5">
                                                    {!c.resumenSalud?.completada &&
                                                        c.celularDisplay && (
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    enviarLinkPlanillaSalud(c)
                                                                }
                                                                className="px-2 py-0.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[10px] cursor-pointer"
                                                            >
                                                                📲 Enviar link
                                                            </button>
                                                        )}
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            abrirEditarClienta(c, 'salud')
                                                        }
                                                        className="px-2 py-0.5 rounded-lg bg-white hover:bg-stone-100 border border-stone-200 text-stone-800 font-bold text-[10px] cursor-pointer"
                                                    >
                                                        {c.resumenSalud?.completada
                                                            ? 'Ver ficha'
                                                            : 'Cargar'}
                                                    </button>
                                                </div>
                                            </div>

                                            {(c.resumenSalud?.novedadesNoLeidas || 0) > 0 &&
                                                c.resumenSalud?.ultimaNovedad && (
                                                    <p className="text-[11px] text-amber-950 font-semibold bg-white/80 rounded-lg px-2 py-1 border border-amber-200">
                                                        {c.resumenSalud.ultimaNovedad.descripcion}
                                                    </p>
                                                )}

                                            {c.resumenSalud &&
                                                !c.resumenSalud.consienteCorteCuticula && (
                                                    <p className="text-[10px] font-black text-rose-700">
                                                        ✂️ NO consiente corte de cutícula
                                                    </p>
                                                )}
                                        </div>

                                        {/* E. Último Servicio + Notas Técnicas */}
                                        {(ultimoServicioNombre || c.notas_tecnicas) && (
                                            <div className="text-[11px] text-stone-600 space-y-1 px-0.5">
                                                {ultimoServicioNombre && (
                                                    <p className="flex items-center gap-1.5 text-stone-500">
                                                        <Sparkles className="w-3 h-3 text-rose-400 shrink-0" />
                                                        <span className="truncate">
                                                            Último:{' '}
                                                            <strong className="text-stone-700">
                                                                {ultimoServicioNombre}
                                                            </strong>
                                                        </span>
                                                    </p>
                                                )}
                                                {c.notas_tecnicas && (
                                                    <p className="italic text-stone-500 line-clamp-2 bg-stone-50/80 px-2.5 py-1.5 rounded-xl border border-stone-200/50">
                                                        📝 &ldquo;{c.notas_tecnicas}&rdquo;
                                                    </p>
                                                )}
                                            </div>
                                        )}
                                    </div>

                                    {/* F. Barra de Acciones */}
                                    <div className="pt-3 border-t border-stone-100 flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-2 flex-1">
                                            {c.esCumpleHoy && c.celularDisplay ? (
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        const p = payloadSaludoCumple(c)
                                                        const { bloqueado } = abrirWhatsAppSeguro(
                                                            p.url
                                                        )
                                                        setWppPendienteCard({
                                                            key: c.key,
                                                            titulo: 'Saludo de Cumpleaños',
                                                            destinatario: c.nombre,
                                                            url: p.url,
                                                            texto: p.texto,
                                                            bloqueado
                                                        })
                                                    }}
                                                    className="flex-1 bg-gradient-to-r from-rose-500 to-pink-500 hover:from-rose-600 hover:to-pink-600 text-white text-xs font-bold py-2.5 px-3 rounded-2xl flex items-center justify-center gap-1.5 shadow-2xs transition cursor-pointer"
                                                >
                                                    <Cake className="w-3.5 h-3.5" />
                                                    <span>Saludar</span>
                                                </button>
                                            ) : c.necesitaService && c.celularDisplay ? (
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        const p = payloadRecordatorioService(c)
                                                        const { bloqueado } = abrirWhatsAppSeguro(
                                                            p.url
                                                        )
                                                        setWppPendienteCard({
                                                            key: c.key,
                                                            titulo: 'Recordar Service',
                                                            destinatario: c.nombre,
                                                            url: p.url,
                                                            texto: p.texto,
                                                            bloqueado
                                                        })
                                                    }}
                                                    className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold py-2.5 px-3 rounded-2xl flex items-center justify-center gap-1.5 shadow-2xs transition cursor-pointer"
                                                >
                                                    <BellRing className="w-3.5 h-3.5" />
                                                    <span>Service</span>
                                                </button>
                                            ) : c.celularDisplay ? (
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        const p = payloadWhatsappDirecto(c)
                                                        const { bloqueado } = abrirWhatsAppSeguro(
                                                            p.url
                                                        )
                                                        setWppPendienteCard({
                                                            key: c.key,
                                                            titulo: 'Mensaje por WhatsApp',
                                                            destinatario: c.nombre,
                                                            url: p.url,
                                                            texto: p.texto,
                                                            bloqueado
                                                        })
                                                    }}
                                                    className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold py-2.5 px-3 rounded-2xl flex items-center justify-center gap-1.5 shadow-2xs transition cursor-pointer"
                                                >
                                                    <Send className="w-3.5 h-3.5" />
                                                    <span>WhatsApp</span>
                                                </button>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={() => abrirEditarClienta(c)}
                                                    className="flex-1 bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold py-2.5 px-3 rounded-2xl flex items-center justify-center gap-1.5 transition cursor-pointer"
                                                >
                                                    <Edit3 className="w-3.5 h-3.5" />
                                                    <span>Cargar Tel.</span>
                                                </button>
                                            )}

                                            {/* Acción Destacada: Dar Turno (Modal Completo) */}
                                            <button
                                                type="button"
                                                onClick={() => setClienteAgendar(c)}
                                                className="bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold py-2.5 px-3.5 rounded-2xl flex items-center justify-center gap-1.5 shadow-2xs transition cursor-pointer"
                                            >
                                                <CalendarPlus className="w-3.5 h-3.5" />
                                                <span>Dar Turno</span>
                                            </button>
                                        </div>

                                        <div className="flex items-center gap-1">
                                            <button
                                                type="button"
                                                onClick={() => setClienteHistorial(c)}
                                                className="p-2.5 rounded-2xl text-stone-500 hover:text-stone-900 hover:bg-stone-100 border border-stone-200/70 transition cursor-pointer"
                                                title={`Historial de turnos (${c.turnos.length})`}
                                            >
                                                <ClipboardList className="w-4 h-4" />
                                            </button>

                                            <button
                                                type="button"
                                                onClick={() => abrirEditarClienta(c)}
                                                className="p-2.5 rounded-2xl text-stone-500 hover:text-rose-600 hover:bg-rose-50 border border-stone-200/70 transition cursor-pointer"
                                                title="Editar ficha técnica y salud"
                                            >
                                                <Edit3 className="w-4 h-4" />
                                            </button>

                                            <button
                                                type="button"
                                                onClick={() => setGiftCardClient(c)}
                                                className="p-2.5 rounded-2xl text-stone-500 hover:text-pink-600 hover:bg-pink-50 border border-stone-200/70 transition cursor-pointer"
                                                title="Emitir Gift Card"
                                            >
                                                <Gift className="w-4 h-4" />
                                            </button>
                                        </div>
                                    </div>

                                    {wppPendienteCard?.key === c.key && (
                                        <WhatsAppActionPrompt
                                            isOpen={true}
                                            titulo={wppPendienteCard.titulo}
                                            destinatario={wppPendienteCard.destinatario}
                                            wppUrl={wppPendienteCard.url}
                                            mensajeTexto={wppPendienteCard.texto}
                                            popupBloqueado={wppPendienteCard.bloqueado}
                                            confirmLabel="✓ Ya lo envié"
                                            cancelLabel="✕ Cerrar"
                                            onConfirm={() => {
                                                toast.success(`Mensaje a ${c.nombre} confirmado ✓`)
                                                setWppPendienteCard(null)
                                            }}
                                            onCancel={() => setWppPendienteCard(null)}
                                        />
                                    )}
                                </div>
                            )
                        })}
                    </div>
                )}

                {/* Paginación Inferior Completa (Primera / Anterior / Números / Siguiente / Última) */}
                {totalPaginas > 1 && (
                    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white/95 rounded-3xl p-4 border border-stone-200/80 shadow-2xs">
                        <p className="text-xs text-stone-500 font-medium">
                            Página <span className="font-bold text-stone-800">{paginaSegura}</span>{' '}
                            de <span className="font-bold text-stone-800">{totalPaginas}</span> (
                            {totalElementos} clientas)
                        </p>

                        <div className="flex items-center gap-1">
                            <button
                                type="button"
                                onClick={() => cambiarPagina(1)}
                                disabled={paginaSegura === 1}
                                title="Primera página"
                                className="p-2 rounded-xl border border-stone-200 text-stone-700 disabled:opacity-35 disabled:cursor-not-allowed hover:bg-stone-100 transition cursor-pointer"
                            >
                                <ChevronsLeft className="w-4 h-4" />
                            </button>
                            <button
                                type="button"
                                onClick={() => cambiarPagina(paginaSegura - 1)}
                                disabled={paginaSegura === 1}
                                className="px-3 py-1.5 rounded-xl border border-stone-200 text-xs font-bold text-stone-700 disabled:opacity-35 disabled:cursor-not-allowed hover:bg-stone-100 transition flex items-center gap-1 cursor-pointer"
                            >
                                <ChevronLeft className="w-4 h-4" />
                                <span className="hidden sm:inline">Anterior</span>
                            </button>

                            <div className="flex items-center gap-1">
                                {generarRangoPaginas(paginaSegura, totalPaginas).map((pag, pIdx) => {
                                    if (pag === '...') {
                                        return (
                                            <span
                                                key={`dots-${pIdx}`}
                                                className="px-1.5 text-xs text-stone-400 font-bold"
                                            >
                                                ...
                                            </span>
                                        )
                                    }
                                    const num = Number(pag)
                                    return (
                                        <button
                                            key={`page-${num}`}
                                            type="button"
                                            onClick={() => cambiarPagina(num)}
                                            className={`w-8 h-8 rounded-xl text-xs font-bold transition flex items-center justify-center cursor-pointer ${
                                                paginaSegura === num
                                                    ? 'bg-rose-500 text-white shadow-xs'
                                                    : 'text-stone-700 hover:bg-stone-100 border border-stone-200/80'
                                            }`}
                                        >
                                            {num}
                                        </button>
                                    )
                                })}
                            </div>

                            <button
                                type="button"
                                onClick={() => cambiarPagina(paginaSegura + 1)}
                                disabled={paginaSegura === totalPaginas}
                                className="px-3 py-1.5 rounded-xl border border-stone-200 text-xs font-bold text-stone-700 disabled:opacity-35 disabled:cursor-not-allowed hover:bg-stone-100 transition flex items-center gap-1 cursor-pointer"
                            >
                                <span className="hidden sm:inline">Siguiente</span>
                                <ChevronRight className="w-4 h-4" />
                            </button>
                            <button
                                type="button"
                                onClick={() => cambiarPagina(totalPaginas)}
                                disabled={paginaSegura === totalPaginas}
                                title="Última página"
                                className="p-2 rounded-xl border border-stone-200 text-stone-700 disabled:opacity-35 disabled:cursor-not-allowed hover:bg-stone-100 transition cursor-pointer"
                            >
                                <ChevronsRight className="w-4 h-4" />
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {/* =================================================================
                MODAL 1: HISTORIAL COMPLETO DE TURNOS DE LA CLIENTA
               ================================================================= */}
            <BottomSheetModal
                isOpen={!!clienteHistorial}
                onClose={() => setClienteHistorial(null)}
                maxWidthClass="max-w-lg"
                headerClassName="bg-gradient-to-r from-rose-50/70 via-pink-50/40 to-white"
                icon={
                    <div className="w-10 h-10 rounded-2xl bg-rose-100 text-rose-600 border border-rose-200 flex items-center justify-center shadow-2xs">
                        <ClipboardList className="w-5 h-5" />
                    </div>
                }
                badge={<span className="text-rose-500">Historial de Servicios</span>}
                title={clienteHistorial?.nombre || ''}
                subtitle={
                    clienteHistorial
                        ? `${clienteHistorial.completados} servicios realizados • Total invertido: $${clienteHistorial.totalInvertido.toLocaleString('es-AR')}`
                        : ''
                }
                footer={
                    <div className="flex items-center gap-2.5 w-full">
                        <button
                            type="button"
                            onClick={() => setClienteHistorial(null)}
                            className="flex-1 py-3 px-4 rounded-xl border border-stone-300 bg-white hover:bg-stone-100 text-stone-700 font-bold text-xs sm:text-sm transition cursor-pointer"
                        >
                            Cerrar
                        </button>
                        {clienteHistorial && (
                            <button
                                type="button"
                                onClick={() => {
                                    const c = clienteHistorial
                                    setClienteHistorial(null)
                                    setClienteAgendar(c)
                                }}
                                className="flex-1 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm shadow-md shadow-emerald-200 flex items-center justify-center gap-1.5 transition cursor-pointer"
                            >
                                <CalendarPlus className="w-4 h-4" />
                                Dar Turno
                            </button>
                        )}
                    </div>
                }
            >
                {!clienteHistorial || clienteHistorial.turnos.length === 0 ? (
                    <p className="text-sm text-stone-500 py-8 text-center">
                        Esta clienta aún no registra turnos en el historial.
                    </p>
                ) : (
                    <div className="space-y-2.5">
                        {clienteHistorial.turnos.map(t => (
                            <div
                                key={t.id}
                                className="p-3.5 rounded-2xl bg-stone-50 border border-stone-200/80 flex items-center justify-between gap-3"
                            >
                                <div>
                                    <p className="text-xs font-bold text-stone-900">
                                        📅 {t.fecha.split('-').reverse().join('/')} • {t.horario} hs
                                    </p>
                                    <p className="text-xs text-stone-600 font-medium mt-0.5">
                                        {t.servicio.split('(')[0].trim()}
                                    </p>
                                    {t.descuento_aplicado > 0 && (
                                        <span className="inline-block text-[10px] font-bold text-rose-600 mt-0.5 mr-2">
                                            🎁 Descuento aplicado: -{t.descuento_aplicado}%
                                        </span>
                                    )}
                                    {t.politicaAceptada && (
                                        <span className="inline-block text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full mt-1">
                                            ✓ Política y Seña aceptada
                                            {t.politicaAceptadaEn
                                                ? ` (${formatearFechaHoraArg(t.politicaAceptadaEn)} hs)`
                                                : ''}
                                        </span>
                                    )}
                                </div>
                                <div className="text-right shrink-0">
                                    <span className="block text-sm font-black text-stone-900">
                                        ${t.precioFinal.toLocaleString('es-AR')}
                                    </span>
                                    <span className="inline-block text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-white border border-stone-200 text-stone-600 mt-1">
                                        {t.estado}
                                    </span>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </BottomSheetModal>

            {/* =================================================================
                MODAL 2: CREAR / EDITAR FICHA INTEGRAL DE LA CLIENTA
               ================================================================= */}
            <BottomSheetModal
                isOpen={modalFichaOpen}
                onClose={() => setModalFichaOpen(false)}
                maxWidthClass="max-w-lg"
                headerClassName="bg-gradient-to-r from-rose-50/70 via-amber-50/40 to-white"
                icon={
                    <div className="w-10 h-10 rounded-2xl bg-rose-100 text-rose-600 border border-rose-200 flex items-center justify-center shadow-2xs">
                        {editandoKey ? (
                            <Edit3 className="w-5 h-5" />
                        ) : (
                            <UserPlus className="w-5 h-5" />
                        )}
                    </div>
                }
                badge={
                    <span className="text-rose-500">
                        {editandoKey ? 'Ficha Integral de Clienta' : 'Alta en Cartera'}
                    </span>
                }
                title={
                    editandoKey
                        ? clienteEditando?.nombre || formNombre || 'Ficha de Clienta'
                        : 'Registrar Nueva Clienta'
                }
                footer={
                    tabModalFicha === 'datos' || !editandoKey ? (
                        <div className="flex flex-wrap items-center gap-2 w-full">
                            <button
                                type="button"
                                onClick={() => setModalFichaOpen(false)}
                                className="px-4 py-3 rounded-xl border border-stone-300 bg-white hover:bg-stone-100 text-stone-700 font-bold text-xs sm:text-sm transition cursor-pointer"
                            >
                                Cancelar
                            </button>
                            {editandoKey && (
                                <>
                                    <button
                                        type="button"
                                        onClick={() => setConfirmOcultarOpen(true)}
                                        className="bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-bold py-3 px-3 rounded-xl text-xs transition cursor-pointer"
                                    >
                                        Ocultar
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setConfirmEliminarDefOpen(true)}
                                        className="bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 font-bold py-3 px-3 rounded-xl text-xs flex items-center gap-1 transition cursor-pointer"
                                    >
                                        <Trash2 className="w-3.5 h-3.5" /> Eliminar Todo
                                    </button>
                                </>
                            )}
                            <button
                                type="submit"
                                form="form-ficha-clienta"
                                disabled={guardandoFicha}
                                className="flex-1 bg-gradient-to-r from-rose-500 to-amber-500 hover:from-rose-600 hover:to-amber-600 text-white font-black py-3 px-5 rounded-xl text-xs sm:text-sm shadow-md shadow-rose-200 disabled:opacity-50 transition cursor-pointer"
                            >
                                {guardandoFicha ? 'Guardando...' : 'Guardar Ficha'}
                            </button>
                        </div>
                    ) : (
                        <button
                            type="button"
                            onClick={() => setModalFichaOpen(false)}
                            className="w-full py-3 rounded-xl border border-stone-300 bg-white hover:bg-stone-100 text-stone-700 font-bold text-xs sm:text-sm transition cursor-pointer"
                        >
                            Cerrar
                        </button>
                    )
                }
            >
                {editandoKey && clienteEditando && (
                    <div className="grid grid-cols-3 gap-1.5 bg-stone-100 p-1 rounded-2xl border border-stone-200/80 mb-4">
                        <button
                            type="button"
                            onClick={() => setTabModalFicha('datos')}
                            className={`py-2 px-2 rounded-xl text-[11px] font-extrabold transition cursor-pointer ${
                                tabModalFicha === 'datos'
                                    ? 'bg-white text-stone-900 shadow-2xs'
                                    : 'text-stone-500 hover:text-stone-800'
                            }`}
                        >
                            📝 Datos y Notas
                        </button>
                        <button
                            type="button"
                            onClick={() => setTabModalFicha('salud')}
                            className={`py-2 px-2 rounded-xl text-[11px] font-extrabold transition flex items-center justify-center gap-1 cursor-pointer ${
                                tabModalFicha === 'salud'
                                    ? 'bg-white text-stone-900 shadow-2xs'
                                    : 'text-stone-500 hover:text-stone-800'
                            }`}
                        >
                            <span>🩺 Salud</span>
                            <span
                                className={`px-1.5 py-0.2 rounded-full text-[9px] font-black ${
                                    (clienteEditando.resumenSalud?.novedadesNoLeidas || 0) > 0
                                        ? 'bg-amber-500 text-white'
                                        : clienteEditando.resumenSalud?.completada
                                          ? (clienteEditando.resumenSalud.alertas.length || 0) > 0
                                              ? 'bg-rose-600 text-white'
                                              : 'bg-emerald-600 text-white'
                                          : 'bg-stone-300 text-stone-700'
                                }`}
                            >
                                {(clienteEditando.resumenSalud?.novedadesNoLeidas || 0) > 0
                                    ? '🔔'
                                    : clienteEditando.resumenSalud?.completada
                                      ? (clienteEditando.resumenSalud.alertas.length || 0) > 0
                                          ? clienteEditando.resumenSalud.alertas.length
                                          : 'OK'
                                      : '—'}
                            </span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setTabModalFicha('historial')}
                            className={`py-2 px-2 rounded-xl text-[11px] font-extrabold transition cursor-pointer ${
                                tabModalFicha === 'historial'
                                    ? 'bg-white text-stone-900 shadow-2xs'
                                    : 'text-stone-500 hover:text-stone-800'
                            }`}
                        >
                            📅 Turnos ({clienteEditando.turnos.length})
                        </button>
                    </div>
                )}

                {tabModalFicha === 'salud' && editandoKey && clienteEditando ? (
                    <FichaSaludContent
                        clienteKey={clienteEditando.key}
                        nombre={clienteEditando.nombre}
                        celular={clienteEditando.celularDisplay}
                        planilla={clienteEditando.planillaSalud}
                        resumen={clienteEditando.resumenSalud}
                        onActualizado={() => router.refresh()}
                    />
                ) : tabModalFicha === 'historial' && editandoKey && clienteEditando ? (
                    <div className="space-y-2.5">
                        {clienteEditando.turnos.length === 0 ? (
                            <p className="text-center text-stone-400 py-8 text-sm">
                                Sin turnos registrados todavía.
                            </p>
                        ) : (
                            clienteEditando.turnos.map(t => (
                                <div
                                    key={t.id}
                                    className="bg-stone-50/90 border border-stone-200 rounded-2xl p-3 flex items-center justify-between gap-3 text-xs"
                                >
                                    <div>
                                        <p className="font-bold text-stone-900">{t.servicio}</p>
                                        <p className="text-[11px] text-stone-500 mt-0.5">
                                            📅 {t.fecha.split('-').reverse().join('/')} · ⏰{' '}
                                            {t.horario} hs
                                        </p>
                                        {t.politicaAceptada && (
                                            <p className="text-[10px] font-bold text-emerald-700 mt-1">
                                                ✓ Política y Seña aceptada
                                                {t.politicaAceptadaEn
                                                    ? ` (${formatearFechaHoraArg(t.politicaAceptadaEn)} hs)`
                                                    : ''}
                                            </p>
                                        )}
                                    </div>
                                    <div className="text-right shrink-0">
                                        <span className="font-black text-emerald-700 block">
                                            ${t.precioFinal.toLocaleString('es-AR')}
                                        </span>
                                        <span className="text-[10px] font-bold uppercase text-stone-500">
                                            {t.estado}
                                        </span>
                                    </div>
                                </div>
                            ))
                        )}
                    </div>
                ) : (
                    <form
                        id="form-ficha-clienta"
                        onSubmit={handleGuardarFicha}
                        className="space-y-3.5"
                    >
                        <div>
                            <label className="block text-xs font-bold text-stone-600 uppercase mb-1">
                                Nombre y Apellido *
                            </label>
                            <input
                                type="text"
                                required
                                value={formNombre}
                                onChange={e => setFormNombre(e.target.value)}
                                placeholder="Ej: Liliana Martínez"
                                className="w-full p-3 rounded-xl border border-stone-200 text-sm text-stone-900"
                            />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="block text-xs font-bold text-stone-600 uppercase mb-1">
                                    WhatsApp (sin 0 ni 15)
                                </label>
                                <input
                                    type="tel"
                                    value={formCelular}
                                    onChange={e =>
                                        setFormCelular(e.target.value.replace(/\D/g, ''))
                                    }
                                    placeholder="Ej: 3814556677"
                                    className="w-full p-3 rounded-xl border border-stone-200 text-sm text-stone-900"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-stone-600 uppercase mb-1">
                                    Email (Opcional)
                                </label>
                                <input
                                    type="email"
                                    value={formEmail}
                                    onChange={e => setFormEmail(e.target.value)}
                                    placeholder="Ej: clienta@gmail.com"
                                    className="w-full p-3 rounded-xl border border-stone-200 text-sm text-stone-900"
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="block text-xs font-bold text-stone-600 uppercase mb-1">
                                    Fecha de Cumpleaños / Nac.
                                </label>
                                <input
                                    type="date"
                                    value={formFechaNac}
                                    onChange={e => setFormFechaNac(e.target.value)}
                                    className="w-full p-3 rounded-xl border border-stone-200 text-sm text-stone-900"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-stone-600 uppercase mb-1">
                                    Recordatorio Service (días)
                                </label>
                                <input
                                    type="number"
                                    min={5}
                                    max={90}
                                    value={formDiasService}
                                    onChange={e => setFormDiasService(Number(e.target.value) || 18)}
                                    className="w-full p-3 rounded-xl border border-stone-200 text-sm text-stone-900"
                                />
                            </div>
                        </div>

                        <div>
                            <label className="block text-xs font-bold text-stone-600 uppercase mb-1">
                                Categoría de Clienta
                            </label>
                            <select
                                value={formEtiqueta}
                                onChange={e =>
                                    setFormEtiqueta(e.target.value as EtiquetaCliente | 'auto')
                                }
                                className="w-full p-3 rounded-xl border border-stone-200 text-sm text-stone-900 bg-white"
                            >
                                <option value="auto">
                                    ✨ Automático (según servicios realizados)
                                </option>
                                <option value="vip">👑 Clienta VIP (Fijar manual)</option>
                                <option value="frecuente">
                                    💖 Clienta Frecuente (Fijar manual)
                                </option>
                                <option value="nueva">🆕 Clienta Nueva (Fijar manual)</option>
                                <option value="atencion">
                                    ⚠️ Revisar por ausencias (Fijar manual)
                                </option>
                            </select>
                        </div>

                        <div>
                            <label className="block text-xs font-bold text-stone-600 uppercase mb-1">
                                💅 Ficha Técnica y Notas Privadas de Manicuría
                            </label>
                            <textarea
                                rows={3}
                                value={formNotas}
                                onChange={e => setFormNotas(e.target.value)}
                                placeholder="Ej: Prefiere Soft Gel almendrado largo #2, uña natural sensible, tonos vía láctea y french..."
                                className="w-full p-3 rounded-xl border border-stone-200 text-sm text-stone-900"
                            />
                        </div>
                    </form>
                )}
            </BottomSheetModal>

            {/* Confirmación para ocultar ficha */}
            <ConfirmBottomSheetModal
                isOpen={confirmOcultarOpen}
                onClose={() => setConfirmOcultarOpen(false)}
                onConfirm={() => {
                    setConfirmOcultarOpen(false)
                    if (editandoKey) {
                        handleEliminarFicha(
                            {
                                key: editandoKey,
                                reservaIds: editandoReservaIds
                            } as ResumenCliente,
                            false
                        )
                    }
                }}
                title={`¿Ocultar la ficha de ${formNombre || 'esta clienta'}?`}
                description="La ficha se ocultará del listado de clientas activas sin borrar su historial contable de turnos."
                confirmLabel="Sí, Ocultar Ficha"
                cancelLabel="Cancelar"
                variant="warning"
            />

            {/* Confirmación para eliminar definitivamente */}
            <ConfirmBottomSheetModal
                isOpen={confirmEliminarDefOpen}
                onClose={() => setConfirmEliminarDefOpen(false)}
                onConfirm={() => {
                    setConfirmEliminarDefOpen(false)
                    if (editandoKey) {
                        handleEliminarFicha(
                            {
                                key: editandoKey,
                                reservaIds: editandoReservaIds
                            } as ResumenCliente,
                            true
                        )
                    }
                }}
                title={`¿Eliminar definitivamente a ${formNombre || 'esta clienta'}?`}
                description="Esta acción borrará permanentemente de la base de datos su ficha CRM, su Planilla Pre-Turno de salud y sus turnos sin cobros registrados. No se puede deshacer."
                confirmLabel="Sí, Eliminar Definitivamente"
                cancelLabel="Cancelar"
                variant="danger"
            />

            {/* =================================================================
                MODAL 3: DAR TURNO COMPLETO CON DISPONIBILIDAD REAL EN VIVO
               ================================================================= */}
            <DarTurnoClienteModal
                cliente={clienteAgendar}
                onClose={() => setClienteAgendar(null)}
                servicios={servicios}
                horariosBase={horariosBase}
                config={config}
                nombreNegocio={nombreNegocio}
                onTurnoCreado={() => {
                    router.refresh()
                }}
            />

            {/* Modal de emisión de Gift Card */}
            <GiftCardModal
                isOpen={!!giftCardClient}
                onClose={() => setGiftCardClient(null)}
                isAdmin={true}
                defaultServicio="Servicio de Manicuría a Elección"
                clienteDestino={{
                    nombre: giftCardClient?.nombre,
                    celular: giftCardClient?.celularDisplay
                }}
                config={{ nombre_negocio: nombreNegocio }}
                serviciosCatalogo={servicios}
            />
        </div>
    )
}
