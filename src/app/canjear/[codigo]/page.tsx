'use client'

import React, { useEffect, useState, useMemo, useCallback, useRef } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { toast, Toaster } from 'sonner'
import {
    Gift,
    Calendar,
    Clock,
    Sparkles,
    CheckCircle2,
    MapPin,
    User,
    Phone,
    Cake,
    AlertTriangle,
    ArrowRight
} from 'lucide-react'
import CalendarioReserva from '@/components/CalendarioReserva'
import PlanillaSaludWidget from '@/components/PlanillaSaludWidget'
import WhatsAppActionPrompt, { abrirWhatsAppSeguro } from '@/components/ui/WhatsAppActionPrompt'
import {
    ADICIONALES_CATALOGO,
    calcularTotalAdicionales,
    esServicioPrincipal,
    formatearDuracionLegible,
    formatearOpcionServicio,
    getFinMesesSiguientesArgentina,
    getHoyArgentina,
    obtenerLabelsAdicionales
} from '@/lib/utils'
import {
    construirUrlWhatsApp,
    renderizarPlantillaWhatsApp
} from '@/lib/whatsapp-templates'
import { suscribirCambiosRealtime } from '@/lib/realtime'
import type { DisponibilidadDia } from '@/lib/reservas-server'

interface GiftCardPublica {
    id: string
    codigo: string
    para_nombre: string
    de_parte_de?: string
    servicio: string
    es_a_eleccion: boolean
    adicionales: string[]
    adicionales_labels: string[]
    valido_hasta: string
    pagado: boolean
    cobro_pendiente_eleccion: boolean
    fecha_turno?: string
    horario_turno?: string
    reserva_codigo?: string
}

interface ServicioItem {
    id: number
    nombre: string
    categoria: string
    precio: number
}

export default function CanjearGiftCardPage() {
    const params = useParams<{ codigo: string }>()
    const codigoParam = (params?.codigo || '').trim().toUpperCase()

    const [loading, setLoading] = useState(true)
    const [valida, setValida] = useState(false)
    const [yaTieneTurno, setYaTieneTurno] = useState(false)
    const [motivoError, setMotivoError] = useState('')
    const [gc, setGc] = useState<GiftCardPublica | null>(null)

    const [config, setConfig] = useState<any>(null)
    const [servicios, setServicios] = useState<ServicioItem[]>([])
    const [disponibilidad, setDisponibilidad] = useState<Record<string, DisponibilidadDia>>({})
    const [loadingDisp, setLoadingDisp] = useState(false)

    // Formulario de canje
    const [nombre, setNombre] = useState('')
    const [celular, setCelular] = useState('')
    const [nacDia, setNacDia] = useState('')
    const [nacMes, setNacMes] = useState('')
    const [nacAnio, setNacAnio] = useState('')
    const [servicioElegido, setServicioElegido] = useState('')
    const [adicionalesSel, setAdicionalesSel] = useState<string[]>([])
    const [fecha, setFecha] = useState('')
    const [horario, setHorario] = useState('')
    const [aceptoPolitica, setAceptoPolitica] = useState(true)
    const [enviando, setEnviando] = useState(false)
    const enviandoRef = useRef(false)
    const turnoCreadoRef = useRef(false)

    // Confirmación (con seguimiento en vivo del estado: pendiente -> confirmado)
    const [turnoCreado, setTurnoCreado] = useState<{
        id: number
        codigo: string
        fecha: string
        horario: string
        servicio: string
        estado: 'pendiente' | 'confirmado'
    } | null>(null)
    const [wppPromptOpen, setWppPromptOpen] = useState(false)
    const [wppBloqueado, setWppBloqueado] = useState(false)
    const [wppEnviado, setWppEnviado] = useState(false)

    const hoyArg = useMemo(() => getHoyArgentina(), [])
    const mesesVisibles = Number(config?.meses_visibles_cliente || 2)
    const maxFechaAgenda = useMemo(
        () => getFinMesesSiguientesArgentina(mesesVisibles),
        [mesesVisibles]
    )
    const maxFechaEfectiva = useMemo(() => {
        if (gc?.valido_hasta && gc.valido_hasta < maxFechaAgenda) {
            return gc.valido_hasta
        }
        return maxFechaAgenda
    }, [gc?.valido_hasta, maxFechaAgenda])

    const serviciosPrincipales = useMemo(
        () => servicios.filter(s => esServicioPrincipal(s)),
        [servicios]
    )

    const gruposServicios = useMemo(() => {
        const g: Record<string, ServicioItem[]> = {}
        for (const s of serviciosPrincipales) {
            if (!g[s.categoria]) g[s.categoria] = []
            g[s.categoria].push(s)
        }
        return g
    }, [serviciosPrincipales])

    const aniosDisponibles = useMemo(() => {
        const arr: number[] = []
        const actual = new Date().getFullYear()
        for (let y = actual - 12; y >= 1940; y--) arr.push(y)
        return arr
    }, [])

    const cargarDatos = useCallback(async () => {
        if (!codigoParam) return
        setLoading(true)
        try {
            const [gcRes, cfgRes, srvRes] = await Promise.all([
                fetch(`/api/gift-cards/validar?codigo=${encodeURIComponent(codigoParam)}`, {
                    cache: 'no-store'
                }),
                fetch('/api/config', { cache: 'no-store' }),
                fetch('/api/servicios', { cache: 'no-store' })
            ])
            const gcData = await gcRes.json()
            const cfgData = cfgRes.ok ? await cfgRes.json() : {}
            const srvData = srvRes.ok ? await srvRes.json() : []

            setConfig(cfgData)
            const listaSrv: ServicioItem[] = Array.isArray(srvData) ? srvData : []
            setServicios(listaSrv)

            if (gcData.giftCard) {
                const card: GiftCardPublica = gcData.giftCard
                setGc(card)
                setNombre(card.para_nombre || '')
                if (Array.isArray(card.adicionales) && card.adicionales.length > 0) {
                    setAdicionalesSel(card.adicionales)
                }
                if (!card.es_a_eleccion && card.servicio) {
                    const match = listaSrv.find(
                        s =>
                            s.nombre.trim().toLowerCase() ===
                            card.servicio.trim().toLowerCase()
                    )
                    if (match) {
                        setServicioElegido(formatearOpcionServicio(match.nombre, match.precio))
                    }
                }
            }

            setValida(Boolean(gcData.valida))
            setYaTieneTurno(Boolean(gcData.ya_tiene_turno))
            setMotivoError(gcData.motivo || '')

            if (gcData.valida && gcData.giftCard) {
                const mesesCfg = Number(cfgData?.meses_visibles_cliente || 2)
                const maxAg = getFinMesesSiguientesArgentina(mesesCfg)
                const hasta =
                    gcData.giftCard.valido_hasta && gcData.giftCard.valido_hasta < maxAg
                        ? gcData.giftCard.valido_hasta
                        : maxAg
                setLoadingDisp(true)
                try {
                    const dRes = await fetch(
                        `/api/disponibilidad?desde=${hoyArg}&hasta=${hasta}`,
                        { cache: 'no-store' }
                    )
                    if (dRes.ok) {
                        const dData = await dRes.json()
                        setDisponibilidad(dData.dias || {})
                    }
                } catch {}
                setLoadingDisp(false)
            }
        } catch {
            setMotivoError('Error de conexión al consultar tu Gift Card.')
        } finally {
            setLoading(false)
        }
    }, [codigoParam, hoyArg])

    useEffect(() => {
        cargarDatos()
    }, [cargarDatos])

    // Actualizar disponibilidad de la agenda en tiempo real mientras la agasajada elige su turno
    useEffect(() => {
        if (!valida || turnoCreado) return
        const unsub = suscribirCambiosRealtime(evento => {
            if (enviandoRef.current || turnoCreadoRef.current) return
            if (
                [
                    'reservas',
                    'reserva_nueva',
                    'reserva_actualizada',
                    'reserva_eliminada',
                    'config',
                    'gift_card_actualizada'
                ].includes(evento.tipo)
            ) {
                fetch(`/api/disponibilidad?desde=${hoyArg}&hasta=${maxFechaEfectiva}`, {
                    cache: 'no-store'
                })
                    .then(r => (r.ok ? r.json() : null))
                    .then(d => {
                        if (enviandoRef.current || turnoCreadoRef.current) return
                        if (d?.dias) {
                            setDisponibilidad(d.dias)
                            if (fecha && horario && d.dias[fecha]) {
                                const ahoraOcupado = (d.dias[fecha].ocupados || []).some(
                                    (o: { horario: string }) =>
                                        o.horario.substring(0, 5) === horario
                                )
                                if (ahoraOcupado) {
                                    setHorario('')
                                    toast.warning(
                                        'Ese horario acaba de ser tomado por otra clienta. Por favor elegí otro disponible.'
                                    )
                                }
                            }
                        }
                    })
                    .catch(() => {})
            }
        })
        return () => unsub()
    }, [valida, turnoCreado, hoyArg, maxFechaEfectiva, fecha, horario])

    // Sincronizar en tiempo real cuando la dueña confirma (o se auto-confirma) el turno recién solicitado
    useEffect(() => {
        if (!turnoCreado || turnoCreado.estado === 'confirmado') return
        let activo = true
        const consultarEstado = async () => {
            try {
                const res = await fetch(
                    `/api/mi-turno/${encodeURIComponent(turnoCreado.codigo)}?t=${Date.now()}`,
                    { cache: 'no-store' }
                )
                if (!res.ok || !activo) return
                const data = await res.json()
                if (data?.turno?.estado === 'confirmado') {
                    setTurnoCreado(prev =>
                        prev ? { ...prev, estado: 'confirmado' } : null
                    )
                    toast.success('✅ ¡El salón confirmó tu turno de Gift Card!')
                }
            } catch {}
        }
        const unsub = suscribirCambiosRealtime(evento => {
            if (
                ['reservas', 'reserva_actualizada', 'gift_card_actualizada'].includes(
                    evento.tipo
                )
            ) {
                consultarEstado()
            }
        })
        const poll = setInterval(() => {
            if (typeof document !== 'undefined' && !document.hidden) {
                consultarEstado()
            }
        }, 12000)
        return () => {
            activo = false
            unsub()
            clearInterval(poll)
        }
    }, [turnoCreado?.codigo, turnoCreado?.estado])

    const infoDia = fecha ? disponibilidad[fecha] : undefined
    const adicionalesExtra = useMemo(() => {
        if (!gc) return adicionalesSel
        return adicionalesSel.filter(id => !(gc.adicionales || []).includes(id))
    }, [adicionalesSel, gc])
    const montoExtrasFueraGc = useMemo(
        () => calcularTotalAdicionales(adicionalesExtra),
        [adicionalesExtra]
    )

    const handleConfirmar = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!gc) return
        if (!nombre.trim() || nombre.trim().length < 2) {
            toast.error('Por favor ingresá tu nombre y apellido.')
            return
        }
        if (celular.replace(/\D/g, '').length < 8) {
            toast.error('Por favor ingresá tu número de WhatsApp (mín. 8 dígitos).')
            return
        }
        if (!servicioElegido) {
            toast.error('Por favor elegí el servicio de manicuría que deseás realizar.')
            return
        }
        if (!fecha || !horario) {
            toast.error('Por favor seleccioná un día y un horario disponible en el calendario.')
            return
        }

        const fechaNacimiento =
            nacDia && nacMes && nacAnio ? `${nacAnio}-${nacMes}-${nacDia}` : ''

        enviandoRef.current = true
        setEnviando(true)
        try {
            const res = await fetch('/api/reservas', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    nombre: nombre.trim(),
                    celular: celular.replace(/\D/g, ''),
                    fecha_nacimiento: fechaNacimiento,
                    servicio: servicioElegido,
                    adicionales: adicionalesSel,
                    fecha,
                    horario,
                    metodo_pago: 'local',
                    acepto_politica: aceptoPolitica,
                    tiene_voucher: true,
                    gift_card_codigo: gc.codigo
                })
            })
            const data = await res.json()
            if (!res.ok) {
                enviandoRef.current = false
                toast.error(data.error || 'No se pudo confirmar tu turno.')
                setEnviando(false)
                return
            }

            turnoCreadoRef.current = true
            setTurnoCreado({
                id: data.id,
                codigo: data.codigo,
                fecha,
                horario,
                servicio: servicioElegido.replace(/\s*\(\$[\d.,]+\)\s*$/, '').trim(),
                estado: data.estado === 'confirmado' ? 'confirmado' : 'pendiente'
            })
            toast.success('¡Solicitud de turno con Gift Card enviada! Aguardá la confirmación del salón 🎁')
        } catch {
            enviandoRef.current = false
            toast.error('Error de conexión al agendar tu turno.')
        } finally {
            enviandoRef.current = false
            setEnviando(false)
        }
    }

    const wppPayload = () => {
        const negocio = config?.nombre_negocio || 'Pintaditas Nails Art'
        const numero = config?.whatsapp_numero || '5493813013850'
        const origin = typeof window !== 'undefined' ? window.location.origin : ''
        const fechaLatam = (turnoCreado?.fecha || fecha).split('-').reverse().join('/')
        const srvLimpio = (turnoCreado?.servicio || servicioElegido)
            .replace(/\s*\(\$[\d.,]+\)\s*$/, '')
            .trim()
        const labelsAdic = obtenerLabelsAdicionales(adicionalesSel)
        const lineaAdic =
            labelsAdic.length > 0 ? `\n• *Adicionales:* ${labelsAdic.join(', ')}` : ''
        const labelsExtra = obtenerLabelsAdicionales(adicionalesExtra)
        const notaExtra =
            labelsExtra.length > 0
                ? ` · Extras fuera del regalo a abonar en salón: ${labelsExtra.join(', ')} ($${montoExtrasFueraGc.toLocaleString('es-AR')})`
                : ''
        const linkSeg = turnoCreado?.codigo
            ? `\n📲 *Ver o gestionar mi turno:* ${origin}/mi-turno/${turnoCreado.codigo}`
            : ''

        const msg = renderizarPlantillaWhatsApp(
            'solicitud_web_turno',
            {
                nombre: nombre.trim() || gc?.para_nombre || 'Clienta',
                negocio,
                servicio: srvLimpio,
                adicionales: lineaAdic,
                total: `\n• *Modalidad:* 🎁 Gift Card ${gc?.codigo || codigoParam} (Cubierto por regalo)${notaExtra}`,
                fecha: fechaLatam,
                horario: turnoCreado?.horario || horario,
                link: linkSeg
            },
            config?.plantillas_whatsapp
        )
        return {
            url: construirUrlWhatsApp(numero, msg),
            texto: msg
        }
    }

    const direccionSalon =
        config?.cms?.footer?.ubicacion ||
        config?.cms?.footer?.direccion ||
        config?.direccion ||
        'Bartolomé Mitre 155, B° 25 de Mayo • Lules, Tucumán'
    const nombreNegocio = config?.nombre_negocio || 'Pintaditas Nails Art'

    if (loading) {
        return (
            <main className="min-h-screen bg-gradient-to-br from-[#F9ECE6] via-[#FDF8F5] to-[#F5E4DC] flex items-center justify-center p-6">
                <div className="bg-white/95 rounded-3xl p-8 shadow-xl border border-rose-200/80 text-center max-w-md w-full">
                    <div className="w-12 h-12 rounded-full border-4 border-rose-200 border-t-rose-500 animate-spin mx-auto mb-4" />
                    <p className="font-bold text-stone-800">Validando tu Gift Card...</p>
                </div>
            </main>
        )
    }

    return (
        <main className="min-h-screen bg-gradient-to-br from-[#F9ECE6] via-[#FDF8F5] to-[#F5E4DC] py-10 px-4 sm:px-6">
            <Toaster position="top-center" richColors />

            <div className="max-w-4xl mx-auto">
                {/* Cabecera de marca */}
                <div className="text-center mb-6">
                    <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-rose-100 border border-rose-200 text-rose-700 text-[11px] font-black uppercase tracking-widest mb-2">
                        <Gift className="w-3.5 h-3.5" /> Canje de Gift Card · {nombreNegocio}
                    </span>
                </div>

                {/* Estado: Solicitud enviada / Confirmada en tiempo real */}
                {turnoCreado ? (
                    <div
                        className={`bg-white/95 rounded-[2rem] p-7 sm:p-10 shadow-xl border text-center max-w-xl mx-auto space-y-5 ${
                            turnoCreado.estado === 'confirmado'
                                ? 'border-emerald-200'
                                : 'border-amber-200'
                        }`}
                    >
                        <div
                            className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto border ${
                                turnoCreado.estado === 'confirmado'
                                    ? 'bg-emerald-100 text-emerald-600 border-emerald-200'
                                    : 'bg-amber-100 text-amber-600 border-amber-200'
                            }`}
                        >
                            {turnoCreado.estado === 'confirmado' ? (
                                <CheckCircle2 className="w-9 h-9" />
                            ) : (
                                <Clock className="w-9 h-9" />
                            )}
                        </div>
                        <div>
                            <span
                                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider border mb-2 ${
                                    turnoCreado.estado === 'confirmado'
                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                        : 'bg-amber-50 text-amber-800 border-amber-300'
                                }`}
                            >
                                {turnoCreado.estado === 'confirmado'
                                    ? '✅ Turno de Gift Card Confirmado'
                                    : '⏳ Pendiente de confirmación del salón'}
                            </span>
                            <h1 className="font-editorial text-3xl font-bold text-stone-900">
                                {turnoCreado.estado === 'confirmado'
                                    ? '¡Tu turno de regalo está confirmado!'
                                    : '¡Recibimos tu solicitud de turno con Gift Card!'}
                            </h1>
                            <p className="text-sm text-stone-600 mt-1">
                                {turnoCreado.estado === 'confirmado' ? (
                                    <>
                                        Te esperamos en <strong>{nombreNegocio}</strong> para
                                        mimarte 🌸
                                    </>
                                ) : (
                                    <>
                                        Tu horario quedó reservado temporalmente en{' '}
                                        <strong>{nombreNegocio}</strong>. Aguardá la confirmación de
                                        la profesional (esta pantalla se actualizará
                                        automáticamente).
                                    </>
                                )}
                            </p>
                        </div>

                        <div className="bg-rose-50/70 border border-rose-200 rounded-2xl p-4 text-left text-sm space-y-1.5">
                            <p>
                                <strong>🎁 Gift Card:</strong>{' '}
                                <span className="font-mono font-bold text-rose-700">
                                    {gc?.codigo}
                                </span>
                            </p>
                            <p>
                                <strong>💅 Servicio:</strong> {turnoCreado.servicio}
                            </p>
                            <p>
                                <strong>📅 Fecha y horario:</strong>{' '}
                                {turnoCreado.fecha.split('-').reverse().join('/')} a las{' '}
                                {turnoCreado.horario} hs
                            </p>
                            <p>
                                <strong>📍 Salón:</strong> {direccionSalon}
                            </p>
                            {adicionalesExtra.length > 0 && (
                                <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-3 mt-2 space-y-1">
                                    <p className="font-bold">
                                        ✨ Extras fuera de tu Gift Card:{' '}
                                        {obtenerLabelsAdicionales(adicionalesExtra).join(', ')}
                                    </p>
                                    <p className="font-black text-amber-950">
                                        💰 Total extras a abonar en el salón: $
                                        {montoExtrasFueraGc.toLocaleString('es-AR')}
                                    </p>
                                </div>
                            )}
                        </div>

                        <PlanillaSaludWidget
                            celular={celular}
                            nombre={nombre}
                            codigoTurno={turnoCreado.codigo}
                        />

                        <div className="flex flex-col gap-3">
                            <button
                                type="button"
                                onClick={() => {
                                    const { url } = wppPayload()
                                    const { bloqueado } = abrirWhatsAppSeguro(url)
                                    setWppBloqueado(bloqueado)
                                    setWppPromptOpen(true)
                                }}
                                className="w-full py-3.5 px-6 rounded-2xl bg-[#25D366] hover:bg-[#20b857] text-white font-bold text-sm shadow-md transition cursor-pointer"
                            >
                                {wppEnviado
                                    ? '✓ Aviso enviado por WhatsApp (Volver a abrir)'
                                    : '📲 Avisar al salón por WhatsApp'}
                            </button>

                            <Link
                                href={`/mi-turno/${turnoCreado.codigo}`}
                                className="w-full py-3 px-6 rounded-2xl bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 font-bold text-sm transition inline-flex items-center justify-center gap-2"
                            >
                                Ver comprobante de mi turno <ArrowRight className="w-4 h-4" />
                            </Link>
                        </div>

                        <WhatsAppActionPrompt
                            isOpen={wppPromptOpen}
                            titulo="Avisar turno de Gift Card"
                            destinatario={nombreNegocio}
                            wppUrl={wppPayload().url}
                            mensajeTexto={wppPayload().texto}
                            popupBloqueado={wppBloqueado}
                            confirmLabel="✓ Ya lo envié"
                            cancelLabel="✕ Cerrar"
                            onConfirm={() => {
                                setWppEnviado(true)
                                setWppPromptOpen(false)
                            }}
                            onCancel={() => setWppPromptOpen(false)}
                        />
                    </div>
                ) : !valida ? (
                    /* Estado: Inválida, vencida, canjeada o ya tiene turno */
                    <div className="bg-white/95 rounded-[2rem] p-7 sm:p-10 shadow-xl border border-rose-200 text-center max-w-lg mx-auto space-y-5">
                        <div
                            className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto border ${
                                yaTieneTurno
                                    ? 'bg-emerald-100 text-emerald-600 border-emerald-200'
                                    : 'bg-amber-100 text-amber-600 border-amber-200'
                            }`}
                        >
                            {yaTieneTurno ? (
                                <Calendar className="w-8 h-8" />
                            ) : (
                                <AlertTriangle className="w-8 h-8" />
                            )}
                        </div>
                        <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-stone-900">
                            {yaTieneTurno
                                ? `¡Hola ${gc?.para_nombre || ''}! Tu turno ya está agendado`
                                : 'No pudimos habilitar esta Gift Card'}
                        </h1>
                        <p className="text-sm text-stone-600">{motivoError}</p>

                        {yaTieneTurno && gc?.reserva_codigo && (
                            <Link
                                href={`/mi-turno/${gc.reserva_codigo}`}
                                className="w-full py-3.5 px-6 rounded-2xl bg-gradient-to-r from-rose-500 to-pink-600 text-white font-bold text-sm shadow-md inline-flex items-center justify-center gap-2"
                            >
                                Ver o gestionar mi turno <ArrowRight className="w-4 h-4" />
                            </Link>
                        )}

                        <div className="pt-2">
                            <Link
                                href="/"
                                className="text-xs font-bold text-stone-500 hover:text-rose-600 underline"
                            >
                                ← Ir a la página principal de {nombreNegocio}
                            </Link>
                        </div>
                    </div>
                ) : (
                    /* Estado: Gift Card válida → Flujo exclusivo de elección de fecha y horario */
                    <div className="space-y-6">
                        {/* Tarjeta de bienvenida personalizada (SIN precios) */}
                        <div className="bg-gradient-to-r from-rose-600 via-pink-600 to-orange-500 rounded-[2rem] p-6 sm:p-8 text-white shadow-xl relative overflow-hidden">
                            <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                <div>
                                    <span className="inline-block px-3 py-1 rounded-full bg-white/20 backdrop-blur-sm text-xs font-mono font-black tracking-wider mb-2">
                                        {gc?.codigo}
                                    </span>
                                    <h1 className="font-editorial text-3xl sm:text-4xl font-bold leading-tight">
                                        ¡Hola {gc?.para_nombre}! ✨
                                    </h1>
                                    <p className="text-rose-50 text-sm mt-1">
                                        {gc?.de_parte_de
                                            ? `${gc.de_parte_de} te regaló una experiencia especial en ${nombreNegocio}.`
                                            : `Tenés una Gift Card de regalo esperándote en ${nombreNegocio}.`}
                                    </p>
                                </div>
                                <div className="bg-white/15 backdrop-blur-md border border-white/25 rounded-2xl p-4 text-xs space-y-1 shrink-0">
                                    <p>
                                        <strong>Vale por:</strong> {gc?.servicio}
                                    </p>
                                    <p>
                                        <strong>Válido hasta:</strong>{' '}
                                        {gc?.valido_hasta.split('-').reverse().join('/')}
                                    </p>
                                    <p className="flex items-center gap-1 text-rose-100 pt-0.5">
                                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                                        {direccionSalon}
                                    </p>
                                </div>
                            </div>
                        </div>

                        <form
                            onSubmit={handleConfirmar}
                            className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
                        >
                            {/* Columna Izquierda: Calendario Mensual Visual + Horarios Disponibles */}
                            <div className="lg:col-span-7 bg-white/95 rounded-[2rem] p-6 sm:p-7 shadow-xl border border-rose-200/80 space-y-5">
                                <div>
                                    <h2 className="text-lg font-black text-stone-900 flex items-center gap-2">
                                        <Calendar className="w-5 h-5 text-rose-500" />
                                        1. Elegí tu día y horario disponible
                                    </h2>
                                    <p className="text-xs text-stone-500 mt-0.5">
                                        Mostramos en tiempo real los días y horarios libres de nuestra
                                        agenda (vigente hasta el{' '}
                                        {gc?.valido_hasta.split('-').reverse().join('/')}).
                                    </p>
                                </div>

                                <CalendarioReserva
                                    fechaSeleccionada={fecha}
                                    onSelectFecha={f => {
                                        setFecha(f)
                                        setHorario('')
                                    }}
                                    disponibilidadPorDia={disponibilidad}
                                    hoy={hoyArg}
                                    maxFecha={maxFechaEfectiva}
                                    mesesVisibles={mesesVisibles}
                                    loading={loadingDisp}
                                />

                                <div className="pt-2 border-t border-stone-100">
                                    <h3 className="text-sm font-bold text-stone-800 flex items-center gap-1.5 mb-3">
                                        <Clock className="w-4 h-4 text-rose-500" />
                                        Horarios disponibles (turnos de{' '}
                                        {formatearDuracionLegible(
                                            Number(config?.intervalo_minutos || 90)
                                        )}
                                        )
                                    </h3>

                                    {!fecha ? (
                                        <p className="text-xs text-stone-500 bg-stone-50 border border-stone-200 rounded-xl p-3.5 text-center">
                                            👆 Tocá un día disponible en el calendario para ver sus
                                            horarios libres.
                                        </p>
                                    ) : infoDia?.cerrado ? (
                                        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3.5 text-center font-semibold">
                                            Este día no tiene atención ({infoDia.motivo || 'Cerrado'}).
                                        </p>
                                    ) : (
                                        <div className="grid grid-cols-3 gap-2.5">
                                            {(infoDia?.horariosBase || []).map(h => {
                                                const ocupado = (infoDia?.ocupados || []).some(
                                                    o => o.horario.substring(0, 5) === h
                                                )
                                                const sel = horario === h
                                                return (
                                                    <button
                                                        key={h}
                                                        type="button"
                                                        disabled={ocupado}
                                                        onClick={() => setHorario(h)}
                                                        className={`min-h-[46px] rounded-xl text-sm font-bold border transition cursor-pointer ${
                                                            ocupado
                                                                ? 'bg-stone-100 text-stone-400 border-stone-200 line-through cursor-not-allowed'
                                                                : sel
                                                                  ? 'bg-gradient-to-r from-rose-500 to-pink-600 text-white border-transparent shadow-md scale-[1.02]'
                                                                  : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                                                        }`}
                                                    >
                                                        {h} hs
                                                    </button>
                                                )
                                            })}
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* Columna Derecha: Servicio + Adicionales + Datos */}
                            <div className="lg:col-span-5 bg-white/95 rounded-[2rem] p-6 sm:p-7 shadow-xl border border-rose-200/80 space-y-5">
                                <h2 className="text-lg font-black text-stone-900 flex items-center gap-2">
                                    <Sparkles className="w-5 h-5 text-rose-500" />
                                    2. Confirmá tu servicio y datos
                                </h2>

                                {/* Servicio (SIN mostrar precio del servicio regalado) */}
                                <div>
                                    <label className="block text-xs font-bold uppercase tracking-wider text-stone-600 mb-1.5">
                                        Servicio de tu Gift Card
                                    </label>
                                    {gc?.es_a_eleccion ? (
                                        <select
                                            value={servicioElegido}
                                            onChange={e => setServicioElegido(e.target.value)}
                                            required
                                            className="w-full p-3 text-sm bg-white border border-rose-200 rounded-xl font-semibold text-stone-800 focus:outline-none focus:ring-2 focus:ring-rose-400"
                                        >
                                            <option value="">
                                                Elegí el servicio que preferís...
                                            </option>
                                            {Object.keys(gruposServicios).map(cat => (
                                                <optgroup key={cat} label={cat.toUpperCase()}>
                                                    {gruposServicios[cat].map(s => (
                                                        <option
                                                            key={s.id}
                                                            value={formatearOpcionServicio(
                                                                s.nombre,
                                                                s.precio
                                                            )}
                                                        >
                                                            {s.nombre}
                                                        </option>
                                                    ))}
                                                </optgroup>
                                            ))}
                                        </select>
                                    ) : (
                                        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-3 text-sm font-bold text-emerald-900 flex items-center justify-between">
                                            <span>💅 {gc?.servicio}</span>
                                            <span className="text-[10px] uppercase bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                                                Incluido
                                            </span>
                                        </div>
                                    )}
                                </div>

                                {/* Adicionales opcionales (Select desplegable compacto + chips removibles + importe extra) */}
                                <div>
                                    <div className="flex items-center justify-between mb-1.5">
                                        <label className="block text-xs font-bold uppercase tracking-wider text-stone-600">
                                            Adicionales / Nail Art (Opcional)
                                        </label>
                                        {montoExtrasFueraGc > 0 && (
                                            <span className="text-xs font-black text-rose-600">
                                                Extras: +${montoExtrasFueraGc.toLocaleString('es-AR')}
                                            </span>
                                        )}
                                    </div>

                                    {(gc?.adicionales || []).length > 0 && (
                                        <div className="flex flex-wrap gap-1.5 mb-2">
                                            {(gc?.adicionales || []).map(id => {
                                                const adic = ADICIONALES_CATALOGO.find(a => a.id === id)
                                                if (!adic) return null
                                                return (
                                                    <span
                                                        key={`gc-inc-${id}`}
                                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold"
                                                    >
                                                        ✓ {adic.label} (Incluido)
                                                    </span>
                                                )
                                            })}
                                        </div>
                                    )}

                                    <select
                                        value=""
                                        onChange={e => {
                                            const val = e.target.value
                                            if (val && !adicionalesSel.includes(val)) {
                                                setAdicionalesSel(prev => [...prev, val])
                                            }
                                        }}
                                        className="w-full p-3 text-sm bg-white border border-rose-200 rounded-xl font-semibold text-stone-800 focus:outline-none focus:ring-2 focus:ring-rose-400 cursor-pointer"
                                    >
                                        <option value="">
                                            {adicionalesExtra.length === 0
                                                ? '— Agregar adicional o decoración extra (opcional) —'
                                                : '+ Agregar otro adicional extra...'}
                                        </option>
                                        {ADICIONALES_CATALOGO.filter(
                                            a => !adicionalesSel.includes(a.id)
                                        ).map(adic => (
                                            <option key={adic.id} value={adic.id}>
                                                {adic.label} (+${adic.precio.toLocaleString('es-AR')})
                                            </option>
                                        ))}
                                    </select>

                                    {adicionalesExtra.length > 0 && (
                                        <div className="flex flex-wrap gap-1.5 mt-2">
                                            {adicionalesExtra.map(id => {
                                                const adic = ADICIONALES_CATALOGO.find(a => a.id === id)
                                                if (!adic) return null
                                                return (
                                                    <span
                                                        key={`extra-${id}`}
                                                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold"
                                                    >
                                                        <span>
                                                            {adic.label} (+$
                                                            {adic.precio.toLocaleString('es-AR')})
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setAdicionalesSel(prev =>
                                                                    prev.filter(x => x !== id)
                                                                )
                                                            }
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

                                    {montoExtrasFueraGc > 0 ? (
                                        <div className="mt-2.5 rounded-xl bg-amber-50 border border-amber-300 px-3.5 py-2.5 text-xs text-amber-950 flex items-center justify-between gap-2">
                                            <div>
                                                <p className="font-bold">
                                                    Extras fuera de tu Gift Card
                                                </p>
                                                <p className="text-[11px] text-amber-800">
                                                    Se abona directamente en el salón al asistir.
                                                </p>
                                            </div>
                                            <span className="text-base font-black text-amber-950 shrink-0">
                                                ${montoExtrasFueraGc.toLocaleString('es-AR')}
                                            </span>
                                        </div>
                                    ) : (
                                        <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 mt-2">
                                            💡 Si agregás algún adicional extra fuera de tu Gift
                                            Card, te mostraremos aquí su importe a abonar en el
                                            salón al momento de asistir.
                                        </p>
                                    )}
                                </div>

                                {/* Datos personales */}
                                <div className="space-y-3 pt-2 border-t border-stone-100">
                                    <div>
                                        <label className="flex items-center gap-1.5 text-xs font-bold uppercase text-stone-600 mb-1">
                                            <User className="w-3.5 h-3.5 text-rose-500" /> Tu
                                            Nombre y Apellido
                                        </label>
                                        <input
                                            type="text"
                                            required
                                            value={nombre}
                                            onChange={e => setNombre(e.target.value)}
                                            className="w-full p-3 text-sm bg-white border border-stone-200 rounded-xl font-medium text-stone-900 focus:outline-none focus:ring-2 focus:ring-rose-400"
                                        />
                                    </div>

                                    <div>
                                        <label className="flex items-center gap-1.5 text-xs font-bold uppercase text-stone-600 mb-1">
                                            <Phone className="w-3.5 h-3.5 text-rose-500" /> Tu
                                            WhatsApp (para enviarte tu confirmación)
                                        </label>
                                        <input
                                            type="tel"
                                            inputMode="numeric"
                                            required
                                            placeholder="Ej: 3814556677"
                                            value={celular}
                                            onChange={e =>
                                                setCelular(e.target.value.replace(/\D/g, ''))
                                            }
                                            className="w-full p-3 text-sm bg-white border border-stone-200 rounded-xl font-medium text-stone-900 focus:outline-none focus:ring-2 focus:ring-rose-400"
                                        />
                                    </div>

                                    <div>
                                        <label className="flex items-center gap-1.5 text-xs font-bold uppercase text-stone-600 mb-1">
                                            <Cake className="w-3.5 h-3.5 text-rose-500" /> Fecha de
                                            Nacimiento (Opcional)
                                        </label>
                                        <div className="grid grid-cols-3 gap-2">
                                            <select
                                                aria-label="Día"
                                                value={nacDia}
                                                onChange={e => setNacDia(e.target.value)}
                                                className="p-2.5 text-xs bg-white border border-stone-200 rounded-xl text-stone-800"
                                            >
                                                <option value="">Día</option>
                                                {Array.from({ length: 31 }, (_, i) => {
                                                    const v = String(i + 1).padStart(2, '0')
                                                    return (
                                                        <option key={v} value={v}>
                                                            {i + 1}
                                                        </option>
                                                    )
                                                })}
                                            </select>
                                            <select
                                                aria-label="Mes"
                                                value={nacMes}
                                                onChange={e => setNacMes(e.target.value)}
                                                className="p-2.5 text-xs bg-white border border-stone-200 rounded-xl text-stone-800"
                                            >
                                                <option value="">Mes</option>
                                                {[
                                                    'Ene',
                                                    'Feb',
                                                    'Mar',
                                                    'Abr',
                                                    'May',
                                                    'Jun',
                                                    'Jul',
                                                    'Ago',
                                                    'Sep',
                                                    'Oct',
                                                    'Nov',
                                                    'Dic'
                                                ].map((m, idx) => (
                                                    <option
                                                        key={m}
                                                        value={String(idx + 1).padStart(2, '0')}
                                                    >
                                                        {m}
                                                    </option>
                                                ))}
                                            </select>
                                            <select
                                                aria-label="Año"
                                                value={nacAnio}
                                                onChange={e => setNacAnio(e.target.value)}
                                                className="p-2.5 text-xs bg-white border border-stone-200 rounded-xl text-stone-800"
                                            >
                                                <option value="">Año</option>
                                                {aniosDisponibles.map(y => (
                                                    <option key={y} value={String(y)}>
                                                        {y}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                    </div>
                                </div>

                                <label className="flex items-start gap-2 text-[11px] text-stone-600 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={aceptoPolitica}
                                        onChange={e => setAceptoPolitica(e.target.checked)}
                                        className="mt-0.5 w-4 h-4 rounded border-rose-300 text-rose-600"
                                    />
                                    <span>
                                        Acepto las condiciones de reserva de {nombreNegocio}. Si no
                                        puedo asistir, avisaré con anticipación para reprogramar
                                        según disponibilidad de agenda.
                                    </span>
                                </label>

                                <button
                                    type="submit"
                                    disabled={
                                        enviando ||
                                        !fecha ||
                                        !horario ||
                                        !servicioElegido ||
                                        !aceptoPolitica
                                    }
                                    className="w-full py-4 px-6 rounded-2xl bg-gradient-to-r from-rose-500 via-pink-600 to-orange-500 hover:from-rose-600 hover:to-orange-600 text-white font-black text-sm shadow-lg transition disabled:opacity-50 cursor-pointer"
                                >
                                    {enviando
                                        ? 'Agendando tu turno...'
                                        : fecha && horario
                                          ? `🎁 Confirmar Turno (${fecha.split('-').reverse().join('/')} · ${horario} hs)`
                                          : 'Elegí día y horario para confirmar'}
                                </button>
                            </div>
                        </form>
                    </div>
                )}
            </div>
        </main>
    )
}
