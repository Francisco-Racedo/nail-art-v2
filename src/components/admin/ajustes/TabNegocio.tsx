'use client'

import React, { useMemo, useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import {
    Store,
    Clock,
    Calendar,
    CreditCard,
    ExternalLink,
    CheckCircle2,
    Sparkles,
    ShieldCheck,
    UserPlus,
    Trash2,
    KeyRound,
    Eye,
    EyeOff,
    Plus,
    X,
    Copy,
    Wand2,
    AlertTriangle,
    ChevronDown
} from 'lucide-react'
import { toast } from 'sonner'
import {
    obtenerEstadoAdminsAction,
    guardarAdminCuentaAction,
    revocarAdminCuentaAction,
    obtenerResumenMantenimientoAction,
    limpiarTurnosPorCriterioAction,
    limpiarFichasOcultasAction,
    limpiarGiftCardsPruebaAction,
    reiniciarDatosPruebaAction
} from '@/app/admin/dashboard/ajustes/actions'
import type { AdminAutorizado } from '@/lib/auth-admin'
import { ConfirmBottomSheetModal } from '@/components/ui/BottomSheetModal'
import {
    DIAS_SEMANA_ORDEN,
    HorarioSemanal,
    HORARIOS_ESTANDAR_HABITUALES,
    formatearDuracionLegible,
    generarHorariosDisponibles,
    getHoyArgentina,
    normalizarListaHorarios
} from '@/lib/utils'

interface TabNegocioProps {
    nombreNegocio: string
    setNombreNegocio: (v: string) => void
    whatsappNumero: string
    setWhatsappNumero: (v: string) => void
    intervaloMinutos: number
    setIntervaloMinutos: (v: number) => void
    horaInicio: string
    setHoraInicio: (v: string) => void
    horaFin: string
    setHoraFin: (v: string) => void
    mesesVisibles: number
    setMesesVisibles: (v: number) => void
    minutosAuto: number
    setMinutosAuto: (v: number) => void
    pagosHabilitados: boolean
    setPagosHabilitados: (v: boolean) => void
    horarioSemanal: HorarioSemanal
    setHorarioSemanal: React.Dispatch<React.SetStateAction<HorarioSemanal>>
    guardandoConfig: boolean
    handleSaveConfig: (e: React.FormEvent<HTMLFormElement>) => void
    onConfirmSaveConfig?: () => Promise<void>
}

export default function TabNegocio({
    nombreNegocio,
    setNombreNegocio,
    whatsappNumero,
    setWhatsappNumero,
    intervaloMinutos,
    setIntervaloMinutos,
    horaInicio,
    setHoraInicio,
    horaFin,
    setHoraFin,
    mesesVisibles,
    setMesesVisibles,
    minutosAuto,
    setMinutosAuto,
    pagosHabilitados,
    setPagosHabilitados,
    horarioSemanal,
    setHorarioSemanal,
    guardandoConfig,
    handleSaveConfig,
    onConfirmSaveConfig
}: TabNegocioProps) {
    const router = useRouter()
    // Estado local para agregar horarios personalizados por día y desplegar cada día
    const [nuevoHorarioPorDia, setNuevoHorarioPorDia] = useState<Record<string, string>>({})
    const [diasExpandidos, setDiasExpandidos] = useState<Record<string, boolean>>({})

    const toggleExpandirDia = (dayKey: string) => {
        setDiasExpandidos(prev => ({ ...prev, [dayKey]: !prev[dayKey] }))
    }
    const [conflictosPendientes, setConflictosPendientes] = useState<
        { id: number; nombre: string; fecha: string; horario: string }[]
    >([])
    const [confirmConflictosOpen, setConfirmConflictosOpen] = useState(false)
    // Estado para Gestión de Cuentas Administradoras (EXCLUSIVO SOPORTE TÉCNICO)
    const [esSoporteTecnico, setEsSoporteTecnico] = useState(false)
    const [admins, setAdmins] = useState<AdminAutorizado[]>([])
    const [actualEmail, setActualEmail] = useState<string>('')
    const [adminEmailInput, setAdminEmailInput] = useState('')
    const [adminPasswordInput, setAdminPasswordInput] = useState('')
    const [adminNombreInput, setAdminNombreInput] = useState('')
    const [adminRolInput, setAdminRolInput] = useState<'duena' | 'soporte'>('duena')
    const [showAdminPwd, setShowAdminPwd] = useState(false)
    const [guardandoAdmin, setGuardandoAdmin] = useState(false)
    const [adminToRevoke, setAdminToRevoke] = useState<AdminAutorizado | null>(null)
    const [revocando, setRevocando] = useState(false)

    // Mantenimiento y limpieza segura de base de datos
    const [resumenMant, setResumenMant] = useState<{
        totalReservas: number
        canceladosOAusentes: number
        fichasCRM: number
        fichasOcultas: number
        planillasSalud: number
        giftCardsTotal: number
        giftCardsPendientes: number
        giftCardsDepurables: number
        jornadasEspeciales: number
        fechasNocturno: number
        archivosMedia: number
    } | null>(null)
    const [fechaCorteLimpieza, setFechaCorteLimpieza] = useState(() => getHoyArgentina())
    const [ejecutandoLimpieza, setEjecutandoLimpieza] = useState(false)
    const [modalConfirmLimpieza, setModalConfirmLimpieza] = useState<{
        tipo:
            | 'cancelados_ausentes'
            | 'anteriores_fecha'
            | 'fichas_ocultas'
            | 'gift_cards_prueba'
            | 'reinicio_total'
        titulo: string
        descripcion: string
    } | null>(null)
    const [textoConfirmReset, setTextoConfirmReset] = useState('')
    const [incluirJornadasEnReset, setIncluirJornadasEnReset] = useState(true)

    const recargarResumenMantenimiento = async () => {
        try {
            const res = await obtenerResumenMantenimientoAction()
            if (res?.success && res.resumen) {
                setResumenMant(res.resumen)
            }
        } catch {}
    }

    useEffect(() => {
        obtenerEstadoAdminsAction()
            .then(res => {
                if (res?.success) {
                    setEsSoporteTecnico(!!res.esSoporte)
                    if (res.esSoporte && Array.isArray(res.admins)) {
                        setAdmins(res.admins)
                        setActualEmail(res.actualEmail || '')
                    }
                }
            })
            .catch(() => {})
        recargarResumenMantenimiento()
    }, [])

    const handleGuardarCuentaAdmin = async () => {
        if (!adminEmailInput.trim()) {
            toast.error('Ingresá el email de la cuenta administradora.')
            return
        }
        setGuardandoAdmin(true)
        const toastId = toast.loading('Configurando acceso administrativo en Supabase...')
        try {
            const res = await guardarAdminCuentaAction({
                email: adminEmailInput,
                password: adminPasswordInput,
                rol: adminRolInput,
                nombre: adminNombreInput
            })
            if (res.error) {
                toast.error(res.error, { id: toastId })
            } else {
                toast.success(
                    res.mensaje || 'Cuenta administradora configurada con éxito',
                    { id: toastId }
                )
                if (Array.isArray(res.admins)) {
                    setAdmins(res.admins)
                }
                setAdminEmailInput('')
                setAdminPasswordInput('')
                setAdminNombreInput('')
            }
        } catch {
            toast.error('Error al configurar la cuenta administradora', {
                id: toastId
            })
        } finally {
            setGuardandoAdmin(false)
        }
    }

    const handleConfirmarRevocar = async () => {
        if (!adminToRevoke) return
        setRevocando(true)
        const toastId = toast.loading(`Revocando acceso de ${adminToRevoke.email}...`)
        try {
            const res = await revocarAdminCuentaAction(adminToRevoke.email)
            if (res.error) {
                toast.error(res.error, { id: toastId })
            } else {
                toast.success(`Acceso revocado para ${adminToRevoke.email}`, {
                    id: toastId
                })
                if (Array.isArray(res.admins)) {
                    setAdmins(res.admins)
                }
            }
        } catch {
            toast.error('Error al revocar el acceso', { id: toastId })
        } finally {
            setRevocando(false)
            setAdminToRevoke(null)
        }
    }

    // Cálculo en vivo de turnos generados según apertura, cierre y duración
    const turnosEstimados = useMemo(
        () => generarHorariosDisponibles(horaInicio || '08:30', horaFin || '20:00', intervaloMinutos),
        [horaInicio, horaFin, intervaloMinutos]
    )

    const toggleDiaAbierto = (dayKey: string) => {
        setHorarioSemanal(prev => {
            const actual = prev[dayKey] || { abierto: false, horarios: [] }
            const nuevoAbierto = !actual.abierto
            const horariosFallback =
                actual.horarios.length > 0
                    ? actual.horarios
                    : turnosEstimados.length > 0
                      ? [...turnosEstimados]
                      : [...HORARIOS_ESTANDAR_HABITUALES]
            return {
                ...prev,
                [dayKey]: {
                    abierto: nuevoAbierto,
                    horarios: nuevoAbierto ? horariosFallback : actual.horarios
                }
            }
        })
    }

    const quitarHorarioDeDia = (dayKey: string, hora: string) => {
        setHorarioSemanal(prev => {
            const actual = prev[dayKey] || { abierto: true, horarios: [] }
            const restantes = actual.horarios.filter(h => h !== hora)
            return {
                ...prev,
                [dayKey]: {
                    abierto: restantes.length > 0 ? actual.abierto : false,
                    horarios: restantes
                }
            }
        })
    }

    const agregarHorarioADia = (dayKey: string) => {
        const raw = (nuevoHorarioPorDia[dayKey] || '').trim().substring(0, 5)
        if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(raw)) {
            toast.error('Ingresá una hora válida (formato HH:MM).')
            return
        }
        setHorarioSemanal(prev => {
            const actual = prev[dayKey] || { abierto: true, horarios: [] }
            const nuevos = normalizarListaHorarios([...actual.horarios, raw])
            return {
                ...prev,
                [dayKey]: {
                    abierto: true,
                    horarios: nuevos
                }
            }
        })
        setNuevoHorarioPorDia(prev => ({ ...prev, [dayKey]: '' }))
    }

    const aplicarFranjaADia = (dayKey: string) => {
        if (turnosEstimados.length === 0) {
            toast.error('Revisá la hora de apertura, cierre y duración antes de generar turnos.')
            return
        }
        setHorarioSemanal(prev => ({
            ...prev,
            [dayKey]: {
                abierto: true,
                horarios: [...turnosEstimados]
            }
        }))
        toast.success(`Franja aplicada (${turnosEstimados.length} turnos) · Recordá tocar Guardar Ajustes`)
    }

    const aplicarFranjaATodosAbiertos = () => {
        if (turnosEstimados.length === 0) {
            toast.error('Revisá la hora de apertura, cierre y duración antes de generar turnos.')
            return
        }
        setHorarioSemanal(prev => {
            const next: HorarioSemanal = { ...prev }
            for (const d of DIAS_SEMANA_ORDEN) {
                if (next[d.key]?.abierto) {
                    next[d.key] = { abierto: true, horarios: [...turnosEstimados] }
                }
            }
            return next
        })
        toast.success(`Franja de ${turnosEstimados.length} turnos aplicada a días abiertos · Recordá tocar Guardar Ajustes`)
    }

    const copiarHorariosDeDia = (sourceKey: string, incluirDomingo: boolean) => {
        const origen = horarioSemanal[sourceKey]
        if (!origen) return
        setHorarioSemanal(prev => {
            const next: HorarioSemanal = { ...prev }
            for (const d of DIAS_SEMANA_ORDEN) {
                if (!incluirDomingo && d.key === '0') continue
                next[d.key] = {
                    abierto: origen.abierto && origen.horarios.length > 0,
                    horarios: [...origen.horarios]
                }
            }
            return next
        })
        toast.success(
            incluirDomingo
                ? 'Horarios copiados a toda la semana · Recordá tocar Guardar Ajustes'
                : 'Horarios copiados de Lunes a Sábado · Recordá tocar Guardar Ajustes'
        )
    }

    const onSubmitConVerificacion = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault()
        const hayAlgunDiaAbierto = Object.values(horarioSemanal).some(
            d => d?.abierto && Array.isArray(d?.horarios) && d.horarios.length > 0
        )
        if (!hayAlgunDiaAbierto) {
            toast.error(
                'Todos los días de la semana están cerrados o sin horarios. Habilitá al menos un día antes de guardar.'
            )
            return
        }
        // Verificar si hay turnos futuros que quedarían fuera del nuevo horario semanal
        try {
            const hoyStr = getHoyArgentina()
            const res = await fetch(`/api/reservas?desde=${encodeURIComponent(hoyStr)}`, {
                cache: 'no-store'
            })
            if (res.ok) {
                const data = await res.json()
                const afectados: { id: number; nombre: string; fecha: string; horario: string }[] = []
                for (const r of data?.reservas || []) {
                    if (!r.fecha || r.fecha < hoyStr) continue
                    const ef = r.estadoEfectivo || r.estado
                    if (ef === 'cancelado' || ef === 'rechazado' || ef === 'ausente' || ef === 'completado') continue
                    const [y, m, d] = r.fecha.split('-').map(Number)
                    const dayKey = String(new Date(y, m - 1, d).getDay())
                    const hClean = (r.horario || '').substring(0, 5)
                    const cfgDia = horarioSemanal[dayKey]
                    if (!cfgDia?.abierto || !cfgDia.horarios.includes(hClean)) {
                        afectados.push({
                            id: r.id,
                            nombre: r.nombre || 'Clienta',
                            fecha: r.fecha,
                            horario: hClean
                        })
                    }
                }
                if (afectados.length > 0) {
                    setConflictosPendientes(afectados)
                    setConfirmConflictosOpen(true)
                    return
                }
            }
        } catch {}

        if (onConfirmSaveConfig) {
            await onConfirmSaveConfig()
        } else {
            handleSaveConfig(e)
        }
    }

    const isValidWpp = /^\d{10,15}$/.test(whatsappNumero.trim())
    const wppLink = isValidWpp ? `https://wa.me/${whatsappNumero.trim()}` : null

    return (
        <div className="space-y-6 animate-in fade-in">
            <form onSubmit={onSubmitConVerificacion} className="space-y-6">
                {/* 1. Identidad de Marca y WhatsApp */}
                <div className="bg-white border border-stone-200/90 rounded-3xl p-6 sm:p-8 shadow-xs">
                    <div className="flex items-center gap-3 mb-6 pb-4 border-b border-stone-100">
                        <div className="w-10 h-10 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600">
                            <Store className="w-5 h-5" />
                        </div>
                        <div>
                            <h3 className="text-base font-black text-stone-900">
                                Identidad del Salón y Contacto
                            </h3>
                            <p className="text-xs text-stone-500">
                                Configuración del nombre visible en el sitio y el canal directo de reservas.
                            </p>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                        <div>
                            <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1.5">
                                Nombre del Negocio (Firma Oficial) *
                            </label>
                            <input
                                type="text"
                                required
                                value={nombreNegocio}
                                onChange={e => setNombreNegocio(e.target.value)}
                                maxLength={80}
                                placeholder="Ej: Pintaditas Nails"
                                className="w-full bg-stone-50/80 hover:bg-white focus:bg-white border border-stone-200 focus:border-rose-400 focus:ring-2 focus:ring-rose-200 rounded-xl p-3 text-stone-900 text-sm font-semibold transition"
                            />
                            <p className="text-[11px] text-stone-500 mt-1">
                                Aparece en la barra de navegación superior, pie de página y títulos.
                            </p>
                        </div>

                        <div>
                            <div className="flex items-center justify-between mb-1.5">
                                <label className="text-xs font-bold text-stone-700 uppercase tracking-wider">
                                    Número WhatsApp de Atención *
                                </label>
                                {wppLink && (
                                    <a
                                        href={wppLink}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-[11px] font-bold text-emerald-600 hover:text-emerald-700 flex items-center gap-1"
                                    >
                                        Probar Enlace <ExternalLink className="w-3 h-3" />
                                    </a>
                                )}
                            </div>
                            <div className="relative">
                                <input
                                    type="text"
                                    required
                                    value={whatsappNumero}
                                    onChange={e =>
                                        setWhatsappNumero(e.target.value.replace(/\D/g, ''))
                                    }
                                    placeholder="Ej: 5493814556677 (código de país + área + número sin + ni espacios)"
                                    className={`w-full bg-stone-50/80 hover:bg-white focus:bg-white border rounded-xl p-3 text-stone-900 text-sm font-semibold transition ${
                                        isValidWpp
                                            ? 'border-stone-200 focus:border-emerald-400 focus:ring-emerald-200'
                                            : 'border-rose-300'
                                    }`}
                                />
                            </div>
                            <p className="text-[11px] text-stone-500 mt-1">
                                De 10 a 15 dígitos. Se usa para botones de WhatsApp, avisos de reprogramación y contacto directo.
                            </p>
                        </div>
                    </div>
                </div>

                {/* 2. Horarios Habituales, Días de Atención y Capacidad Operativa */}
                <div className="bg-white border border-stone-200/90 rounded-3xl p-6 sm:p-8 shadow-xs space-y-6">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-stone-100">
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 shrink-0">
                                <Clock className="w-5 h-5" />
                            </div>
                            <div>
                                <h3 className="text-base font-black text-stone-900">
                                    Horarios de Atención & Turnos
                                </h3>
                                <p className="text-xs text-stone-500">
                                    Activá o desactivá cada día de la semana, editá los horarios habilitados y definí la duración de cada turno.
                                </p>
                            </div>
                        </div>
                        <span className="text-[11px] uppercase font-black px-3 py-1.5 rounded-full bg-amber-100 text-amber-900 border border-amber-200 shrink-0 self-start sm:self-auto">
                            Turnos de {formatearDuracionLegible(intervaloMinutos)}
                        </span>
                    </div>

                    {/* Franja general y Generador Rápido */}
                    <div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
                            <div>
                                <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1.5">
                                    Hora de Apertura
                                </label>
                                <input
                                    type="time"
                                    value={horaInicio}
                                    onChange={e => setHoraInicio(e.target.value)}
                                    className="w-full bg-stone-50/80 hover:bg-white focus:bg-white border border-stone-200 focus:border-rose-400 focus:ring-2 focus:ring-rose-200 rounded-xl p-3 text-stone-900 text-sm font-semibold transition"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1.5">
                                    Hora de Cierre
                                </label>
                                <input
                                    type="time"
                                    value={horaFin}
                                    onChange={e => setHoraFin(e.target.value)}
                                    className="w-full bg-stone-50/80 hover:bg-white focus:bg-white border border-stone-200 focus:border-rose-400 focus:ring-2 focus:ring-rose-200 rounded-xl p-3 text-stone-900 text-sm font-semibold transition"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1.5">
                                    Duración por Turno (Minutos)
                                </label>
                                <input
                                    type="number"
                                    min={15}
                                    max={240}
                                    step={15}
                                    value={intervaloMinutos}
                                    onChange={e => setIntervaloMinutos(Number(e.target.value))}
                                    className="w-full bg-stone-50/80 hover:bg-white focus:bg-white border border-stone-200 focus:border-rose-400 focus:ring-2 focus:ring-rose-200 rounded-xl p-3 text-stone-900 text-sm font-semibold transition"
                                />
                            </div>
                        </div>

                        {/* Tarjeta de generador rápido según franja y duración */}
                        <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="flex items-start gap-2.5">
                                <Sparkles className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                                <div>
                                    <span className="text-xs font-bold text-stone-800 block">
                                        Generador rápido: {turnosEstimados.length} turnos ({horaInicio} a {horaFin} hs cada {intervaloMinutos} min)
                                    </span>
                                    <span className="text-[11px] text-stone-600">
                                        {turnosEstimados.length > 0
                                            ? `${turnosEstimados.join(', ')} hs`
                                            : 'Ajustá apertura y cierre para calcular bloques.'}
                                    </span>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={aplicarFranjaATodosAbiertos}
                                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-black shadow-2xs transition shrink-0 cursor-pointer"
                            >
                                <Wand2 className="w-3.5 h-3.5" />
                                Aplicar franja a días abiertos
                            </button>
                        </div>
                    </div>

                    {/* Editor Día por Día (Lunes a Domingo) en formato desplegable */}
                    <div className="space-y-3 pt-2 border-t border-stone-100">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <h4 className="text-xs font-black uppercase tracking-wider text-stone-800">
                                    Días de Atención y Horarios por Día (Lunes a Domingo)
                                </h4>
                                <p className="text-[11px] text-stone-500">
                                    Tocá cualquier día para desplegar y editar sus horarios. Para feriados o fechas puntuales, usá &ldquo;Configurar Horarios del Día&rdquo; en Agenda.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => {
                                    const algunoAbierto = DIAS_SEMANA_ORDEN.some(
                                        d => diasExpandidos[d.key]
                                    )
                                    if (algunoAbierto) {
                                        setDiasExpandidos({})
                                    } else {
                                        const todos: Record<string, boolean> = {}
                                        DIAS_SEMANA_ORDEN.forEach(d => {
                                            todos[d.key] = true
                                        })
                                        setDiasExpandidos(todos)
                                    }
                                }}
                                className="text-[11px] font-bold px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 border border-stone-200 transition cursor-pointer shrink-0"
                            >
                                {DIAS_SEMANA_ORDEN.some(d => diasExpandidos[d.key])
                                    ? 'Contraer todos'
                                    : 'Desplegar todos'}
                            </button>
                        </div>

                        <div className="grid grid-cols-1 gap-2">
                            {DIAS_SEMANA_ORDEN.map(dia => {
                                const cfgDia = horarioSemanal[dia.key] || {
                                    abierto: false,
                                    horarios: []
                                }
                                const esAbierto = cfgDia.abierto && cfgDia.horarios.length > 0
                                const esDomingo = dia.key === '0'
                                const expandido = !!diasExpandidos[dia.key]

                                return (
                                    <div
                                        key={dia.key}
                                        className={`rounded-2xl border transition overflow-hidden ${
                                            esAbierto
                                                ? 'bg-white border-stone-200/90 shadow-2xs'
                                                : 'bg-stone-50/80 border-stone-200/60'
                                        }`}
                                    >
                                        {/* Cabecera clickeable del desplegable */}
                                        <div
                                            role="button"
                                            tabIndex={0}
                                            onClick={() => toggleExpandirDia(dia.key)}
                                            onKeyDown={e => {
                                                if (e.key === 'Enter' || e.key === ' ') {
                                                    e.preventDefault()
                                                    toggleExpandirDia(dia.key)
                                                }
                                            }}
                                            className="px-4 py-3 flex items-center justify-between gap-2 cursor-pointer hover:bg-stone-50/70 transition select-none"
                                        >
                                            <div className="flex flex-wrap items-center gap-2 min-w-0">
                                                <button
                                                    type="button"
                                                    onClick={e => {
                                                        e.stopPropagation()
                                                        toggleDiaAbierto(dia.key)
                                                    }}
                                                    className={`px-3 py-1 rounded-xl text-xs font-black transition cursor-pointer shrink-0 ${
                                                        esAbierto
                                                            ? 'bg-emerald-500 hover:bg-emerald-600 text-white shadow-2xs'
                                                            : 'bg-stone-200 hover:bg-stone-300 text-stone-700'
                                                    }`}
                                                >
                                                    {esAbierto ? '✓ Abierto' : 'Cerrado'}
                                                </button>
                                                <span className="text-sm font-black text-stone-900">
                                                    {dia.label}
                                                </span>
                                                <span
                                                    className={`text-[11px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                                                        esAbierto
                                                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                                            : 'bg-stone-100 text-stone-500 border border-stone-200'
                                                    }`}
                                                >
                                                    {esAbierto
                                                        ? `${cfgDia.horarios.length} ${
                                                              cfgDia.horarios.length === 1
                                                                  ? 'turno'
                                                                  : 'turnos'
                                                          }`
                                                        : esDomingo
                                                          ? 'Cerrado por defecto'
                                                          : 'Sin atención'}
                                                </span>
                                                {esAbierto && !expandido && (
                                                    <span className="text-[11px] font-medium text-stone-500 truncate hidden sm:inline">
                                                        • {cfgDia.horarios.join(', ')} hs
                                                    </span>
                                                )}
                                            </div>

                                            <div className="flex items-center gap-2 shrink-0">
                                                <span className="text-[11px] font-semibold text-stone-400 hidden sm:inline">
                                                    {expandido ? 'Ocultar' : 'Editar'}
                                                </span>
                                                <ChevronDown
                                                    className={`w-4 h-4 text-stone-500 transition-transform duration-200 ${
                                                        expandido ? 'rotate-180 text-rose-600' : ''
                                                    }`}
                                                />
                                            </div>
                                        </div>

                                        {/* Contenido desplegable */}
                                        {expandido && (
                                            <div className="px-4 pb-4 pt-3 border-t border-stone-100 space-y-3 bg-stone-50/40">
                                                {esAbierto ? (
                                                    <>
                                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                                            <span className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
                                                                Horarios habilitados para {dia.label}:
                                                            </span>
                                                            <div className="flex flex-wrap items-center gap-1.5">
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        aplicarFranjaADia(dia.key)
                                                                    }
                                                                    className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 transition cursor-pointer"
                                                                    title="Reemplazar por los turnos calculados con Apertura/Cierre/Duración"
                                                                >
                                                                    Aplicar franja
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        copiarHorariosDeDia(
                                                                            dia.key,
                                                                            false
                                                                        )
                                                                    }
                                                                    className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-white hover:bg-stone-100 text-stone-700 border border-stone-200 inline-flex items-center gap-1 transition cursor-pointer"
                                                                >
                                                                    <Copy className="w-3 h-3" />{' '}
                                                                    Copiar Lun–Sáb
                                                                </button>
                                                            </div>
                                                        </div>

                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            {cfgDia.horarios.map(h => (
                                                                <span
                                                                    key={h}
                                                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold bg-rose-50 text-rose-900 border border-rose-200"
                                                                >
                                                                    <span>{h} hs</span>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() =>
                                                                            quitarHorarioDeDia(
                                                                                dia.key,
                                                                                h
                                                                            )
                                                                        }
                                                                        title={`Quitar ${h} hs`}
                                                                        className="hover:bg-rose-200/70 rounded-full p-0.5 text-rose-600 transition cursor-pointer"
                                                                    >
                                                                        <X className="w-3 h-3" />
                                                                    </button>
                                                                </span>
                                                            ))}
                                                        </div>

                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <input
                                                                type="time"
                                                                value={
                                                                    nuevoHorarioPorDia[dia.key] ||
                                                                    ''
                                                                }
                                                                onChange={e =>
                                                                    setNuevoHorarioPorDia(prev => ({
                                                                        ...prev,
                                                                        [dia.key]: e.target.value
                                                                    }))
                                                                }
                                                                className="bg-white border border-stone-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-stone-800 focus:outline-none focus:border-rose-400"
                                                            />
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    agregarHorarioADia(dia.key)
                                                                }
                                                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-black text-white text-xs font-bold transition cursor-pointer"
                                                            >
                                                                <Plus className="w-3.5 h-3.5" />
                                                                Agregar horario
                                                            </button>
                                                        </div>
                                                    </>
                                                ) : (
                                                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500">
                                                        <span>
                                                            Este día está cerrado. Tocá{' '}
                                                            <strong>Cerrado</strong> o agregá un
                                                            horario para habilitarlo.
                                                        </span>
                                                        <div className="flex items-center gap-2">
                                                            <input
                                                                type="time"
                                                                value={
                                                                    nuevoHorarioPorDia[dia.key] ||
                                                                    ''
                                                                }
                                                                onChange={e =>
                                                                    setNuevoHorarioPorDia(prev => ({
                                                                        ...prev,
                                                                        [dia.key]: e.target.value
                                                                    }))
                                                                }
                                                                className="bg-white border border-stone-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-stone-800"
                                                            />
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    agregarHorarioADia(dia.key)
                                                                }
                                                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-black text-white text-xs font-bold transition cursor-pointer"
                                                            >
                                                                <Plus className="w-3.5 h-3.5" />
                                                                Habilitar con horario
                                                            </button>
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                )
                            })}
                        </div>
                    </div>
                </div>

                {/* 3. Calendario del Cliente y Cobros Online */}
                <div className="bg-white border border-stone-200/90 rounded-3xl p-6 sm:p-8 shadow-xs">
                    <div className="flex items-center gap-3 mb-6 pb-4 border-b border-stone-100">
                        <div className="w-10 h-10 rounded-2xl bg-indigo-50 border border-indigo-200 flex items-center justify-center text-indigo-600">
                            <Calendar className="w-5 h-5" />
                        </div>
                        <div>
                            <h3 className="text-base font-black text-stone-900">
                                Calendario Público & Políticas de Pago
                            </h3>
                            <p className="text-xs text-stone-500">
                                Configuración de visibilidad futura y reglas de confirmación de turnos.
                            </p>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mb-5">
                        <div>
                            <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1.5">
                                Meses Visibles en la Página del Cliente
                            </label>
                            <select
                                value={mesesVisibles}
                                onChange={e => setMesesVisibles(Number(e.target.value))}
                                className="w-full bg-stone-50/80 hover:bg-white focus:bg-white border border-stone-200 focus:border-rose-400 focus:ring-2 focus:ring-rose-200 rounded-xl p-3 text-stone-900 text-sm font-semibold transition"
                            >
                                <option value={1}>1 mes (solo el mes actual en curso)</option>
                                <option value={2}>2 meses (mes actual + próximo mes)</option>
                                <option value={3}>3 meses (recomendado: 90 días hacia adelante)</option>
                                <option value={4}>4 meses</option>
                                <option value={6}>6 meses</option>
                                <option value={12}>12 meses (año calendario completo)</option>
                            </select>
                            <p className="text-[11px] text-stone-500 mt-1">
                                Controla cuántos meses hacia adelante pueden explorar y agendar las clientas en el sitio web.
                            </p>
                        </div>

                        <div>
                            <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1.5">
                                Ventana de Auto-Confirmación (Minutos)
                            </label>
                            <input
                                type="number"
                                min={0}
                                max={120}
                                value={minutosAuto}
                                onChange={e => setMinutosAuto(Number(e.target.value))}
                                className="w-full bg-stone-50/80 hover:bg-white focus:bg-white border border-stone-200 focus:border-rose-400 focus:ring-2 focus:ring-rose-200 rounded-xl p-3 text-stone-900 text-sm font-semibold transition"
                            />
                            <p className="text-[11px] text-stone-500 mt-1">
                                {minutosAuto === 0
                                    ? 'Auto-confirmación inmediata (0 min): las reservas pendientes se confirman al instante.'
                                    : `Si una clienta no abona la seña en ${minutosAuto} min, el turno pendiente se autoconfirma provisionalmente para no trabar la agenda.`}
                            </p>
                        </div>
                    </div>

                    {/* Switch de Pagos Online */}
                    <label className="flex items-center justify-between gap-4 p-4 rounded-2xl bg-stone-50/80 border border-stone-200 cursor-pointer hover:bg-stone-50 transition">
                        <div className="flex items-center gap-3">
                            <CreditCard className="w-5 h-5 text-indigo-600 shrink-0" />
                            <div>
                                <span className="block text-sm font-bold text-stone-900">
                                    Cobro Online de Seña (Mercado Pago)
                                </span>
                                <span className="block text-xs text-stone-500 mt-0.5">
                                    Cuando está deshabilitado, las reservas se confirman directamente sin exigir pago previo con tarjeta.
                                </span>
                            </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                            <span
                                className={`text-[10px] font-black uppercase px-2.5 py-1 rounded-full ${
                                    pagosHabilitados
                                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                        : 'bg-stone-200 text-stone-600'
                                }`}
                            >
                                {pagosHabilitados ? 'Cobro Activo' : 'Sin Seña Previa'}
                            </span>
                            <input
                                type="checkbox"
                                checked={pagosHabilitados}
                                onChange={e => setPagosHabilitados(e.target.checked)}
                                className="w-5 h-5 accent-rose-500 rounded"
                            />
                        </div>
                    </label>
                </div>

                {/* Botón de guardado principal */}
                <div className="flex items-center justify-end gap-3">
                    <button
                        type="submit"
                        disabled={guardandoConfig}
                        className="bg-stone-900 hover:bg-stone-800 text-white font-black text-sm px-8 py-3.5 rounded-2xl shadow-md transition disabled:opacity-50 flex items-center gap-2 cursor-pointer"
                    >
                        {guardandoConfig ? (
                            <>
                                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                Guardando Ajustes...
                            </>
                        ) : (
                            <>
                                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                                Guardar Ajustes del Negocio
                            </>
                        )}
                    </button>
                </div>
            </form>

            {/* 4. Gestión de Accesos Administrativos — VISIBLE ÚNICAMENTE PARA SOPORTE TÉCNICO */}
            {esSoporteTecnico && (
            <>
            <div className="bg-white border border-stone-200/90 rounded-3xl p-6 sm:p-8 shadow-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6 pb-4 border-b border-stone-100">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600">
                            <ShieldCheck className="w-5 h-5" />
                        </div>
                        <div>
                            <div className="flex flex-wrap items-center gap-2">
                                <h3 className="text-base font-black text-stone-900">
                                    Accesos al Panel (Dueña &amp; Soporte Técnico)
                                </h3>
                                <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 border border-indigo-200">
                                    🛠️ Vista Exclusiva Soporte Técnico
                                </span>
                            </div>
                            <p className="text-xs text-stone-500">
                                Esta sección solo es visible desde tu cuenta de Soporte Técnico. La dueña solo verá los ajustes normales del negocio.
                            </p>
                        </div>
                    </div>

                    {actualEmail && (
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 self-start sm:self-auto">
                            <span className="w-2 h-2 rounded-full bg-emerald-500" />
                            En sesión: {actualEmail}
                        </span>
                    )}
                </div>

                {/* Lista de administradores activos */}
                <div className="space-y-2.5 mb-6">
                    <p className="text-[11px] font-black uppercase tracking-wider text-stone-500">
                        Cuentas Administradoras Autorizadas ({admins.length}):
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {admins.map(a => {
                            const esSesionActual = a.email === actualEmail
                            return (
                                <div
                                    key={a.email}
                                    className={`p-4 rounded-2xl border flex items-center justify-between gap-3 ${
                                        esSesionActual
                                            ? 'bg-emerald-50/40 border-emerald-300'
                                            : 'bg-stone-50/80 border-stone-200/90'
                                    }`}
                                >
                                    <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-1.5 mb-1">
                                            <span
                                                className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full border ${
                                                    a.rol === 'duena'
                                                        ? 'bg-rose-100 text-rose-800 border-rose-200'
                                                        : 'bg-indigo-100 text-indigo-800 border-indigo-200'
                                                }`}
                                            >
                                                {a.rol === 'duena'
                                                    ? '👑 Dueña del Salón'
                                                    : '🛠️ Soporte Técnico'}
                                            </span>
                                            {esSesionActual && (
                                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-600 text-white">
                                                    Sesión actual
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-sm font-black text-stone-900 truncate">
                                            {a.nombre}
                                        </p>
                                        <p className="text-xs font-medium text-stone-600 truncate">
                                            {a.email}
                                        </p>
                                    </div>

                                    <div className="flex items-center gap-1.5 shrink-0">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setAdminEmailInput(a.email)
                                                setAdminNombreInput(a.nombre)
                                                setAdminRolInput(a.rol)
                                                setAdminPasswordInput('')
                                            }}
                                            title="Cambiar contraseña o editar rol"
                                            className="p-2 rounded-xl bg-white hover:bg-stone-100 text-stone-600 border border-stone-200 transition cursor-pointer"
                                        >
                                            <KeyRound className="w-4 h-4" />
                                        </button>
                                        {!esSesionActual && (
                                            <button
                                                type="button"
                                                onClick={() => setAdminToRevoke(a)}
                                                title="Revocar acceso al panel"
                                                className="p-2 rounded-xl bg-white hover:bg-red-50 text-red-500 border border-stone-200 hover:border-red-200 transition cursor-pointer"
                                            >
                                                <Trash2 className="w-4 h-4" />
                                            </button>
                                        )}
                                    </div>
                                </div>
                            )
                        })}
                    </div>
                </div>

                {/* Formulario para Dar de Alta a la Dueña o Actualizar Contraseña */}
                <div className="bg-stone-50/90 border border-stone-200/90 rounded-2xl p-4 sm:p-5">
                    <p className="text-xs font-black text-stone-800 uppercase tracking-wider mb-3 flex items-center gap-2">
                        <UserPlus className="w-4 h-4 text-rose-500" />
                        Dar de Alta o Actualizar Cuenta (Dueña / Soporte Técnico)
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-3">
                        <div>
                            <label className="block text-[11px] font-bold text-stone-600 uppercase mb-1">
                                Rol en el Sistema
                            </label>
                            <select
                                value={adminRolInput}
                                onChange={e =>
                                    setAdminRolInput(e.target.value as 'duena' | 'soporte')
                                }
                                className="w-full bg-white border border-stone-200 rounded-xl px-3 py-2.5 text-xs font-bold text-stone-800"
                            >
                                <option value="duena">👑 Dueña del Salón</option>
                                <option value="soporte">🛠️ Soporte Técnico</option>
                            </select>
                        </div>

                        <div>
                            <label className="block text-[11px] font-bold text-stone-600 uppercase mb-1">
                                Nombre / Identificador
                            </label>
                            <input
                                type="text"
                                value={adminNombreInput}
                                onChange={e => setAdminNombreInput(e.target.value)}
                                placeholder="Ej: Mili Tripolone (Dueña)"
                                className="w-full bg-white border border-stone-200 rounded-xl px-3 py-2.5 text-xs font-semibold text-stone-800"
                            />
                        </div>

                        <div>
                            <label className="block text-[11px] font-bold text-stone-600 uppercase mb-1">
                                Email de Acceso *
                            </label>
                            <input
                                type="email"
                                value={adminEmailInput}
                                onChange={e => setAdminEmailInput(e.target.value)}
                                placeholder="duena@gmail.com"
                                className="w-full bg-white border border-stone-200 rounded-xl px-3 py-2.5 text-xs font-semibold text-stone-800"
                            />
                        </div>

                        <div>
                            <label className="block text-[11px] font-bold text-stone-600 uppercase mb-1">
                                Contraseña (mín. 12 caract.)
                            </label>
                            <div className="relative">
                                <input
                                    type={showAdminPwd ? 'text' : 'password'}
                                    value={adminPasswordInput}
                                    onChange={e => setAdminPasswordInput(e.target.value)}
                                    placeholder="Mín. 12 caracteres (vacío = mantener)"
                                    className="w-full bg-white border border-stone-200 rounded-xl pl-3 pr-9 py-2.5 text-xs font-semibold text-stone-800"
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowAdminPwd(v => !v)}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700"
                                >
                                    {showAdminPwd ? (
                                        <EyeOff className="w-3.5 h-3.5" />
                                    ) : (
                                        <Eye className="w-3.5 h-3.5" />
                                    )}
                                </button>
                            </div>
                        </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                        <p className="text-[11px] text-stone-500">
                            Si el correo no existe aún en Supabase, el sistema creará la cuenta automáticamente con la contraseña indicada.
                        </p>
                        <button
                            type="button"
                            disabled={guardandoAdmin}
                            onClick={handleGuardarCuentaAdmin}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black px-5 py-2.5 rounded-xl shadow-sm transition disabled:opacity-50 shrink-0 cursor-pointer"
                        >
                            {guardandoAdmin
                                ? 'Configurando...'
                                : 'Habilitar / Actualizar Cuenta Admin'}
                        </button>
                    </div>
                </div>
            </div>

            <ConfirmBottomSheetModal
                isOpen={!!adminToRevoke}
                onClose={() => !revocando && setAdminToRevoke(null)}
                onConfirm={handleConfirmarRevocar}
                loading={revocando}
                title={`¿Revocar acceso a ${adminToRevoke?.email || ''}?`}
                description="Esta cuenta dejará de estar en la lista blanca y ya no podrá ingresar al Panel de Administración."
                confirmLabel="Sí, Revocar Acceso"
                cancelLabel="Cancelar"
                variant="danger"
            />
            </>
            )}
            <ConfirmBottomSheetModal
                isOpen={confirmConflictosOpen}
                onClose={() => {
                    setConfirmConflictosOpen(false)
                }}
                onConfirm={() => {
                    setConfirmConflictosOpen(false)
                    if (onConfirmSaveConfig) {
                        onConfirmSaveConfig()
                    }
                }}
                title={`Hay ${conflictosPendientes.length} turno(s) ya agendados fuera del nuevo horario`}
                description={
                    `Estos turnos NO se borrarán ni se ocultarán de la Agenda (seguirán visibles para atender o reprogramar): ` +
                    conflictosPendientes
                        .slice(0, 4)
                        .map(
                            c =>
                                `${c.nombre} (${c.fecha.split('-').reverse().join('/')} ${c.horario} hs)`
                        )
                        .join(', ') +
                    (conflictosPendientes.length > 4
                        ? ` y ${conflictosPendientes.length - 4} más.`
                        : '.')
                }
                confirmLabel="Guardar de todas formas"
                cancelLabel="Revisar horarios"
                variant="warning"
            />

            {/* ZONA DE MANTENIMIENTO Y LIMPIEZA SEGURA DE DATOS */}
            <div className="bg-white border border-stone-200/90 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
                <div className="flex flex-col gap-3 border-b border-stone-100 pb-4">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div>
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-rose-600 mb-1">
                                <Trash2 className="w-3.5 h-3.5" /> Mantenimiento y Depuración
                            </span>
                            <h3 className="text-lg font-black text-stone-900">
                                Limpieza Segura de Datos y Turnos
                            </h3>
                            <p className="text-xs text-stone-500 mt-0.5">
                                Depurá registros parciales o vaciá por completo los datos de prueba
                                sin afectar servicios, precios, horarios base, diseño CMS, plantillas
                                WhatsApp, galería ni cuentas admin.
                            </p>
                        </div>
                        <button
                            type="button"
                            disabled={ejecutandoLimpieza}
                            onClick={recargarResumenMantenimiento}
                            className="self-start text-[11px] font-bold px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 transition cursor-pointer shrink-0"
                        >
                            ↻ Actualizar conteos
                        </button>
                    </div>

                    {resumenMant && (
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                            <span className="px-2.5 py-1 rounded-xl bg-stone-100 text-stone-800 border border-stone-200">
                                Turnos: {resumenMant.totalReservas}
                            </span>
                            <span className="px-2.5 py-1 rounded-xl bg-amber-50 text-amber-800 border border-amber-200">
                                Cancel./Aus.: {resumenMant.canceladosOAusentes}
                            </span>
                            <span className="px-2.5 py-1 rounded-xl bg-sky-50 text-sky-800 border border-sky-200">
                                Fichas CRM: {resumenMant.fichasCRM}
                            </span>
                            <span className="px-2.5 py-1 rounded-xl bg-rose-50 text-rose-700 border border-rose-200">
                                Planillas Salud: {resumenMant.planillasSalud}
                            </span>
                            <span className="px-2.5 py-1 rounded-xl bg-pink-50 text-pink-700 border border-pink-200">
                                Gift Cards: {resumenMant.giftCardsTotal}
                                {resumenMant.giftCardsPendientes > 0
                                    ? ` (${resumenMant.giftCardsPendientes} pend.)`
                                    : ''}
                            </span>
                            <span className="px-2.5 py-1 rounded-xl bg-orange-50 text-orange-800 border border-orange-200">
                                Jornadas Esp.:{' '}
                                {resumenMant.jornadasEspeciales + resumenMant.fechasNocturno}
                            </span>
                            <span
                                title="Los archivos de Galería y Reels nunca se borran desde esta sección"
                                className="px-2.5 py-1 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 inline-flex items-center gap-1"
                            >
                                <ShieldCheck className="w-3 h-3" />
                                Galería/Reels: {resumenMant.archivosMedia} (conservado)
                            </span>
                        </div>
                    )}
                </div>

                <div
                    className={`grid grid-cols-1 sm:grid-cols-2 ${
                        esSoporteTecnico ? 'lg:grid-cols-4' : 'lg:grid-cols-3'
                    } gap-4`}
                >
                    {/* 1. Cancelados y ausentes */}
                    <div className="rounded-2xl border border-stone-200 bg-stone-50/70 p-4 flex flex-col justify-between gap-3">
                        <div>
                            <h4 className="text-xs font-black text-stone-900 uppercase tracking-wider">
                                1. Turnos Cancelados / Ausentes
                            </h4>
                            <p className="text-[11px] text-stone-500 mt-1 leading-relaxed">
                                Borra únicamente turnos en estado cancelado o ausente sin cobros
                                registrados. No modifica ingresos reales ni fichas activas.
                            </p>
                        </div>
                        <button
                            type="button"
                            disabled={
                                ejecutandoLimpieza || (resumenMant?.canceladosOAusentes ?? 0) === 0
                            }
                            onClick={() =>
                                setModalConfirmLimpieza({
                                    tipo: 'cancelados_ausentes',
                                    titulo: '¿Eliminar turnos cancelados y ausentes?',
                                    descripcion: `Se eliminarán permanentemente ${resumenMant?.canceladosOAusentes ?? 0} turno(s) cancelados o ausentes sin cobros registrados.`
                                })
                            }
                            className="w-full py-2.5 px-3 rounded-xl bg-white hover:bg-amber-50 border border-amber-300 text-amber-900 font-bold text-xs disabled:opacity-50 transition cursor-pointer"
                        >
                            Limpiar ({resumenMant?.canceladosOAusentes ?? 0})
                        </button>
                    </div>

                    {/* 2. Anteriores a fecha — EXCLUSIVO SOPORTE TÉCNICO */}
                    {esSoporteTecnico && (
                        <div className="rounded-2xl border border-stone-200 bg-stone-50/70 p-4 flex flex-col justify-between gap-3">
                            <div className="space-y-2">
                                <h4 className="text-xs font-black text-stone-900 uppercase tracking-wider">
                                    2. Turnos Anteriores a Fecha (Soporte)
                                </h4>
                                <p className="text-[11px] text-stone-500 leading-relaxed">
                                    Depura turnos pasados sin pagos anteriores al día seleccionado.
                                </p>
                                <input
                                    type="date"
                                    value={fechaCorteLimpieza}
                                    onChange={e => setFechaCorteLimpieza(e.target.value)}
                                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-900"
                                />
                            </div>
                            <button
                                type="button"
                                disabled={ejecutandoLimpieza || !fechaCorteLimpieza}
                                onClick={() =>
                                    setModalConfirmLimpieza({
                                        tipo: 'anteriores_fecha',
                                        titulo: `¿Eliminar turnos anteriores al ${fechaCorteLimpieza.split('-').reverse().join('/')}?`,
                                        descripcion:
                                            'Los turnos sin pagos con fecha anterior a la indicada se borrarán definitivamente de la base de datos.'
                                    })
                                }
                                className="w-full py-2.5 px-3 rounded-xl bg-white hover:bg-rose-50 border border-rose-300 text-rose-800 font-bold text-xs disabled:opacity-50 transition cursor-pointer"
                            >
                                Limpiar anteriores
                            </button>
                        </div>
                    )}

                    {/* 3. Fichas ocultas */}
                    <div className="rounded-2xl border border-stone-200 bg-stone-50/70 p-4 flex flex-col justify-between gap-3">
                        <div>
                            <h4 className="text-xs font-black text-stone-900 uppercase tracking-wider">
                                {esSoporteTecnico ? '3.' : '2.'} Fichas Ocultas del CRM
                            </h4>
                            <p className="text-[11px] text-stone-500 mt-1 leading-relaxed">
                                Elimina definitivamente las fichas que habías ocultado del listado
                                de clientas.
                            </p>
                        </div>
                        <button
                            type="button"
                            disabled={ejecutandoLimpieza || (resumenMant?.fichasOcultas ?? 0) === 0}
                            onClick={() =>
                                setModalConfirmLimpieza({
                                    tipo: 'fichas_ocultas',
                                    titulo: '¿Eliminar fichas ocultas del CRM?',
                                    descripcion: `Se borrarán definitivamente ${resumenMant?.fichasOcultas ?? 0} ficha(s) ocultas de clientes_crm.`
                                })
                            }
                            className="w-full py-2.5 px-3 rounded-xl bg-white hover:bg-stone-100 border border-stone-300 text-stone-800 font-bold text-xs disabled:opacity-50 transition cursor-pointer"
                        >
                            Depurar ocultas ({resumenMant?.fichasOcultas ?? 0})
                        </button>
                    </div>

                    {/* 4. Gift Cards pendientes / canceladas / vencidas */}
                    <div className="rounded-2xl border border-stone-200 bg-stone-50/70 p-4 flex flex-col justify-between gap-3">
                        <div>
                            <h4 className="text-xs font-black text-stone-900 uppercase tracking-wider">
                                {esSoporteTecnico ? '4.' : '3.'} Gift Cards Sin Activar
                            </h4>
                            <p className="text-[11px] text-stone-500 mt-1 leading-relaxed">
                                Depura solicitudes de Gift Cards pendientes de pago (sin activar).
                                Conserva intactas las Gift Cards activas y canjeadas.
                            </p>
                        </div>
                        <button
                            type="button"
                            disabled={
                                ejecutandoLimpieza ||
                                (resumenMant?.giftCardsDepurables ?? 0) === 0
                            }
                            onClick={() =>
                                setModalConfirmLimpieza({
                                    tipo: 'gift_cards_prueba',
                                    titulo: '¿Depurar Gift Cards sin activar?',
                                    descripcion: `Se eliminarán ${resumenMant?.giftCardsDepurables ?? 0} solicitud(es) de Gift Card en estado pendiente de pago. Las Gift Cards activas o canjeadas se conservarán intactas.`
                                })
                            }
                            className="w-full py-2.5 px-3 rounded-xl bg-white hover:bg-pink-50 border border-pink-300 text-pink-800 font-bold text-xs disabled:opacity-50 transition cursor-pointer"
                        >
                            Depurar ({resumenMant?.giftCardsDepurables ?? 0})
                        </button>
                    </div>
                </div>

                {/* 5. Reinicio completo de datos de prueba — EXCLUSIVO SOPORTE TÉCNICO */}
                {esSoporteTecnico && (
                    <div className="rounded-2xl border-2 border-red-200 bg-red-50/60 p-4 sm:p-5 space-y-4">
                        <div className="flex items-start gap-3">
                            <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                            <div className="space-y-2 flex-1">
                                <h4 className="text-xs sm:text-sm font-black text-red-900 uppercase tracking-wider">
                                    Reiniciar Todos los Datos de Prueba (Exclusivo Soporte Técnico)
                                </h4>
                                <p className="text-xs text-red-900/90 leading-relaxed">
                                    Deja el sistema completamente vacío y listo para comenzar a
                                    operar con clientas reales.
                                </p>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                                    <div className="rounded-xl bg-white/90 border border-red-200/80 p-3 text-[11px] space-y-1">
                                        <p className="font-black text-red-800 uppercase tracking-wider text-[10px]">
                                            ✕ Se eliminará por completo:
                                        </p>
                                        <ul className="text-stone-700 space-y-0.5 list-disc list-inside">
                                            <li>
                                                <strong>{resumenMant?.totalReservas ?? 0}</strong>{' '}
                                                turnos registrados en Agenda y Rendimiento
                                            </li>
                                            <li>
                                                <strong>{resumenMant?.giftCardsTotal ?? 0}</strong>{' '}
                                                Gift Cards (pendientes, activas, canjeadas)
                                            </li>
                                            <li>
                                                <strong>{resumenMant?.fichasCRM ?? 0}</strong>{' '}
                                                fichas CRM de clientas
                                            </li>
                                            <li>
                                                <strong>{resumenMant?.planillasSalud ?? 0}</strong>{' '}
                                                Planillas Pre-Turno de Salud
                                            </li>
                                            {incluirJornadasEnReset && (
                                                <li>
                                                    <strong>
                                                        {(resumenMant?.jornadasEspeciales ?? 0) +
                                                            (resumenMant?.fechasNocturno ?? 0)}
                                                    </strong>{' '}
                                                    jornadas especiales / nocturnos de prueba
                                                </li>
                                            )}
                                        </ul>
                                    </div>

                                    <div className="rounded-xl bg-emerald-50/80 border border-emerald-200/80 p-3 text-[11px] space-y-1">
                                        <p className="font-black text-emerald-800 uppercase tracking-wider text-[10px]">
                                            ✓ Se conservará intacto:
                                        </p>
                                        <ul className="text-stone-700 space-y-0.5 list-disc list-inside">
                                            <li>Catálogo de servicios y precios</li>
                                            <li>Días y horarios semanales habituales</li>
                                            <li>Textos, diseño visual CMS y nuevas secciones</li>
                                            <li>Plantillas personalizadas de WhatsApp</li>
                                            <li>
                                                Galería / Reels (
                                                <strong>{resumenMant?.archivosMedia ?? 0}</strong>{' '}
                                                archivos) y cuentas admin
                                            </li>
                                        </ul>
                                    </div>
                                </div>

                                <label className="inline-flex items-center gap-2 text-xs font-semibold text-red-950 pt-1 cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        checked={incluirJornadasEnReset}
                                        onChange={e => setIncluirJornadasEnReset(e.target.checked)}
                                        className="w-4 h-4 accent-red-600 rounded"
                                    />
                                    <span>
                                        También limpiar jornadas especiales y turnos nocturnos de
                                        prueba (
                                        {(resumenMant?.jornadasEspeciales ?? 0) +
                                            (resumenMant?.fechasNocturno ?? 0)}
                                        )
                                    </span>
                                </label>
                            </div>
                        </div>

                        {resumenMant &&
                        resumenMant.totalReservas === 0 &&
                        resumenMant.giftCardsTotal === 0 &&
                        resumenMant.fichasCRM === 0 &&
                        resumenMant.planillasSalud === 0 &&
                        (!incluirJornadasEnReset ||
                            resumenMant.jornadasEspeciales + resumenMant.fechasNocturno === 0) ? (
                            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-bold text-emerald-800 flex items-center gap-2">
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                El sistema ya se encuentra completamente vacío de datos de prueba y
                                listo para operar.
                            </div>
                        ) : (
                            <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
                                <input
                                    type="text"
                                    value={textoConfirmReset}
                                    onChange={e => setTextoConfirmReset(e.target.value)}
                                    placeholder="Escribí ELIMINAR para habilitar el reinicio total"
                                    className="flex-1 rounded-xl border border-red-300 bg-white px-3.5 py-2.5 text-xs font-bold text-stone-900 placeholder:font-normal"
                                />
                                <button
                                    type="button"
                                    disabled={
                                        ejecutandoLimpieza ||
                                        textoConfirmReset.trim().toUpperCase() !== 'ELIMINAR'
                                    }
                                    onClick={() => {
                                        const totalJornadas = incluirJornadasEnReset
                                            ? (resumenMant?.jornadasEspeciales ?? 0) +
                                              (resumenMant?.fechasNocturno ?? 0)
                                            : 0
                                        setModalConfirmLimpieza({
                                            tipo: 'reinicio_total',
                                            titulo: 'Confirmación final: Vaciar todos los datos de prueba',
                                            descripcion: `Esta acción es irreversible y eliminará definitivamente: ${resumenMant?.totalReservas ?? 0} turno(s), ${resumenMant?.giftCardsTotal ?? 0} Gift Card(s), ${resumenMant?.fichasCRM ?? 0} ficha(s) CRM, ${resumenMant?.planillasSalud ?? 0} planilla(s) de salud${incluirJornadasEnReset ? ` y ${totalJornadas} jornada(s) especial(es)` : ''}. Servicios, horarios base, diseño CMS, plantillas WhatsApp, galería y cuentas admin NO se verán afectados.`
                                        })
                                    }}
                                    className="bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white font-black text-xs px-5 py-2.5 rounded-xl shadow-sm transition cursor-pointer shrink-0"
                                >
                                    Reiniciar Datos de Prueba
                                </button>
                            </div>
                        )}
                    </div>
                )}
            </div>

            <ConfirmBottomSheetModal
                isOpen={!!modalConfirmLimpieza}
                onClose={() => !ejecutandoLimpieza && setModalConfirmLimpieza(null)}
                loading={ejecutandoLimpieza}
                onConfirm={async () => {
                    if (!modalConfirmLimpieza) return
                    setEjecutandoLimpieza(true)
                    const tid = toast.loading(
                        modalConfirmLimpieza.tipo === 'reinicio_total'
                            ? 'Vaciando todos los datos de prueba...'
                            : 'Ejecutando limpieza...'
                    )
                    try {
                        if (modalConfirmLimpieza.tipo === 'fichas_ocultas') {
                            const res = await limpiarFichasOcultasAction()
                            if (res?.error) throw new Error(res.error)
                            toast.success(`Se depuraron ${res.eliminadas || 0} ficha(s) ocultas.`, {
                                id: tid
                            })
                        } else if (modalConfirmLimpieza.tipo === 'gift_cards_prueba') {
                            const res = await limpiarGiftCardsPruebaAction()
                            if (res?.error) throw new Error(res.error)
                            toast.success(
                                `Se depuraron ${res.eliminadas || 0} Gift Card(s) sin activar.`,
                                { id: tid }
                            )
                        } else if (modalConfirmLimpieza.tipo === 'reinicio_total') {
                            const res = await reiniciarDatosPruebaAction(textoConfirmReset, {
                                incluirJornadasEspeciales: incluirJornadasEnReset
                            })
                            if (res?.error) throw new Error(res.error)
                            setTextoConfirmReset('')
                            const el = res.eliminados
                            const detalle = el
                                ? `Se eliminaron ${el.reservas} turno(s), ${el.giftCards} Gift Card(s), ${el.fichasCRM} ficha(s) CRM, ${el.planillasSalud} planilla(s) de salud${el.jornadasEspeciales + el.fechasNocturno > 0 ? ` y ${el.jornadasEspeciales + el.fechasNocturno} jornada(s) especial(es)` : ''}.`
                                : 'Sistema limpio y listo para operar.'
                            toast.success(`¡Reinicio completado! ${detalle}`, {
                                id: tid,
                                duration: 7000
                            })
                        } else {
                            const res = await limpiarTurnosPorCriterioAction({
                                modo: modalConfirmLimpieza.tipo,
                                fechaCorte: fechaCorteLimpieza
                            })
                            if (res?.error) throw new Error(res.error)
                            toast.success(`Se eliminaron ${res.eliminados || 0} turno(s).`, {
                                id: tid
                            })
                        }
                        setModalConfirmLimpieza(null)
                        await recargarResumenMantenimiento()
                        router.refresh()
                    } catch (err: any) {
                        toast.error(err.message || 'Error al limpiar datos', { id: tid })
                    } finally {
                        setEjecutandoLimpieza(false)
                    }
                }}
                title={modalConfirmLimpieza?.titulo || ''}
                description={modalConfirmLimpieza?.descripcion || ''}
                confirmLabel={
                    modalConfirmLimpieza?.tipo === 'reinicio_total'
                        ? 'Sí, Vaciar Todo'
                        : 'Sí, Eliminar'
                }
                cancelLabel="Cancelar"
                variant="danger"
            />
        </div>
    )
}
