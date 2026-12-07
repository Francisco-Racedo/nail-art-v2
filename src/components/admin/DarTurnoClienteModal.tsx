'use client'

import React, { useState, useEffect, useMemo } from 'react'
import { toast } from 'sonner'
import {
    CalendarPlus,
    Clock,
    AlertTriangle,
    Sparkles,
    CheckCircle2,
    Lock,
    Send,
    Cake,
    Award,
    FileText
} from 'lucide-react'
import BottomSheetModal from '../ui/BottomSheetModal'
import { abrirWhatsAppSeguro } from '../ui/WhatsAppActionPrompt'
import {
    ADICIONALES_CATALOGO,
    ConfigHorariosBase,
    celularParaWhatsapp,
    esServicioPrincipal,
    formatearDuracionLegible,
    formatearOpcionServicio,
    getHorariosDelDia,
    getHoyArgentina,
    getPartesAhoraArgentina
} from '@/lib/utils'
import type { ResumenCliente } from '@/lib/reservas-server'
import {
    DIRECCION_SALON_DEFAULT,
    PlantillasWhatsAppMap,
    construirUrlWhatsApp,
    obtenerFirmaSalon,
    renderizarPlantillaWhatsApp
} from '@/lib/whatsapp-templates'
import { crearTurnoManualAdmin } from '@/app/admin/actions'

interface ServicioCatalogo {
    id: number
    nombre: string
    precio: number
    categoria: string
}

interface DarTurnoClienteModalProps {
    cliente: ResumenCliente | null
    onClose: () => void
    servicios: ServicioCatalogo[]
    horariosBase: string[]
    config?: ConfigHorariosBase & {
        intervalo_minutos?: number
        nombre_negocio?: string
        direccion?: string
        cms?: { footer?: { ubicacion?: string; direccion?: string } }
        plantillas_whatsapp?: PlantillasWhatsAppMap
    }
    nombreNegocio: string
    onTurnoCreado: () => void
}

function parsePrecioStr(str: string): number {
    const m = (str || '').match(/\$([\d.,]+)/)
    return m ? parseInt(m[1].replace(/[.,]/g, ''), 10) || 0 : 0
}

function sumarDiasIso(fechaIso: string, dias: number): string {
    const [y, m, d] = fechaIso.split('-').map(Number)
    if (!y || !m || !d) return fechaIso
    const dt = new Date(y, m - 1, d, 12, 0, 0)
    dt.setDate(dt.getDate() + dias)
    const yr = dt.getFullYear()
    const mo = String(dt.getMonth() + 1).padStart(2, '0')
    const da = String(dt.getDate()).padStart(2, '0')
    return `${yr}-${mo}-${da}`
}

export default function DarTurnoClienteModal({
    cliente,
    onClose,
    servicios,
    horariosBase,
    config,
    nombreNegocio,
    onTurnoCreado
}: DarTurnoClienteModalProps) {
    const hoyArg = useMemo(() => getHoyArgentina(), [])
    const mananaArg = useMemo(() => sumarDiasIso(hoyArg, 1), [hoyArg])

    const serviciosPrincipales = useMemo(
        () => servicios.filter(s => esServicioPrincipal(s)),
        [servicios]
    )

    const serviciosPorCategoria = useMemo(() => {
        const grupos: Record<string, ServicioCatalogo[]> = {}
        for (const s of serviciosPrincipales) {
            const cat = s.categoria || 'Servicios'
            if (!grupos[cat]) grupos[cat] = []
            grupos[cat].push(s)
        }
        return grupos
    }, [serviciosPrincipales])

    // Estado del formulario
    const [fecha, setFecha] = useState(hoyArg)
    const [horario, setHorario] = useState('')
    const [servicio, setServicio] = useState('')
    const [adicionales, setAdicionales] = useState<string[]>([])
    const [ocupaBloqueSiguiente, setOcupaBloqueSiguiente] = useState(false)
    const [descuento, setDescuento] = useState<number>(0)
    const [descuentoMotivo, setDescuentoMotivo] = useState('')
    const [estadoPago, setEstadoPago] = useState<'pendiente' | 'pagado_sena' | 'pagado_total'>(
        'pendiente'
    )
    const [metodoPago, setMetodoPago] = useState<'local' | 'transferencia' | 'mp' | 'voucher'>(
        'local'
    )
    const [giftCardIdSel, setGiftCardIdSel] = useState<string>('')
    const [notasTurno, setNotasTurno] = useState('')
    const [politicaAceptada, setPoliticaAceptada] = useState(false)
    const [guardando, setGuardando] = useState(false)

    // Disponibilidad real en vivo desde /api/reservas/[fecha]
    const [ocupadosSet, setOcupadosSet] = useState<Set<string>>(new Set())
    const [horariosDia, setHorariosDia] = useState<string[]>(horariosBase)
    const [diaCerrado, setDiaCerrado] = useState<{ cerrado: boolean; motivo?: string }>({
        cerrado: false
    })
    const [cargandoDisp, setCargandoDisp] = useState(false)
    const [errorDisp, setErrorDisp] = useState<string | null>(null)

    // Estado post-creación (para enviar confirmación por WhatsApp)
    const [turnoCreadoInfo, setTurnoCreadoInfo] = useState<{
        codigo: string
        fecha: string
        horario: string
        servicio: string
        totalFinal: number
    } | null>(null)

    const esTurno12 = useMemo(() => {
        if (!cliente) return false
        return (cliente.completados + 1) % 12 === 0
    }, [cliente])

    const giftCardsActivasCliente = useMemo(
        () => (cliente?.giftCards || []).filter(g => g.estado === 'activa'),
        [cliente]
    )

    // Inicializar campos cuando se abre el modal para una clienta
    useEffect(() => {
        if (!cliente) {
            setTurnoCreadoInfo(null)
            return
        }
        setTurnoCreadoInfo(null)
        setFecha(hoyArg)
        setHorario('')
        setAdicionales([])
        setOcupaBloqueSiguiente(false)
        setEstadoPago('pendiente')
        setMetodoPago('local')
        setGiftCardIdSel('')
        setNotasTurno('')
        setPoliticaAceptada(false)

        // Preseleccionar último servicio realizado si coincide con el catálogo, sino el primero
        const ultimoServNombre = cliente.turnos[0]?.servicio?.split('(')[0]?.trim().toLowerCase()
        const matchUltimo = ultimoServNombre
            ? serviciosPrincipales.find(s => s.nombre.trim().toLowerCase() === ultimoServNombre)
            : undefined
        const servDefault = matchUltimo || serviciosPrincipales[0]
        setServicio(
            servDefault ? formatearOpcionServicio(servDefault.nombre, servDefault.precio) : ''
        )

        // Sugerir descuento automático por 12° turno o cumpleaños
        if ((cliente.completados + 1) % 12 === 0) {
            setDescuento(10)
            setDescuentoMotivo('12° Servicio · Programa Fidelidad')
        } else if (cliente.esCumpleHoy || cliente.esCumpleSemana) {
            setDescuento(10)
            setDescuentoMotivo('Beneficio Cumpleaños 🎂')
        } else {
            setDescuento(0)
            setDescuentoMotivo('')
        }
    }, [cliente, hoyArg, serviciosPrincipales])

    // Helper: detectar si un horario ya pasó cuando fecha === hoyArg
    const horaActualArg = useMemo(() => {
        const p = getPartesAhoraArgentina()
        return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`
    }, [fecha, cliente])

    const esHorarioPasado = (h: string): boolean => {
        if (fecha !== hoyArg) return false
        return h <= horaActualArg
    }

    // Consultar disponibilidad real en vivo cada vez que cambia fecha o se abre el modal
    useEffect(() => {
        if (!cliente || !fecha) return

        let active = true
        setCargandoDisp(true)
        setErrorDisp(null)
        setOcupadosSet(new Set())

        fetch(`/api/reservas/${encodeURIComponent(fecha)}?t=${Date.now()}`, {
            cache: 'no-store'
        })
            .then(async res => {
                if (!res.ok) throw new Error('Error de consulta')
                return res.json()
            })
            .then(data => {
                if (!active) return

                const cerrado = Boolean(data?.cerrado)
                setDiaCerrado({ cerrado, motivo: data?.motivo })

                const baseDia: string[] =
                    Array.isArray(data?.horariosBase) && data.horariosBase.length > 0
                        ? data.horariosBase
                        : config
                          ? getHorariosDelDia(fecha, config).horarios
                          : horariosBase

                const listaFinal = baseDia.length > 0 ? baseDia : horariosBase
                setHorariosDia(listaFinal)

                // Extraer correctamente los horarios ocupados (soportando objetos {horario, estado} y strings)
                const nuevosOcupados = new Set<string>()
                if (Array.isArray(data?.ocupados)) {
                    for (const item of data.ocupados) {
                        const raw =
                            typeof item === 'string'
                                ? item
                                : typeof item?.horario === 'string'
                                  ? item.horario
                                  : ''
                        const hNorm = raw.replace(/^~/, '').split('#')[0].substring(0, 5)
                        if (hNorm) nuevosOcupados.add(hNorm)
                    }
                }
                setOcupadosSet(nuevosOcupados)

                // Autoseleccionar primer horario realmente libre (no ocupado y no pasado)
                const pNow = getPartesAhoraArgentina()
                const ahoraHHMM = `${String(pNow.hour).padStart(2, '0')}:${String(pNow.minute).padStart(2, '0')}`
                const primerLibre = listaFinal.find(h => {
                    if (nuevosOcupados.has(h)) return false
                    if (fecha === hoyArg && h <= ahoraHHMM) return false
                    return true
                })
                setHorario(prev => {
                    if (
                        prev &&
                        listaFinal.includes(prev) &&
                        !nuevosOcupados.has(prev) &&
                        !(fecha === hoyArg && prev <= ahoraHHMM)
                    ) {
                        return prev
                    }
                    return primerLibre || ''
                })
            })
            .catch(() => {
                if (active) {
                    setErrorDisp('No se pudo verificar la disponibilidad en vivo. Reintentá.')
                    setHorario('')
                }
            })
            .finally(() => {
                if (active) setCargandoDisp(false)
            })

        return () => {
            active = false
        }
    }, [cliente, fecha, config, horariosBase, hoyArg])

    // Validar bloque siguiente si está marcado Turno Largo
    const infoBloqueSiguiente = useMemo(() => {
        if (!horario) return { disponible: false, siguiente: null as string | null }
        const idx = horariosDia.indexOf(horario)
        if (idx < 0 || idx + 1 >= horariosDia.length) {
            return { disponible: false, siguiente: null }
        }
        const sig = horariosDia[idx + 1]
        return {
            disponible: !ocupadosSet.has(sig),
            siguiente: sig
        }
    }, [horario, horariosDia, ocupadosSet])

    // Cálculo económico en vivo
    const calculo = useMemo(() => {
        const base = parsePrecioStr(servicio)
        const extra = adicionales.reduce((acc, id) => {
            const found = ADICIONALES_CATALOGO.find(a => a.id === id)
            return acc + (found ? found.precio : 0)
        }, 0)
        const subtotal = base + extra
        const descMonto = Math.round(subtotal * (descuento / 100))
        const totalFinal = Math.max(0, subtotal - descMonto)
        const sena50 = Math.round(totalFinal * 0.5)
        const abonado =
            estadoPago === 'pagado_total'
                ? totalFinal
                : estadoPago === 'pagado_sena'
                  ? sena50
                  : 0
        const saldo = Math.max(0, totalFinal - abonado)
        return { base, extra, subtotal, descMonto, totalFinal, sena50, abonado, saldo }
    }, [servicio, adicionales, descuento, estadoPago])

    const toggleAdicional = (id: string) => {
        setAdicionales(prev =>
            prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
        )
    }

    const cantidadLibres = useMemo(() => {
        return horariosDia.filter(h => !ocupadosSet.has(h) && !esHorarioPasado(h)).length
    }, [horariosDia, ocupadosSet, fecha, horaActualArg])

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!cliente) return

        if (!fecha || !horario || !servicio) {
            toast.error('Seleccioná una fecha, un horario disponible y un servicio.')
            return
        }
        if (ocupadosSet.has(horario)) {
            toast.error('Ese horario ya está ocupado en la fecha elegida.')
            return
        }
        if (ocupaBloqueSiguiente && !infoBloqueSiguiente.disponible) {
            toast.error(
                infoBloqueSiguiente.siguiente
                    ? `El bloque siguiente (${infoBloqueSiguiente.siguiente} hs) está ocupado. Elegí otro horario o desmarcá Turno Largo.`
                    : 'No hay bloque siguiente disponible para Turno Largo en ese horario.'
            )
            return
        }

        setGuardando(true)
        const toastId = toast.loading(`Agendando turno para ${cliente.nombre}...`)
        try {
            const res = await crearTurnoManualAdmin({
                nombre: cliente.nombre,
                celular: cliente.celularDisplay || undefined,
                fecha_nacimiento: cliente.fecha_nacimiento || undefined,
                servicio,
                adicionales,
                descuento_aplicado: descuento,
                descuento_motivo: descuento > 0 ? descuentoMotivo.trim() || undefined : undefined,
                estado_pago: estadoPago,
                metodo_pago: metodoPago,
                ocupaBloqueSiguiente,
                notas_turno: notasTurno.trim() || undefined,
                politica_aceptada: politicaAceptada,
                fecha,
                horario,
                estado: 'confirmado'
            })

            if (res.error) {
                toast.error(res.error, { id: toastId })
            } else {
                toast.success(
                    `¡Turno agendado para ${cliente.nombre} el ${fecha.split('-').reverse().join('/')} a las ${horario} hs!`,
                    { id: toastId }
                )
                if (giftCardIdSel) {
                    try {
                        const gcRes = await fetch('/api/admin/gift-cards', {
                            method: 'PATCH',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                                id: giftCardIdSel,
                                estado: 'canjeada',
                                servicio: servicio.split('(')[0].trim()
                            })
                        })
                        if (!gcRes.ok) {
                            toast.warning(
                                'El turno se creó, pero no se pudo marcar la Gift Card como canjeada.'
                            )
                        }
                    } catch {
                        toast.warning(
                            'El turno se creó, pero falló la conexión al canjear la Gift Card.'
                        )
                    }
                }
                onTurnoCreado()
                if (cliente.celularDisplay && res.codigo) {
                    setTurnoCreadoInfo({
                        codigo: res.codigo,
                        fecha,
                        horario,
                        servicio,
                        totalFinal: calculo.totalFinal
                    })
                } else {
                    onClose()
                }
            }
        } catch {
            toast.error('Error de conexión al asignar el turno.', { id: toastId })
        } finally {
            setGuardando(false)
        }
    }

    const abrirConfirmacionWpp = () => {
        if (!cliente || !turnoCreadoInfo) return
        const origin = typeof window !== 'undefined' ? window.location.origin : ''
        const link = `${origin}/mi-turno/${turnoCreadoInfo.codigo}`
        const fechaFmt = turnoCreadoInfo.fecha.split('-').reverse().join('/')
        const servNombre = turnoCreadoInfo.servicio.split('(')[0].trim()
        const adicLabels = adicionales
            .map(id => ADICIONALES_CATALOGO.find(a => a.id === id)?.label)
            .filter(Boolean)
        const adicTxt = adicLabels.length > 0 ? `\n✨ *Adicionales:* ${adicLabels.join(', ')}` : ''
        const descTxt =
            descuento > 0
                ? `\n🎁 *Beneficio aplicado:* -${descuento}% OFF${descuentoMotivo ? ` (${descuentoMotivo})` : ''}`
                : ''
        const pagoInfo =
            estadoPago === 'pagado_total'
                ? '\n✅ *Estado de pago:* Abonado en su totalidad'
                : estadoPago === 'pagado_sena'
                  ? `\n💳 *Estado de pago:* Seña registrada ($${calculo.abonado.toLocaleString('es-AR')}) · Saldo en salón: $${calculo.saldo.toLocaleString('es-AR')}`
                  : '\n💳 *Estado de pago:* Se abona en el salón'
        const direccionSalon =
            config?.cms?.footer?.ubicacion ||
            config?.cms?.footer?.direccion ||
            config?.direccion ||
            DIRECCION_SALON_DEFAULT
        const texto = renderizarPlantillaWhatsApp(
            'confirmacion_turno',
            {
                nombre: cliente.nombre,
                negocio: nombreNegocio,
                fecha: fechaFmt,
                horario: turnoCreadoInfo.horario,
                servicio: servNombre,
                adicionales: `${adicTxt}${descTxt}`,
                total:
                    metodoPago === 'voucher'
                        ? 'Cubierto por Gift Card 🎁'
                        : `$${turnoCreadoInfo.totalFinal.toLocaleString('es-AR')}`,
                pago_info: pagoInfo,
                direccion: direccionSalon,
                link,
                firma: obtenerFirmaSalon(nombreNegocio)
            },
            config?.plantillas_whatsapp
        )
        const url = construirUrlWhatsApp(celularParaWhatsapp(cliente.celularDisplay), texto)
        const { bloqueado } = abrirWhatsAppSeguro(url)
        if (bloqueado) {
            navigator.clipboard?.writeText(texto).catch(() => {})
            toast.info(
                'Tu navegador bloqueó la ventana de WhatsApp. Copiamos el mensaje al portapapeles para que puedas pegarlo.'
            )
            return
        }
        onClose()
    }

    const bloqueadoSubmit =
        guardando ||
        cargandoDisp ||
        !!errorDisp ||
        !horario ||
        ocupadosSet.has(horario) ||
        esHorarioPasado(horario) ||
        (ocupaBloqueSiguiente && !infoBloqueSiguiente.disponible)

    return (
        <BottomSheetModal
            isOpen={!!cliente}
            onClose={onClose}
            maxWidthClass="max-w-xl"
            headerClassName="bg-gradient-to-r from-emerald-50/80 via-teal-50/40 to-white"
            icon={
                <div className="w-10 h-10 rounded-2xl bg-emerald-100 text-emerald-700 border border-emerald-200 flex items-center justify-center shadow-2xs">
                    {turnoCreadoInfo ? (
                        <CheckCircle2 className="w-5 h-5" />
                    ) : (
                        <CalendarPlus className="w-5 h-5" />
                    )}
                </div>
            }
            badge={
                <span className="text-emerald-600">
                    {turnoCreadoInfo ? 'Turno Confirmado' : 'Asignación Completa'}
                </span>
            }
            title={
                turnoCreadoInfo
                    ? `¡Turno agendado para ${cliente?.nombre || ''}!`
                    : `Dar turno a ${cliente?.nombre || ''}`
            }
            subtitle={
                cliente?.celularDisplay
                    ? `WhatsApp: ${cliente.celularDisplay} · ${cliente.completados} ${cliente.completados === 1 ? 'visita' : 'visitas'}`
                    : 'Clienta sin teléfono registrado'
            }
            footer={
                turnoCreadoInfo ? (
                    <div className="flex items-center gap-2.5 w-full">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-4 py-3 rounded-xl border border-stone-300 bg-white hover:bg-stone-100 text-stone-700 font-bold text-xs sm:text-sm transition cursor-pointer"
                        >
                            Cerrar
                        </button>
                        <button
                            type="button"
                            onClick={abrirConfirmacionWpp}
                            className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3 px-5 rounded-xl text-xs sm:text-sm shadow-md shadow-emerald-200 flex items-center justify-center gap-2 transition cursor-pointer"
                        >
                            <Send className="w-4 h-4" />
                            Enviar confirmación por WhatsApp
                        </button>
                    </div>
                ) : (
                    <div className="flex items-center gap-2.5 w-full">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-4 py-3.5 rounded-xl border border-stone-300 bg-white hover:bg-stone-100 text-stone-700 font-bold text-xs sm:text-sm transition cursor-pointer"
                        >
                            Cancelar
                        </button>
                        <button
                            type="submit"
                            form="form-agendar-completo-cliente"
                            disabled={bloqueadoSubmit}
                            className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3.5 px-5 rounded-xl text-xs sm:text-sm shadow-md shadow-emerald-200 disabled:opacity-45 disabled:cursor-not-allowed transition cursor-pointer"
                        >
                            {guardando
                                ? 'Agendando turno...'
                                : !horario
                                  ? 'Elegí un horario libre'
                                  : `Confirmar Turno · $${calculo.totalFinal.toLocaleString('es-AR')}`}
                        </button>
                    </div>
                )
            }
        >
            {turnoCreadoInfo ? (
                <div className="space-y-4 py-2">
                    <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 space-y-1.5 text-sm">
                        <p className="font-black text-emerald-900">
                            ✓ Reserva registrada en Agenda
                        </p>
                        <p className="text-emerald-800 text-xs">
                            📅{' '}
                            <strong>
                                {turnoCreadoInfo.fecha.split('-').reverse().join('/')}
                            </strong>{' '}
                            a las <strong>{turnoCreadoInfo.horario} hs</strong>
                        </p>
                        <p className="text-emerald-800 text-xs">
                            💅 {turnoCreadoInfo.servicio.split('(')[0].trim()} ·{' '}
                            <strong>${turnoCreadoInfo.totalFinal.toLocaleString('es-AR')}</strong>
                        </p>
                        <p className="text-[11px] text-emerald-700 pt-1">
                            Código de seguimiento:{' '}
                            <span className="font-mono font-bold">#{turnoCreadoInfo.codigo}</span>
                        </p>
                    </div>
                    <p className="text-xs text-stone-500 text-center">
                        Podés enviarle ahora mismo el comprobante y link de seguimiento por WhatsApp.
                    </p>
                </div>
            ) : cliente ? (
                <form
                    id="form-agendar-completo-cliente"
                    onSubmit={handleSubmit}
                    className="space-y-4"
                >
                    {/* 1. Contexto relevante de la clienta (Salud, Notas, Beneficios) */}
                    {(esTurno12 ||
                        cliente.esCumpleHoy ||
                        cliente.esCumpleSemana ||
                        cliente.notas_tecnicas ||
                        (cliente.resumenSalud?.alertas.length || 0) > 0 ||
                        (cliente.resumenSalud && !cliente.resumenSalud.consienteCorteCuticula)) && (
                        <div className="rounded-2xl bg-stone-50 border border-stone-200/80 p-3 space-y-2 text-xs">
                            <div className="flex flex-wrap gap-1.5">
                                {esTurno12 && (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold">
                                        <Award className="w-3 h-3" /> ¡Turno #12! Aplica 10% OFF
                                    </span>
                                )}
                                {(cliente.esCumpleHoy || cliente.esCumpleSemana) && (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-pink-100 text-pink-800 border border-pink-200 text-[11px] font-bold">
                                        <Cake className="w-3 h-3" />{' '}
                                        {cliente.esCumpleHoy
                                            ? '¡Cumpleaños HOY!'
                                            : 'Semana de Cumpleaños'}
                                    </span>
                                )}
                                {cliente.resumenSalud &&
                                    !cliente.resumenSalud.consienteCorteCuticula && (
                                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-300 text-[11px] font-bold">
                                            ✂️ NO consiente corte de cutícula
                                        </span>
                                    )}
                                {(cliente.resumenSalud?.alertas.length || 0) > 0 && (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold">
                                        <AlertTriangle className="w-3 h-3" />
                                        {cliente.resumenSalud!.alertas.length} alerta(s) de salud:{' '}
                                        {cliente
                                            .resumenSalud!.alertas.map(a => a.etiqueta)
                                            .slice(0, 2)
                                            .join(', ')}
                                    </span>
                                )}
                            </div>
                            {cliente.notas_tecnicas && (
                                <p className="text-[11px] text-stone-600 italic flex items-start gap-1.5">
                                    <FileText className="w-3.5 h-3.5 text-stone-400 shrink-0 mt-0.5" />
                                    <span>&ldquo;{cliente.notas_tecnicas}&rdquo;</span>
                                </p>
                            )}
                        </div>
                    )}

                    {/* 2. Fecha y Accesos Rápidos */}
                    <div>
                        <div className="flex items-center justify-between mb-1.5">
                            <label className="text-xs font-bold text-stone-600 uppercase">
                                Fecha del Turno
                            </label>
                            <div className="flex items-center gap-1.5">
                                <button
                                    type="button"
                                    onClick={() => setFecha(hoyArg)}
                                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border transition cursor-pointer ${
                                        fecha === hoyArg
                                            ? 'bg-emerald-600 text-white border-emerald-700'
                                            : 'bg-stone-50 text-stone-600 border-stone-200 hover:bg-stone-100'
                                    }`}
                                >
                                    Hoy
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setFecha(mananaArg)}
                                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border transition cursor-pointer ${
                                        fecha === mananaArg
                                            ? 'bg-emerald-600 text-white border-emerald-700'
                                            : 'bg-stone-50 text-stone-600 border-stone-200 hover:bg-stone-100'
                                    }`}
                                >
                                    Mañana
                                </button>
                            </div>
                        </div>
                        <input
                            type="date"
                            required
                            min={hoyArg}
                            value={fecha}
                            onChange={e => setFecha(e.target.value)}
                            className="w-full p-3 rounded-xl border border-stone-200 text-sm font-bold text-stone-900 bg-white focus:outline-none focus:border-emerald-500"
                        />
                    </div>

                    {/* 3. Grilla de Horarios con Disponibilidad Real */}
                    <div>
                        <div className="flex items-center justify-between mb-1.5">
                            <label className="text-xs font-bold text-stone-600 uppercase flex items-center gap-1.5">
                                <Clock className="w-3.5 h-3.5 text-emerald-600" />
                                Bloque Horario (
                                {formatearDuracionLegible(config?.intervalo_minutos || 90)})
                            </label>
                            {cargandoDisp ? (
                                <span className="text-[11px] font-semibold text-amber-600 animate-pulse">
                                    Consultando agenda...
                                </span>
                            ) : (
                                <span
                                    className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                                        cantidadLibres > 0
                                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                            : 'bg-rose-50 text-rose-700 border border-rose-200'
                                    }`}
                                >
                                    {cantidadLibres}{' '}
                                    {cantidadLibres === 1 ? 'disponible' : 'disponibles'}
                                </span>
                            )}
                        </div>

                        {errorDisp && (
                            <p className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-2.5 mb-2">
                                {errorDisp}
                            </p>
                        )}

                        {diaCerrado.cerrado && (
                            <p className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-2.5 mb-2">
                                ⚠️ Este día figura cerrado ({diaCerrado.motivo || 'Sin atención'}).
                                Solo asigná un turno si es una excepción manual.
                            </p>
                        )}

                        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                            {horariosDia.map(h => {
                                const ocupado = ocupadosSet.has(h)
                                const pasado = esHorarioPasado(h)
                                const deshabilitado = ocupado || pasado || cargandoDisp
                                const seleccionado = horario === h && !deshabilitado

                                return (
                                    <button
                                        key={h}
                                        type="button"
                                        disabled={deshabilitado}
                                        onClick={() => setHorario(h)}
                                        className={`py-2.5 px-2 rounded-xl text-xs font-bold border transition flex flex-col items-center justify-center ${
                                            ocupado
                                                ? 'bg-rose-50/70 text-rose-400 border-rose-200/80 cursor-not-allowed'
                                                : pasado
                                                  ? 'bg-stone-100 text-stone-400 border-stone-200 cursor-not-allowed'
                                                  : seleccionado
                                                    ? 'bg-emerald-600 text-white border-emerald-700 shadow-sm cursor-pointer ring-2 ring-emerald-200'
                                                    : 'bg-white text-stone-800 border-stone-200 hover:bg-emerald-50 hover:border-emerald-300 cursor-pointer'
                                        }`}
                                    >
                                        <span className={ocupado || pasado ? 'line-through' : ''}>
                                            {h} hs
                                        </span>
                                        <span
                                            className={`text-[9px] font-extrabold uppercase mt-0.5 ${
                                                ocupado
                                                    ? 'text-rose-500'
                                                    : pasado
                                                      ? 'text-stone-400'
                                                      : seleccionado
                                                        ? 'text-emerald-100'
                                                        : 'text-emerald-600'
                                            }`}
                                        >
                                            {ocupado
                                                ? 'Ocupado'
                                                : pasado
                                                  ? 'Pasado'
                                                  : seleccionado
                                                    ? 'Elegido'
                                                    : 'Libre'}
                                        </span>
                                    </button>
                                )
                            })}
                        </div>

                        {!cargandoDisp && cantidadLibres === 0 && (
                            <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-2.5 mt-2 text-center">
                                No quedan horarios libres en esta fecha. Elegí otro día.
                            </p>
                        )}

                        {/* Turno Largo (ocupa 2 bloques) */}
                        <label className="mt-2.5 flex items-center justify-between gap-2 bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 cursor-pointer">
                            <div className="flex items-center gap-2">
                                <input
                                    type="checkbox"
                                    checked={ocupaBloqueSiguiente}
                                    onChange={e => setOcupaBloqueSiguiente(e.target.checked)}
                                    className="w-4 h-4 accent-emerald-600 rounded"
                                />
                                <span className="text-xs font-bold text-stone-700">
                                    Turno largo (ocupa 2 bloques consecutivos)
                                </span>
                            </div>
                            {ocupaBloqueSiguiente && horario && (
                                <span
                                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                        infoBloqueSiguiente.disponible
                                            ? 'bg-emerald-100 text-emerald-800'
                                            : 'bg-rose-100 text-rose-700'
                                    }`}
                                >
                                    {infoBloqueSiguiente.disponible
                                        ? `+ ${infoBloqueSiguiente.siguiente} hs libre`
                                        : 'Bloque sig. no disponible'}
                                </span>
                            )}
                        </label>
                    </div>

                    {/* 4. Servicio Principal */}
                    <div>
                        <label className="block text-xs font-bold text-stone-600 uppercase mb-1">
                            Servicio Principal
                        </label>
                        <select
                            required
                            value={servicio}
                            onChange={e => setServicio(e.target.value)}
                            className="w-full p-3 rounded-xl border border-stone-200 text-sm font-semibold text-stone-900 bg-white focus:outline-none focus:border-emerald-500"
                        >
                            {Object.entries(serviciosPorCategoria).map(([cat, items]) => (
                                <optgroup key={cat} label={cat}>
                                    {items.map(s => {
                                        const val = formatearOpcionServicio(s.nombre, s.precio)
                                        return (
                                            <option key={s.id} value={val}>
                                                {val}
                                            </option>
                                        )
                                    })}
                                </optgroup>
                            ))}
                        </select>
                    </div>

                    {/* 5. Adicionales & Nail Art (Selector desplegable compacto + chips seleccionados) */}
                    <div>
                        <div className="flex items-center justify-between mb-1">
                            <label className="text-xs font-bold text-stone-600 uppercase flex items-center gap-1">
                                <Sparkles className="w-3.5 h-3.5 text-rose-500" />
                                Adicionales &amp; Nail Art (Opcional)
                            </label>
                            {adicionales.length > 0 && (
                                <span className="text-[11px] font-bold text-rose-600">
                                    {adicionales.length} selec. · +$
                                    {calculo.extra.toLocaleString('es-AR')}
                                </span>
                            )}
                        </div>
                        <select
                            value=""
                            onChange={e => {
                                const val = e.target.value
                                if (val && !adicionales.includes(val)) {
                                    setAdicionales(prev => [...prev, val])
                                }
                            }}
                            className="w-full p-2.5 rounded-xl border border-stone-200 text-xs sm:text-sm font-semibold text-stone-700 bg-white focus:outline-none focus:border-rose-400 cursor-pointer"
                        >
                            <option value="">
                                {adicionales.length === 0
                                    ? '— Seleccionar adicional o decoración (opcional) —'
                                    : '+ Agregar otro adicional...'}
                            </option>
                            {ADICIONALES_CATALOGO.filter(a => !adicionales.includes(a.id)).map(
                                adic => (
                                    <option key={adic.id} value={adic.id}>
                                        {adic.label} (+${adic.precio.toLocaleString('es-AR')})
                                    </option>
                                )
                            )}
                        </select>

                        {adicionales.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 mt-2">
                                {adicionales.map(id => {
                                    const adic = ADICIONALES_CATALOGO.find(a => a.id === id)
                                    if (!adic) return null
                                    return (
                                        <span
                                            key={id}
                                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold"
                                        >
                                            <span>
                                                {adic.label} (+${adic.precio.toLocaleString('es-AR')})
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => toggleAdicional(id)}
                                                aria-label={`Quitar ${adic.label}`}
                                                className="text-rose-500 hover:text-rose-800 font-black cursor-pointer leading-none"
                                            >
                                                ×
                                            </button>
                                        </span>
                                    )
                                })}
                            </div>
                        )}
                    </div>

                    {/* 6. Descuento & Cobro / Seña */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="bg-stone-50/90 border border-stone-200/80 rounded-2xl p-3 space-y-2">
                            <label className="block text-[11px] font-bold text-stone-600 uppercase">
                                Descuento (%)
                            </label>
                            <div className="flex flex-wrap gap-1">
                                {[0, 10, 15, 20, 100].map(pct => (
                                    <button
                                        key={pct}
                                        type="button"
                                        onClick={() => {
                                            setDescuento(pct)
                                            if (pct === 100) {
                                                setEstadoPago('pagado_total')
                                            } else if (pct === 0) {
                                                setDescuentoMotivo('')
                                            }
                                        }}
                                        className={`px-2 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                                            descuento === pct
                                                ? 'bg-amber-500 text-white border-amber-600'
                                                : 'bg-white text-stone-700 border-stone-200 hover:bg-amber-50'
                                        }`}
                                    >
                                        {pct === 0 ? 'Sin desc.' : `${pct}%`}
                                    </button>
                                ))}
                            </div>
                            {descuento > 0 && (
                                <input
                                    type="text"
                                    value={descuentoMotivo}
                                    onChange={e => setDescuentoMotivo(e.target.value)}
                                    placeholder="Motivo (Ej: Cumpleaños, Fidelidad)"
                                    className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-xs text-stone-800"
                                />
                            )}
                        </div>

                        <div className="bg-stone-50/90 border border-stone-200/80 rounded-2xl p-3 space-y-2">
                            <label className="block text-[11px] font-bold text-stone-600 uppercase">
                                Estado y Medio de Pago
                            </label>
                            <select
                                value={estadoPago}
                                onChange={e =>
                                    setEstadoPago(
                                        e.target.value as
                                            | 'pendiente'
                                            | 'pagado_sena'
                                            | 'pagado_total'
                                    )
                                }
                                className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-xs font-bold text-stone-800"
                            >
                                <option value="pendiente">⏳ Sin cobro aún (Pendiente)</option>
                                <option value="pagado_sena">
                                    ✨ Seña 50% cobrada (${calculo.sena50.toLocaleString('es-AR')})
                                </option>
                                <option value="pagado_total">
                                    ✅ Pagado Total (${calculo.totalFinal.toLocaleString('es-AR')})
                                </option>
                            </select>
                            <select
                                value={metodoPago}
                                onChange={e => {
                                    const val = e.target.value as
                                        | 'local'
                                        | 'transferencia'
                                        | 'mp'
                                        | 'voucher'
                                    setMetodoPago(val)
                                    if (val === 'voucher') {
                                        setEstadoPago('pagado_total')
                                        if (giftCardsActivasCliente.length === 1) {
                                            setGiftCardIdSel(giftCardsActivasCliente[0].id)
                                        }
                                    } else {
                                        setGiftCardIdSel('')
                                    }
                                }}
                                className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-xs font-semibold text-stone-700"
                            >
                                <option value="local">💵 Efectivo en salón</option>
                                <option value="transferencia">🏦 Transferencia Bancaria</option>
                                <option value="mp">💳 Mercado Pago</option>
                                <option value="voucher">🎁 Gift Card / Voucher</option>
                            </select>
                            {metodoPago === 'voucher' && giftCardsActivasCliente.length > 0 && (
                                <select
                                    value={giftCardIdSel}
                                    onChange={e => setGiftCardIdSel(e.target.value)}
                                    className="w-full px-2.5 py-1.5 rounded-lg border border-pink-300 bg-pink-50/70 text-xs font-bold text-pink-900"
                                >
                                    <option value="">Seleccioná Gift Card a canjear...</option>
                                    {giftCardsActivasCliente.map(gc => (
                                        <option key={gc.id} value={gc.id}>
                                            🎁 {gc.codigo} · {gc.servicio}
                                        </option>
                                    ))}
                                </select>
                            )}
                        </div>
                    </div>

                    {/* 7. Notas del turno + Política */}
                    <div className="space-y-2">
                        <textarea
                            rows={2}
                            value={notasTurno}
                            onChange={e => setNotasTurno(e.target.value)}
                            placeholder="Notas para este turno (diseño pedido, color, referencia, observaciones)..."
                            className="w-full p-2.5 rounded-xl border border-stone-200 text-xs text-stone-800 bg-white focus:outline-none focus:border-emerald-500"
                        />
                        <label className="flex items-center gap-2 text-xs text-stone-600 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={politicaAceptada}
                                onChange={e => setPoliticaAceptada(e.target.checked)}
                                className="w-4 h-4 accent-emerald-600 rounded"
                            />
                            <span className="font-medium">
                                Política de Reserva y Seña informada/aceptada por la clienta
                            </span>
                        </label>
                    </div>

                    {/* 8. Resumen Económico en Vivo */}
                    <div className="rounded-2xl bg-gradient-to-r from-emerald-50/90 to-teal-50/70 border border-emerald-200/80 p-3.5 flex items-center justify-between gap-3">
                        <div className="text-xs space-y-0.5 text-emerald-950">
                            <p className="font-bold">
                                Resumen del Turno
                                {horario && (
                                    <span className="ml-1.5 font-normal text-emerald-700">
                                        ({fecha.split('-').reverse().join('/')} · {horario} hs)
                                    </span>
                                )}
                            </p>
                            <p className="text-[11px] text-emerald-800">
                                Base ${calculo.base.toLocaleString('es-AR')}
                                {calculo.extra > 0 &&
                                    ` + Adic. $${calculo.extra.toLocaleString('es-AR')}`}
                                {calculo.descMonto > 0 &&
                                    ` − Desc. $${calculo.descMonto.toLocaleString('es-AR')}`}
                            </p>
                            {estadoPago === 'pagado_sena' && (
                                <p className="text-[11px] font-bold text-indigo-700">
                                    Abona seña ${calculo.abonado.toLocaleString('es-AR')} · Resta $
                                    {calculo.saldo.toLocaleString('es-AR')}
                                </p>
                            )}
                        </div>
                        <div className="text-right shrink-0">
                            <span className="text-[10px] font-bold uppercase text-emerald-700 block">
                                Total Final
                            </span>
                            <span className="text-xl font-black text-emerald-900">
                                ${calculo.totalFinal.toLocaleString('es-AR')}
                            </span>
                        </div>
                    </div>
                </form>
            ) : null}
        </BottomSheetModal>
    )
}
