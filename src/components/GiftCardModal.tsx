'use client'

import React, { useState, useEffect, useMemo } from 'react'
import {
    Gift,
    Send,
    Copy,
    Check,
    Save,
    CheckCircle2,
    Trash2,
    Clock,
    Sparkles,
    Calendar,
    Link2
} from 'lucide-react'
import { toast } from 'sonner'
import { suscribirCambiosRealtime } from '@/lib/realtime'
import BottomSheetModal from './ui/BottomSheetModal'
import { abrirWhatsAppSeguro } from './ui/WhatsAppActionPrompt'
import CalendarioReserva from './CalendarioReserva'
import {
    ADICIONALES_CATALOGO,
    calcularTotalAdicionales,
    celularParaWhatsapp,
    esServicioPrincipal,
    formatMetodoPagoLabel,
    formatearOpcionServicio,
    generarCodigoGiftCard,
    obtenerLabelsAdicionales
} from '@/lib/utils'
import type { DisponibilidadDia, GiftCardEmitida } from '@/lib/reservas-server'
import {
    PlantillasWhatsAppMap,
    construirUrlWhatsApp,
    obtenerFirmaSalon,
    renderizarPlantillaWhatsApp
} from '@/lib/whatsapp-templates'

export interface ServicioGiftCard {
    id: number
    nombre: string
    precio: number
    categoria: string
}

export interface GiftCardModalProps {
    isOpen: boolean
    onClose: () => void
    isAdmin?: boolean
    defaultServicio?: string
    clienteDestino?: {
        nombre?: string
        celular?: string
    }
    config?: {
        nombre_negocio?: string
        whatsapp?: string
        whatsapp_numero?: string
        direccion?: string
        pagos_habilitados?: boolean
        plantillas_whatsapp?: PlantillasWhatsAppMap
        cms?: {
            footer?: {
                ubicacion?: string
                direccion?: string
            }
        }
    } | null
    serviciosCatalogo?: ServicioGiftCard[]
    defaultTab?: 'emitir' | 'historial'
    onUpdated?: () => void
}

const generarCodigoVoucher = () => generarCodigoGiftCard()

const construirMensajeRegalo = (params: {
    paraNombre: string
    deParteDe?: string
    codigo: string
    servicio: string
    adicionalesLabels?: string[]
    validoHasta: string
    nombreNegocio: string
    direccionSalon: string
    urlReserva: string
    plantillasCustom?: PlantillasWhatsAppMap
}) => {
    const fechaLatam = params.validoHasta.split('-').reverse().join('/')
    const firma = obtenerFirmaSalon(params.nombreNegocio)
    const esServicioEleccion = params.servicio === 'Servicio de Manicuría a Elección'
    const notaEleccion = esServicioEleccion
        ? '\n  _(Podés elegir libremente el servicio de manicuría que prefieras al coordinar tu cita)_'
        : ''
    const lineaAdicionales =
        params.adicionalesLabels && params.adicionalesLabels.length > 0
            ? `• *Adicionales incluidos:* ${params.adicionalesLabels.join(', ')}\n`
            : ''
    const lineaDeParte = params.deParteDe ? `• *Obsequio de:* ${params.deParteDe}\n` : ''

    const urlConCodigo = params.codigo
        ? `${params.urlReserva.replace(/\/+$/, '')}/canjear/${encodeURIComponent(params.codigo)}`
        : params.urlReserva

    return renderizarPlantillaWhatsApp(
        'gift_card_regalo',
        {
            para_nombre: params.paraNombre || 'clienta',
            de_parte_de: lineaDeParte,
            negocio: params.nombreNegocio,
            codigo: params.codigo,
            servicio: params.servicio,
            nota_eleccion: notaEleccion,
            adicionales: lineaAdicionales,
            valido_hasta: fechaLatam,
            direccion: params.direccionSalon,
            url_reserva: urlConCodigo,
            firma
        },
        params.plantillasCustom
    )
}

export default function GiftCardModal({
    isOpen,
    onClose,
    isAdmin = false,
    defaultServicio = 'Servicio de Manicuría a Elección',
    clienteDestino,
    config,
    serviciosCatalogo,
    defaultTab,
    onUpdated
}: GiftCardModalProps) {
    const [tabActiva, setTabActiva] = useState<'emitir' | 'historial'>(
        defaultTab || 'emitir'
    )
    const [paraNombre, setParaNombre] = useState(clienteDestino?.nombre || '')
    const [deParteDe, setDeParteDe] = useState('')
    const [celularComprador, setCelularComprador] = useState('')
    const [celularEnvio, setCelularEnvio] = useState(clienteDestino?.celular || '')
    const [servicio, setServicio] = useState(defaultServicio)
    const [adicionalesSel, setAdicionalesSel] = useState<string[]>([])
    const [monto, setMonto] = useState<string>('')
    const [metodoPago, setMetodoPago] = useState<'local' | 'transferencia' | 'mp'>('local')
    const [codigoVoucher, setCodigoVoucher] = useState(generarCodigoVoucher)
    const [validoHasta, setValidoHasta] = useState(() => {
        const d = new Date(Date.now() - 3 * 3600 * 1000)
        d.setDate(d.getDate() + 45)
        return d.toISOString().split('T')[0]
    })
    const [copiado, setCopiado] = useState(false)
    const [guardando, setGuardando] = useState(false)
    const [guardadoCodigo, setGuardadoCodigo] = useState<string | null>(null)
    const [solicitudEnviada, setSolicitudEnviada] = useState(false)
    const [serviciosLista, setServiciosLista] = useState<ServicioGiftCard[]>(
        serviciosCatalogo || []
    )
    const [historialCards, setHistorialCards] = useState<GiftCardEmitida[]>([])
    const [cargandoHistorial, setCargandoHistorial] = useState(false)

    // Estados auxiliares para confirmar cobro o enviar WhatsApp desde la pestaña Gestionar
    const [cobroDraft, setCobroDraft] = useState<
        Record<
            string,
            {
                metodo: 'local' | 'transferencia' | 'mp'
                monto: string
                servicio: string
            }
        >
    >({})
    const [celDestinoDraft, setCelDestinoDraft] = useState<Record<string, string>>({})

    // Estados para agendar turno directamente desde el Historial de Gift Cards (Calendario mensual visual conectado a /api/disponibilidad)
    const [agendandoCardId, setAgendandoCardId] = useState<string | null>(null)
    const [agendaFechaSel, setAgendaFechaSel] = useState('')
    const [agendaHoraSel, setAgendaHoraSel] = useState('')
    const [agendaDispDias, setAgendaDispDias] = useState<Record<string, DisponibilidadDia>>({})
    const [cargandoDispAgenda, setCargandoDispAgenda] = useState(false)
    const [guardandoTurnoGc, setGuardandoTurnoGc] = useState(false)
    const [turnoRecienAgendado, setTurnoRecienAgendado] = useState<{
        cardId: string
        codigoReserva: string
        fecha: string
        horario: string
        servicio: string
        paraNombre: string
        celular: string
    } | null>(null)

    const abrirAgendadorParaCard = async (card: GiftCardEmitida) => {
        if (agendandoCardId === card.id) {
            setAgendandoCardId(null)
            return
        }
        setAgendandoCardId(card.id)
        setAgendaFechaSel('')
        setAgendaHoraSel('')

        const hastaFecha =
            card.valido_hasta && card.valido_hasta >= hoyStr
                ? card.valido_hasta
                : (() => {
                      const dFin = new Date(Date.now() - 3 * 3600 * 1000)
                      dFin.setDate(dFin.getDate() + 65)
                      return dFin.toISOString().split('T')[0]
                  })()

        setCargandoDispAgenda(true)
        try {
            const res = await fetch(
                `/api/disponibilidad?desde=${hoyStr}&hasta=${hastaFecha}`,
                { cache: 'no-store' }
            )
            if (res.ok) {
                const data = await res.json()
                setAgendaDispDias(data.dias || {})
            }
        } catch {
            toast.error('No se pudo consultar la disponibilidad de la agenda.')
        } finally {
            setCargandoDispAgenda(false)
        }
    }

    const confirmarTurnoDesdeGiftCard = async (card: GiftCardEmitida, servicioActual: string) => {
        if (!agendaFechaSel || !agendaHoraSel) {
            toast.error('Seleccioná una fecha en el calendario y un horario disponible.')
            return
        }
        const srvFinalNombre = (servicioActual || '').trim()
        if (!srvFinalNombre || srvFinalNombre.toLowerCase().includes('elecci')) {
            toast.error('Primero elegí el servicio concreto arriba en "Servicio elegido por la agasajada".')
            return
        }
        const srvObj = serviciosPrincipales.find(
            s => s.nombre.trim().toLowerCase() === srvFinalNombre.toLowerCase()
        )
        const servicioFormateado = srvObj
            ? formatearOpcionServicio(srvObj.nombre, srvObj.precio)
            : srvFinalNombre
        const gcCobrada = card.pagado !== false && !card.cobro_pendiente_eleccion
        const celFinal =
            celDestinoDraft[card.id] || card.celular_destino || card.celular_comprador || ''

        setGuardandoTurnoGc(true)
        const toastId = toast.loading('Agendando turno en la Agenda...')
        try {
            const { crearTurnoManualAdmin } = await import('@/app/admin/actions')
            const res = await crearTurnoManualAdmin({
                nombre: card.para_nombre,
                celular: celFinal || undefined,
                servicio: servicioFormateado,
                adicionales: card.adicionales || [],
                descuento_aplicado: gcCobrada ? 100 : 0,
                descuento_motivo: 'Voucher / Gift Card 🎁',
                estado_pago: gcCobrada ? 'pagado_total' : 'pendiente',
                metodo_pago: 'voucher',
                notas_turno: `🎁 Gift Card ${card.codigo}${card.de_parte_de ? ` (Obsequio de ${card.de_parte_de})` : ''}`,
                fecha: agendaFechaSel,
                horario: agendaHoraSel,
                estado: 'confirmado',
                gift_card_id: card.id,
                gift_card_codigo: card.codigo
            })
            if (res.error) {
                toast.error(res.error, { id: toastId })
            } else {
                toast.success(
                    `Turno agendado para el ${agendaFechaSel.split('-').reverse().join('/')} a las ${agendaHoraSel} hs ✓`,
                    { id: toastId }
                )
                setTurnoRecienAgendado({
                    cardId: card.id,
                    codigoReserva: res.codigo || '',
                    fecha: agendaFechaSel,
                    horario: agendaHoraSel,
                    servicio: srvFinalNombre,
                    paraNombre: card.para_nombre,
                    celular: celFinal
                })
                setAgendandoCardId(null)
                setAgendaFechaSel('')
                setAgendaHoraSel('')
                setAgendaDispDias({})
                try {
                    const hRes = await fetch('/api/admin/gift-cards', { cache: 'no-store' })
                    if (hRes.ok) {
                        const hData = await hRes.json()
                        if (Array.isArray(hData?.giftCards)) {
                            setHistorialCards(hData.giftCards)
                        }
                    }
                } catch {}
                onUpdated?.()
            }
        } catch {
            toast.error('No se pudo agendar el turno.', { id: toastId })
        } finally {
            setGuardandoTurnoGc(false)
        }
    }

    const enviarConfirmacionTurnoGiftCardWpp = (info: {
        reservaId?: number
        codigoReserva: string
        fecha: string
        horario: string
        servicio: string
        adicionalesLabels?: string[]
        paraNombre: string
        celular: string
        codigoGc: string
    }) => {
        const num = celularParaWhatsapp(info.celular)
        if (!num) {
            toast.error('Ingresá el WhatsApp de la agasajada para enviarle la confirmación.')
            return
        }
        // Si el turno aún estaba en estado pendiente, confirmarlo automáticamente en Agenda al enviar la confirmación
        if (info.reservaId) {
            fetch(`/api/admin/reservas/${info.reservaId}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ estado: 'confirmado' })
            })
                .then(res => {
                    if (res.ok) onUpdated?.()
                })
                .catch(() => {})
        }
        const origin =
            typeof window !== 'undefined'
                ? window.location.origin
                : 'https://pintaditas-nails.vercel.app'
        const adicTxt =
            info.adicionalesLabels && info.adicionalesLabels.length > 0
                ? `\n✨ *Adicionales incluidos:* ${info.adicionalesLabels.join(', ')}`
                : ''
        const msg = renderizarPlantillaWhatsApp(
            'confirmacion_turno',
            {
                nombre: info.paraNombre,
                negocio: nombreNegocio,
                fecha: info.fecha.split('-').reverse().join('/'),
                horario: info.horario,
                servicio: info.servicio,
                adicionales: adicTxt,
                total: `Cubierto por Gift Card ${info.codigoGc} 🎁`,
                pago_info: `\n🎁 *Gift Card:* ${info.codigoGc}`,
                direccion: direccionSalon,
                link: `${origin}/mi-turno/${info.codigoReserva}`,
                firma: obtenerFirmaSalon(nombreNegocio)
            },
            config?.plantillas_whatsapp
        )
        const { bloqueado } = abrirWhatsAppSeguro(construirUrlWhatsApp(num, msg))
        if (bloqueado) {
            navigator.clipboard?.writeText(msg).catch(() => {})
            toast.info('Mensaje copiado al portapapeles para enviarlo por WhatsApp.')
        }
    }

    // Suscripción en tiempo real mientras el modal de Gestión de Gift Cards está abierto
    useEffect(() => {
        if (!isOpen || !isAdmin) return
        const unsub = suscribirCambiosRealtime(evento => {
            if (
                [
                    'gift_card_actualizada',
                    'reserva_nueva',
                    'reserva_actualizada',
                    'reserva_eliminada',
                    'reservas'
                ].includes(evento.tipo)
            ) {
                fetch('/api/admin/gift-cards', { cache: 'no-store' })
                    .then(r => (r.ok ? r.json() : null))
                    .then(data => {
                        if (Array.isArray(data?.giftCards)) {
                            setHistorialCards(data.giftCards)
                        }
                    })
                    .catch(() => {})

                if (agendandoCardId) {
                    const hoyArg = new Date(Date.now() - 3 * 3600 * 1000)
                        .toISOString()
                        .split('T')[0]
                    const cardAct = historialCards.find(c => c.id === agendandoCardId)
                    const hastaFecha =
                        cardAct?.valido_hasta && cardAct.valido_hasta >= hoyArg
                            ? cardAct.valido_hasta
                            : (() => {
                                  const dFin = new Date(Date.now() - 3 * 3600 * 1000)
                                  dFin.setDate(dFin.getDate() + 65)
                                  return dFin.toISOString().split('T')[0]
                              })()
                    fetch(`/api/disponibilidad?desde=${hoyArg}&hasta=${hastaFecha}`, {
                        cache: 'no-store'
                    })
                        .then(r => (r.ok ? r.json() : null))
                        .then(d => {
                            if (d?.dias) setAgendaDispDias(d.dias)
                        })
                        .catch(() => {})
                }
            }
        })
        return () => unsub()
    }, [isOpen, isAdmin, agendandoCardId, historialCards])

    const enviarLinkAgendaAgasajadaWpp = (card: GiftCardEmitida, celManual?: string) => {
        const cel = (celManual || card.celular_destino || '').replace(/\D/g, '')
        const num = celularParaWhatsapp(cel)
        const origin =
            typeof window !== 'undefined'
                ? window.location.origin
                : 'https://pintaditas-nails.vercel.app'
        const linkCanje = `${origin}/canjear/${encodeURIComponent(card.codigo)}`
        const msg = `¡Hola *${card.para_nombre}*! 🌸✨\nTe compartimos tu enlace personal para que elijas el día y horario disponible que mejor te quede para disfrutar tu *Gift Card de Regalo (${card.codigo})* en *${nombreNegocio}* 💅🎁:\n\n📲 *Elegí tu turno aquí:*\n${linkCanje}\n\n📅 *Válido hasta:* ${card.valido_hasta.split('-').reverse().join('/')}\n📍 *Salón:* ${direccionSalon}\n\n¡Te esperamos para mimarte! 💖\n\nAtentamente,\n*${obtenerFirmaSalon(nombreNegocio)}*`
        if (!num) {
            navigator.clipboard?.writeText(msg).catch(() => {})
            toast.info('Ingresá el WhatsApp de la agasajada arriba o pegá el mensaje ya copiado.')
            return
        }
        const { bloqueado } = abrirWhatsAppSeguro(construirUrlWhatsApp(num, msg))
        if (bloqueado) {
            navigator.clipboard?.writeText(msg).catch(() => {})
            toast.info('Mensaje copiado al portapapeles para enviarlo por WhatsApp.')
        }
    }

    const copiarLinkCanjeDirecto = (codigoGc: string) => {
        const origin =
            typeof window !== 'undefined'
                ? window.location.origin
                : 'https://pintaditas-nails.vercel.app'
        const linkCanje = `${origin}/canjear/${encodeURIComponent(codigoGc)}`
        navigator.clipboard?.writeText(linkCanje).catch(() => {})
        toast.success(`Enlace directo ${linkCanje} copiado ✓`)
    }

    const hoyStr = new Date(Date.now() - 3 * 3600 * 1000)
        .toISOString()
        .split('T')[0]

    const nombreNegocio =
        config?.nombre_negocio || 'Pintaditas Nails by Mili Tripolone'
    const whatsappSalonRaw = (
        config?.whatsapp ||
        config?.whatsapp_numero ||
        '5493813013850'
    ).replace(/\D/g, '')
    const whatsappSalon = whatsappSalonRaw.startsWith('54')
        ? whatsappSalonRaw
        : `549${whatsappSalonRaw}`
    const direccionSalon =
        config?.cms?.footer?.ubicacion ||
        config?.cms?.footer?.direccion ||
        config?.direccion ||
        'Bartolomé Mitre 155, B° 25 de Mayo • Lules, Tucumán'
    const urlReserva =
        typeof window !== 'undefined'
            ? window.location.origin
            : 'https://pintaditas-nails.vercel.app'

    const serviciosPrincipales = useMemo(() => {
        const base =
            serviciosLista.length > 0 ? serviciosLista : serviciosCatalogo || []
        return base.filter(s =>
            esServicioPrincipal({ nombre: s.nombre, categoria: s.categoria })
        )
    }, [serviciosLista, serviciosCatalogo])

    useEffect(() => {
        if (!isOpen) return
        setParaNombre(clienteDestino?.nombre || '')
        setCelularEnvio((clienteDestino?.celular || '').replace(/\D/g, ''))
        setCelularComprador('')
        setServicio(defaultServicio || 'Servicio de Manicuría a Elección')
        setAdicionalesSel([])
        setCodigoVoucher(generarCodigoVoucher())
        setGuardadoCodigo(null)
        setSolicitudEnviada(false)
        setDeParteDe('')
        setTabActiva(defaultTab || 'emitir')
    }, [
        isOpen,
        clienteDestino?.nombre,
        clienteDestino?.celular,
        defaultServicio,
        defaultTab
    ])

    useEffect(() => {
        if (!isOpen) return
        if (serviciosCatalogo && serviciosCatalogo.length > 0) {
            setServiciosLista(serviciosCatalogo)
        } else {
            fetch('/api/servicios', { cache: 'no-store' })
                .then(r => (r.ok ? r.json() : null))
                .then(data => {
                    const arr = Array.isArray(data)
                        ? data
                        : Array.isArray(data?.servicios)
                          ? data.servicios
                          : []
                    if (arr.length > 0) setServiciosLista(arr)
                })
                .catch(() => {})
        }

        if (isAdmin) {
            setCargandoHistorial(true)
            fetch('/api/admin/gift-cards', { cache: 'no-store' })
                .then(r => (r.ok ? r.json() : null))
                .then(data => {
                    if (Array.isArray(data?.giftCards)) {
                        setHistorialCards(data.giftCards)
                        const hayPendientes = data.giftCards.some(
                            (c: GiftCardEmitida) => c.estado === 'pendiente_pago'
                        )
                        if (hayPendientes && !clienteDestino?.nombre) {
                            setTabActiva('historial')
                        }
                    }
                })
                .catch(() => {})
                .finally(() => setCargandoHistorial(false))
        }
    }, [isOpen, isAdmin, serviciosCatalogo, clienteDestino?.nombre])

    const adicionalesLabelsSel = useMemo(
        () => obtenerLabelsAdicionales(adicionalesSel),
        [adicionalesSel]
    )
    const montoAdicionalesSel = useMemo(
        () => calcularTotalAdicionales(adicionalesSel),
        [adicionalesSel]
    )

    // Sincronizar monto automático cuando cambia el servicio o los adicionales seleccionados
    useEffect(() => {
        if (!isOpen) return
        const match = serviciosPrincipales.find(
            s => s.nombre.toLowerCase() === servicio.trim().toLowerCase()
        )
        if (match) {
            setMonto(String(match.precio + montoAdicionalesSel))
        } else if (servicio === 'Servicio de Manicuría a Elección') {
            setMonto(montoAdicionalesSel > 0 ? String(montoAdicionalesSel) : '')
        }
    }, [servicio, montoAdicionalesSel, serviciosPrincipales, isOpen])

    const fechaLatam = validoHasta.split('-').reverse().join('/')
    const montoNumerico = Math.max(0, parseInt(monto.replace(/\D/g, ''), 10) || 0)

    const pendientesCount = useMemo(
        () => historialCards.filter(c => c.estado === 'pendiente_pago').length,
        [historialCards]
    )

    const textoWhatsAppCliente = (codigoSolicitado: string) => {
        const esServicioEleccion = servicio === 'Servicio de Manicuría a Elección'
        const montoDetalle =
            montoNumerico > 0
                ? `\n• *Valor estimado:* $${montoNumerico.toLocaleString('es-AR')}`
                : esServicioEleccion
                  ? '\n• *Modalidad:* A definir según el servicio que elija la agasajada'
                  : ''
        return renderizarPlantillaWhatsApp(
            'gift_card_solicitud_web',
            {
                codigo: codigoSolicitado,
                para_nombre: paraNombre || 'Una persona especial',
                de_parte_de: deParteDe || 'Yo',
                negocio: nombreNegocio,
                servicio,
                adicionales:
                    adicionalesLabelsSel.length > 0
                        ? `\n• *Adicionales:* ${adicionalesLabelsSel.join(', ')}`
                        : '',
                monto: montoDetalle,
                valido_hasta: fechaLatam
            },
            config?.plantillas_whatsapp
        )
    }

    const textoWhatsAppAdmin = construirMensajeRegalo({
        paraNombre,
        deParteDe,
        codigo: codigoVoucher,
        servicio,
        adicionalesLabels: adicionalesLabelsSel,
        validoHasta,
        nombreNegocio,
        direccionSalon,
        urlReserva,
        plantillasCustom: config?.plantillas_whatsapp
    })

    const mensajeAEnviar = isAdmin
        ? textoWhatsAppAdmin
        : textoWhatsAppCliente(guardadoCodigo || codigoVoucher)

    const registrarSolicitudCliente = async (): Promise<string | null> => {
        if (guardadoCodigo) return guardadoCodigo
        if (paraNombre.trim().length < 2) {
            toast.error('Ingresá el nombre de la persona a quien se la regalás.')
            return null
        }
        if (deParteDe.trim().length < 2) {
            toast.error('Ingresá tu nombre en "De parte de".')
            return null
        }
        if (celularComprador.replace(/\D/g, '').length < 6) {
            toast.error('Ingresá tu WhatsApp para poder coordinar el pago.')
            return null
        }

        setGuardando(true)
        try {
            const res = await fetch('/api/gift-cards', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    para_nombre: paraNombre.trim(),
                    de_parte_de: deParteDe.trim(),
                    celular_comprador: celularComprador.replace(/\D/g, ''),
                    celular_destino: celularEnvio.replace(/\D/g, '') || undefined,
                    servicio,
                    ...(adicionalesSel.length > 0 ? { adicionales: adicionalesSel } : {})
                })
            })
            const data = await res.json()
            if (!res.ok) {
                throw new Error(data.error || 'No se pudo registrar la solicitud')
            }
            const cod = data.giftCard?.codigo || codigoVoucher
            setCodigoVoucher(cod)
            setGuardadoCodigo(cod)
            toast.success(`Solicitud ${cod} enviada al salón ✓`)
            return cod
        } catch (err: any) {
            toast.error(err.message || 'Error al registrar la Gift Card')
            return null
        } finally {
            setGuardando(false)
        }
    }

    const persistirGiftCardSiAdmin = async (silencioso = false) => {
        if (!isAdmin) return true
        if (guardadoCodigo === codigoVoucher) return true
        if (!paraNombre.trim()) {
            toast.error('Ingresá el nombre de la persona que recibe la Gift Card.')
            return false
        }
        setGuardando(true)
        try {
            const res = await fetch('/api/admin/gift-cards', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    codigo: codigoVoucher,
                    para_nombre: paraNombre.trim(),
                    de_parte_de: deParteDe.trim() || undefined,
                    celular_comprador: celularComprador.replace(/\D/g, '') || undefined,
                    celular_destino: celularEnvio.trim() || undefined,
                    servicio,
                    ...(adicionalesSel.length > 0 ? { adicionales: adicionalesSel } : {}),
                    monto: montoNumerico,
                    metodo_pago: metodoPago,
                    valido_hasta: validoHasta
                })
            })
            const data = await res.json()
            if (!res.ok) {
                throw new Error(data.error || 'No se pudo registrar la Gift Card')
            }
            setGuardadoCodigo(codigoVoucher)
            if (data.giftCard && !data.yaExistia) {
                setHistorialCards(prev => [data.giftCard, ...prev])
            }
            onUpdated?.()
            if (!silencioso) {
                toast.success(`Gift Card ${codigoVoucher} registrada ✓`)
            }
            return true
        } catch (err: any) {
            toast.error(err.message || 'Error al guardar Gift Card')
            return false
        } finally {
            setGuardando(false)
        }
    }

    const abrirWhatsapp = async () => {
        if (isAdmin) {
            const ok = await persistirGiftCardSiAdmin(false)
            if (!ok) return
            const celLimpio = celularEnvio.replace(/\D/g, '')
            if (!celLimpio) {
                toast.info('Gift Card guardada. Ingresá un WhatsApp para enviarla directo.')
                return
            }
            const celFinal = celLimpio.startsWith('54') ? celLimpio : `549${celLimpio}`
            const url = construirUrlWhatsApp(celFinal, textoWhatsAppAdmin)
            const { bloqueado } = abrirWhatsAppSeguro(url)
            if (bloqueado) {
                toast.info('Si no se abrió WhatsApp, usá "Copiar Texto" y pegalo en el chat.')
            }
            return
        }

        const cod = await registrarSolicitudCliente()
        if (!cod) return
        setSolicitudEnviada(true)
        const url = construirUrlWhatsApp(whatsappSalon, textoWhatsAppCliente(cod))
        const { bloqueado } = abrirWhatsAppSeguro(url)
        if (bloqueado) {
            toast.info('Solicitud registrada. Si no se abrió WhatsApp, usá "Reabrir WhatsApp".')
        }
    }

    const copiarTexto = async () => {
        try {
            await navigator.clipboard.writeText(mensajeAEnviar)
            setCopiado(true)
            toast.success('¡Texto de la Gift Card copiado al portapapeles!')
            setTimeout(() => setCopiado(false), 2500)
        } catch {
            toast.error('No se pudo copiar el texto')
        }
    }

    const confirmarCobroYActivar = async (
        card: GiftCardEmitida,
        cobroPendienteEleccion = false
    ) => {
        const draft = cobroDraft[card.id]
        const metodo = draft?.metodo || card.metodo_pago || 'transferencia'
        const servicioFinal = draft?.servicio || card.servicio
        const montoFinal =
            draft?.monto !== undefined
                ? Math.max(0, parseInt(draft.monto.replace(/\D/g, ''), 10) || 0)
                : Number(card.monto) || 0

        try {
            const res = await fetch('/api/admin/gift-cards', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    id: card.id,
                    estado: 'activa',
                    servicio: servicioFinal,
                    metodo_pago: metodo,
                    monto: cobroPendienteEleccion ? montoFinal : montoFinal,
                    pagado: !cobroPendienteEleccion,
                    cobro_pendiente_eleccion: cobroPendienteEleccion
                })
            })
            if (!res.ok) throw new Error()
            setHistorialCards(prev =>
                prev.map(c =>
                    c.id === card.id
                        ? {
                              ...c,
                              estado: 'activa',
                              servicio: servicioFinal,
                              metodo_pago: metodo,
                              monto: montoFinal,
                              pagado: !cobroPendienteEleccion,
                              cobro_pendiente_eleccion: cobroPendienteEleccion,
                              cobrado_en: !cobroPendienteEleccion
                                  ? new Date().toISOString()
                                  : c.cobrado_en
                          }
                        : c
                )
            )
            onUpdated?.()
            toast.success(
                cobroPendienteEleccion
                    ? `Gift Card ${card.codigo} habilitada (cobro al definir servicio) ✓`
                    : `Cobro confirmado · Gift Card ${card.codigo} activada ✓`
            )
        } catch {
            toast.error('No se pudo actualizar la Gift Card')
        }
    }

    const avisarCobroCompradorWpp = (
        card: GiftCardEmitida,
        servicioActual: string,
        montoActual: number,
        metodoActual?: 'local' | 'transferencia' | 'mp'
    ) => {
        const celComp = (card.celular_comprador || '').replace(/\D/g, '')
        if (!celComp) {
            toast.error('No hay WhatsApp registrado de quien solicitó la Gift Card.')
            return
        }
        const esServicioEleccion = servicioActual === 'Servicio de Manicuría a Elección'
        if (montoActual <= 0) {
            toast.error(
                esServicioEleccion
                    ? 'Seleccioná el servicio elegido por la agasajada o ingresá un importe acordado antes de avisar al comprador.'
                    : 'Verificá el importe antes de enviar la información al comprador.'
            )
            return
        }

        const celFinal = celComp.startsWith('54') ? celComp : `549${celComp}`
        const metodoFinal = metodoActual || card.metodo_pago || 'transferencia'
        const ahoraStr = new Date().toLocaleString('es-AR', {
            timeZone: 'America/Argentina/Buenos_Aires',
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false
        })
        const firma = obtenerFirmaSalon(nombreNegocio)

        const citaAgendadaTxt =
            card.fecha_turno && card.horario_turno
                ? ` y reservó su cita para el *${card.fecha_turno.split('-').reverse().join('/')}* a las *${card.horario_turno} hs* 📅✨`
                : ''
        const introContexto =
            !esServicioEleccion && (card.cobro_pendiente_eleccion || card.pagado === false)
                ? `\n\n¡Te contamos que *${card.para_nombre}* ya eligió su servicio para disfrutar de tu regalo${citaAgendadaTxt}! 💖`
                : esServicioEleccion
                  ? `\n\nTu Gift Card con *servicio a elección* ya quedó registrada por el monto acordado para que *${card.para_nombre}* elija libremente el servicio que prefiera${citaAgendadaTxt}. 🎁`
                  : citaAgendadaTxt
                    ? `\n\n¡Te contamos que *${card.para_nombre}* ya coordinó su regalo${citaAgendadaTxt}! 💖`
                    : ''

        const bloquePago =
            card.pagado === false
                ? `💰 *Importe a abonar:* $${montoActual.toLocaleString('es-AR')}\n\nRecordá que podés realizar el pago en *Efectivo* o por *Transferencia bancaria*.\nSi podés responder a este mensaje para coordinar la modalidad de pago, te lo agradeceríamos mucho.`
                : `💰 *Importe confirmado:* $${montoActual.toLocaleString('es-AR')} (${formatMetodoPagoLabel(metodoFinal)})\n\n¡Ya quedó todo registrado y habilitado! Si necesitás coordinar algún detalle del pago en *Efectivo* o *Transferencia*, podés respondernos a este mismo mensaje.`

        const lineaAdicComprador =
            card.adicionales_labels && card.adicionales_labels.length > 0
                ? `\n✨ *Adicionales incluidos:* ${card.adicionales_labels.join(', ')}`
                : ''
        const msg = renderizarPlantillaWhatsApp(
            'gift_card_comprador',
            {
                de_parte_de: card.de_parte_de?.trim() || 'Cliente',
                para_nombre: card.para_nombre,
                negocio: nombreNegocio,
                codigo: card.codigo,
                intro_contexto: introContexto,
                servicio: servicioActual,
                adicionales: lineaAdicComprador,
                fecha_hora: ahoraStr,
                bloque_pago: bloquePago,
                firma
            },
            config?.plantillas_whatsapp
        )

        const { bloqueado } = abrirWhatsAppSeguro(construirUrlWhatsApp(celFinal, msg))
        if (bloqueado) {
            navigator.clipboard?.writeText(msg).catch(() => {})
            toast.info('Mensaje copiado al portapapeles para enviarlo por WhatsApp.')
        }

        if (!card.info_comprador_enviada) {
            fetch('/api/admin/gift-cards', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    id: card.id,
                    estado: card.estado,
                    servicio: servicioActual,
                    monto: montoActual,
                    metodo_pago: metodoFinal,
                    info_comprador_enviada: true
                })
            })
                .then(res => {
                    if (res.ok) {
                        setHistorialCards(prev =>
                            prev.map(c =>
                                c.id === card.id
                                    ? {
                                          ...c,
                                          servicio: servicioActual,
                                          monto: montoActual,
                                          metodo_pago: metodoFinal,
                                          info_comprador_enviada: true,
                                          info_comprador_enviada_en:
                                              new Date().toISOString()
                                      }
                                    : c
                            )
                        )
                        onUpdated?.()
                        toast.success(
                            'Servicio e importe fijados y enviados al comprador ✓'
                        )
                    }
                })
                .catch(() => {})
        }
    }

    const registrarCobroSinCanjear = async (card: GiftCardEmitida) => {
        const draft = cobroDraft[card.id]
        const metodo = draft?.metodo || card.metodo_pago || 'transferencia'
        const servicioFinal = card.info_comprador_enviada
            ? card.servicio
            : draft?.servicio || card.servicio
        const montoFinal = card.info_comprador_enviada
            ? Number(card.monto) || 0
            : draft?.monto !== undefined
              ? Math.max(0, parseInt(draft.monto.replace(/\D/g, ''), 10) || 0)
              : Number(card.monto) || 0

        if (montoFinal <= 0) {
            toast.error('Ingresá o verificá el importe cobrado antes de registrar el pago.')
            return
        }

        try {
            const res = await fetch('/api/admin/gift-cards', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    id: card.id,
                    estado: 'activa',
                    servicio: servicioFinal,
                    metodo_pago: metodo,
                    monto: montoFinal,
                    pagado: true,
                    cobro_pendiente_eleccion: false
                })
            })
            if (!res.ok) throw new Error()
            const nowIso = new Date().toISOString()
            setHistorialCards(prev =>
                prev.map(c =>
                    c.id === card.id
                        ? {
                              ...c,
                              estado: 'activa',
                              servicio: servicioFinal,
                              metodo_pago: metodo,
                              monto: montoFinal,
                              pagado: true,
                              cobro_pendiente_eleccion: false,
                              cobrado_en: c.cobrado_en || nowIso
                          }
                        : c
                )
            )
            onUpdated?.()
            toast.success(
                `Cobro de $${montoFinal.toLocaleString('es-AR')} registrado · Gift Card ${card.codigo} sigue Activa hasta la cita ✓`
            )
        } catch {
            toast.error('No se pudo registrar el cobro de la Gift Card')
        }
    }

    const marcarCanjeada = async (
        card: GiftCardEmitida,
        confirmarPagoAhora = false
    ) => {
        const draft = cobroDraft[card.id]
        const metodo = draft?.metodo || card.metodo_pago || 'transferencia'
        const servicioFinal = card.info_comprador_enviada
            ? card.servicio
            : draft?.servicio || card.servicio
        const montoFinal = card.info_comprador_enviada
            ? Number(card.monto) || 0
            : draft?.monto !== undefined
              ? Math.max(0, parseInt(draft.monto.replace(/\D/g, ''), 10) || 0)
              : Number(card.monto) || 0
        const pagadoFinal = confirmarPagoAhora ? true : card.pagado !== false

        try {
            const res = await fetch('/api/admin/gift-cards', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    id: card.id,
                    estado: 'canjeada',
                    servicio: servicioFinal,
                    metodo_pago: metodo,
                    monto: montoFinal,
                    pagado: pagadoFinal,
                    cobro_pendiente_eleccion: !pagadoFinal
                })
            })
            if (!res.ok) throw new Error()
            const nowIso = new Date().toISOString()
            setHistorialCards(prev =>
                prev.map(c =>
                    c.id === card.id
                        ? {
                              ...c,
                              estado: 'canjeada',
                              servicio: servicioFinal,
                              metodo_pago: metodo,
                              monto: montoFinal,
                              pagado: pagadoFinal,
                              cobro_pendiente_eleccion: !pagadoFinal,
                              cobrado_en: pagadoFinal ? c.cobrado_en || nowIso : c.cobrado_en,
                              canjeada_en: c.canjeada_en || nowIso
                          }
                        : c
                )
            )
            onUpdated?.()
            toast.success(`Voucher ${card.codigo} marcado como canjeado ✓`)
        } catch {
            toast.error('No se pudo marcar como canjeada')
        }
    }

    const confirmarCobroPostCanje = async (card: GiftCardEmitida) => {
        const draft = cobroDraft[card.id]
        const metodo = draft?.metodo || card.metodo_pago || 'transferencia'
        const montoFinal =
            draft?.monto !== undefined
                ? Math.max(0, parseInt(draft.monto.replace(/\D/g, ''), 10) || 0)
                : Number(card.monto) || 0
        try {
            const res = await fetch('/api/admin/gift-cards', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    id: card.id,
                    estado: 'canjeada',
                    metodo_pago: metodo,
                    monto: montoFinal,
                    pagado: true,
                    cobro_pendiente_eleccion: false
                })
            })
            if (!res.ok) throw new Error()
            setHistorialCards(prev =>
                prev.map(c =>
                    c.id === card.id
                        ? {
                              ...c,
                              metodo_pago: metodo,
                              monto: montoFinal,
                              pagado: true,
                              cobro_pendiente_eleccion: false,
                              cobrado_en: new Date().toISOString()
                          }
                        : c
                )
            )
            onUpdated?.()
            toast.success(`Cobro de ${card.codigo} registrado ✓`)
        } catch {
            toast.error('No se pudo registrar el cobro')
        }
    }

    const enviarRegaloDesdeHistorial = (
        card: GiftCardEmitida,
        servicioActual?: string
    ) => {
        const celInput = (celDestinoDraft[card.id] ?? card.celular_destino ?? '').replace(
            /\D/g,
            ''
        )
        const celObjetivo = celInput || (card.celular_comprador || '').replace(/\D/g, '')
        if (!celObjetivo) {
            toast.error('Ingresá el WhatsApp de la agasajada o copialo con "Copiar Regalo".')
            return
        }

        const msgRegalo = construirMensajeRegalo({
            paraNombre: card.para_nombre,
            deParteDe: card.de_parte_de,
            codigo: card.codigo,
            servicio: servicioActual || card.servicio,
            adicionalesLabels: card.adicionales_labels,
            validoHasta: card.valido_hasta,
            nombreNegocio,
            direccionSalon,
            urlReserva,
            plantillasCustom: config?.plantillas_whatsapp
        })

        const celFinal = celObjetivo.startsWith('54') ? celObjetivo : `549${celObjetivo}`
        const { bloqueado } = abrirWhatsAppSeguro(construirUrlWhatsApp(celFinal, msgRegalo))
        if (bloqueado) {
            navigator.clipboard?.writeText(msgRegalo).catch(() => {})
            toast.info('Texto del regalo copiado al portapapeles por si tu navegador bloqueó WhatsApp.')
        }

        fetch('/api/admin/gift-cards', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                id: card.id,
                estado: card.estado,
                regalo_enviado: true,
                ...(celInput && celInput !== (card.celular_destino || '')
                    ? { celular_destino: celInput }
                    : {})
            })
        })
            .then(res => {
                if (res.ok) {
                    setHistorialCards(prev =>
                        prev.map(c =>
                            c.id === card.id
                                ? {
                                      ...c,
                                      regalo_enviado: true,
                                      regalo_enviado_en: new Date().toISOString(),
                                      ...(celInput ? { celular_destino: celInput } : {})
                                  }
                                : c
                        )
                    )
                }
            })
            .catch(() => {})
    }

    const eliminarCard = async (id: string) => {
        const ok = window.confirm(
            '¿Segura que deseás eliminar esta solicitud de Gift Card del historial?'
        )
        if (!ok) return
        try {
            const res = await fetch(`/api/admin/gift-cards?id=${encodeURIComponent(id)}`, {
                method: 'DELETE'
            })
            const data = await res.json().catch(() => ({}))
            if (!res.ok) {
                throw new Error(data.error || 'No se pudo eliminar')
            }
            setHistorialCards(prev => prev.filter(c => c.id !== id))
            onUpdated?.()
            toast.success('Gift Card eliminada del historial')
        } catch (err: any) {
            toast.error(err?.message || 'No se pudo eliminar')
        }
    }

    return (
        <BottomSheetModal
            isOpen={isOpen}
            onClose={onClose}
            maxWidthClass="max-w-lg"
            headerClassName="bg-gradient-to-r from-rose-50 via-pink-50 to-orange-50"
            icon={
                <div className="w-10 h-10 rounded-2xl bg-rose-500 text-white flex items-center justify-center shadow-md shadow-rose-200">
                    <Gift className="w-5 h-5" />
                </div>
            }
            title={isAdmin ? 'Gestión de Gift Cards' : 'Regalá una Gift Card de Uñas'}
            subtitle={nombreNegocio}
            footer={
                !isAdmin && solicitudEnviada ? (
                    <div className="flex flex-col sm:flex-row items-center gap-2 w-full">
                        <button
                            type="button"
                            onClick={() => {
                                const url = construirUrlWhatsApp(
                                    whatsappSalon,
                                    textoWhatsAppCliente(guardadoCodigo || codigoVoucher)
                                )
                                abrirWhatsAppSeguro(url)
                            }}
                            className="w-full sm:w-auto px-4 py-3 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                        >
                            <Send className="w-4 h-4" />
                            Reabrir WhatsApp
                        </button>
                        <button
                            type="button"
                            onClick={onClose}
                            className="w-full flex-1 px-4 py-3 rounded-xl bg-stone-900 hover:bg-stone-800 text-white font-bold text-xs sm:text-sm transition cursor-pointer"
                        >
                            Volver a la página
                        </button>
                    </div>
                ) : tabActiva === 'emitir' ? (
                    <div className="flex flex-col sm:flex-row items-center gap-2 w-full">
                        <button
                            type="button"
                            onClick={copiarTexto}
                            className="w-full sm:w-auto px-3.5 py-3 rounded-xl border border-stone-300 bg-white text-stone-700 hover:bg-stone-100 font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                        >
                            {copiado ? (
                                <Check className="w-4 h-4 text-emerald-600" />
                            ) : (
                                <Copy className="w-4 h-4" />
                            )}
                            {copiado ? '¡Copiado!' : 'Copiar Texto'}
                        </button>
                        {isAdmin && (
                            <button
                                type="button"
                                disabled={guardando || guardadoCodigo === codigoVoucher}
                                onClick={() => persistirGiftCardSiAdmin(false)}
                                className="w-full sm:w-auto px-3.5 py-3 rounded-xl border border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100 font-bold text-xs flex items-center justify-center gap-1.5 transition disabled:opacity-50 cursor-pointer"
                            >
                                <Save className="w-4 h-4" />
                                {guardadoCodigo === codigoVoucher
                                    ? 'Guardada ✓'
                                    : 'Guardar'}
                            </button>
                        )}
                        <button
                            type="button"
                            disabled={guardando}
                            onClick={abrirWhatsapp}
                            className="w-full flex-1 px-4 py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-green-600 hover:from-emerald-700 hover:to-green-700 text-white font-bold text-xs sm:text-sm shadow-md shadow-emerald-200 flex items-center justify-center gap-2 transition disabled:opacity-50 cursor-pointer"
                        >
                            <Send className="w-4 h-4" />
                            {isAdmin
                                ? 'Guardar y Enviar por WhatsApp'
                                : 'Pedir Gift Card por WhatsApp'}
                        </button>
                    </div>
                ) : (
                    <button
                        type="button"
                        onClick={() => setTabActiva('emitir')}
                        className="w-full py-3 rounded-xl bg-stone-900 text-white font-bold text-xs cursor-pointer"
                    >
                        + Emitir Nueva Gift Card
                    </button>
                )
            }
        >
            <div className="space-y-4">
                {!isAdmin && solicitudEnviada ? (
                    <div className="rounded-3xl border border-emerald-200 bg-gradient-to-b from-emerald-50/90 to-white p-6 text-center space-y-4 shadow-sm">
                        <div className="w-14 h-14 mx-auto rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center border border-emerald-200">
                            <CheckCircle2 className="w-8 h-8" />
                        </div>
                        <div>
                            <span className="inline-block px-3 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-xs font-black mb-2">
                                Código de solicitud: {guardadoCodigo || codigoVoucher}
                            </span>
                            <h3 className="text-lg font-black text-stone-900">
                                ¡Solicitud enviada correctamente!
                            </h3>
                            <p className="text-xs text-stone-600 mt-1">
                                Registramos tu pedido y se abrió WhatsApp para coordinar el pago con el salón. Una vez acreditado, activaremos la Gift Card.
                            </p>
                        </div>

                        <div className="bg-white rounded-2xl border border-stone-200 p-4 text-left text-xs space-y-1.5">
                            <div className="flex justify-between gap-2">
                                <span className="text-stone-500">Para:</span>
                                <span className="font-bold text-stone-900">{paraNombre}</span>
                            </div>
                            <div className="flex justify-between gap-2">
                                <span className="text-stone-500">De parte de:</span>
                                <span className="font-bold text-stone-900">{deParteDe}</span>
                            </div>
                            <div className="flex justify-between gap-2">
                                <span className="text-stone-500">Vale por:</span>
                                <span className="font-bold text-stone-900">{servicio}</span>
                            </div>
                            <div className="flex justify-between gap-2">
                                <span className="text-stone-500">Válido hasta:</span>
                                <span className="font-bold text-stone-900">{fechaLatam}</span>
                            </div>
                            <div className="flex justify-between gap-2 pt-1.5 border-t border-stone-100">
                                <span className="text-stone-500">Importe:</span>
                                <span className="font-black text-rose-600">
                                    {montoNumerico > 0
                                        ? `$${montoNumerico.toLocaleString('es-AR')}`
                                        : 'A coordinar con el salón'}
                                </span>
                            </div>
                        </div>
                    </div>
                ) : (
                    <>
                        {isAdmin && (
                    <div className="flex gap-2 bg-stone-100 p-1 rounded-xl">
                        <button
                            type="button"
                            onClick={() => setTabActiva('emitir')}
                            className={`flex-1 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                                tabActiva === 'emitir'
                                    ? 'bg-white text-stone-900 shadow-xs'
                                    : 'text-stone-600 hover:text-stone-900'
                            }`}
                        >
                            ✨ Emitir Gift Card
                        </button>
                        <button
                            type="button"
                            onClick={() => setTabActiva('historial')}
                            className={`flex-1 py-2 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                                tabActiva === 'historial'
                                    ? 'bg-white text-stone-900 shadow-xs'
                                    : 'text-stone-600 hover:text-stone-900'
                            }`}
                        >
                            <span>📋 Gestionar ({historialCards.length})</span>
                            {pendientesCount > 0 && (
                                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-amber-400 text-stone-950">
                                    {pendientesCount} por cobrar
                                </span>
                            )}
                        </button>
                    </div>
                )}

                {tabActiva === 'historial' && isAdmin ? (
                    <div className="space-y-3">
                        {cargandoHistorial ? (
                            <p className="text-xs text-stone-500 text-center py-8">
                                Cargando Gift Cards...
                            </p>
                        ) : historialCards.length === 0 ? (
                            <div className="text-center py-8 bg-stone-50 rounded-2xl border border-stone-200 text-xs text-stone-500">
                                Todavía no hay Gift Cards registradas.
                            </div>
                        ) : (
                            historialCards.map(card => {
                                const vencida =
                                    card.estado === 'activa' && card.valido_hasta < hoyStr
                                const draft = cobroDraft[card.id]
                                const metodoDraft = draft?.metodo || card.metodo_pago || 'transferencia'
                                const servicioDraft = draft?.servicio || card.servicio
                                const montoDraft =
                                    draft?.monto !== undefined
                                        ? draft.monto
                                        : card.monto > 0
                                          ? String(card.monto)
                                          : ''
                                const celDestVal =
                                    celDestinoDraft[card.id] ?? card.celular_destino ?? ''

                                return (
                                    <div
                                        key={card.id}
                                        className={`rounded-2xl border p-3.5 text-xs space-y-2.5 shadow-2xs ${
                                            card.estado === 'pendiente_pago'
                                                ? 'border-amber-300 bg-amber-50/40'
                                                : 'border-stone-200 bg-white'
                                        }`}
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <span className="font-black text-rose-600 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-md">
                                                    {card.codigo}
                                                </span>
                                                <span className="font-bold text-stone-900">
                                                    Para: {card.para_nombre}
                                                </span>
                                                {card.origen === 'web' && (
                                                    <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-sky-100 text-sky-800">
                                                        Web
                                                    </span>
                                                )}
                                            </div>
                                            <span
                                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${
                                                    card.estado === 'pendiente_pago'
                                                        ? 'bg-amber-100 text-amber-900 border-amber-300'
                                                        : card.estado === 'canjeada'
                                                          ? 'bg-stone-100 text-stone-600 border-stone-200'
                                                          : vencida
                                                            ? 'bg-rose-50 text-rose-800 border-rose-200'
                                                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                }`}
                                            >
                                                {card.estado === 'pendiente_pago'
                                                    ? '⏳ Pendiente de pago'
                                                    : card.estado === 'canjeada'
                                                      ? '🎁 Canjeada'
                                                      : vencida
                                                        ? 'Vencida'
                                                        : '✅ Activa'}
                                            </span>
                                        </div>

                                        <div className="text-stone-600 flex flex-wrap gap-x-3 gap-y-1 text-[11px]">
                                            <span>💅 {card.servicio}</span>
                                            {card.adicionales_labels &&
                                                card.adicionales_labels.length > 0 && (
                                                    <span className="text-rose-700 font-bold">
                                                        ✨ +{card.adicionales_labels.join(' · +')}
                                                    </span>
                                                )}
                                            {card.monto > 0 && (
                                                <span className="font-black text-stone-900">
                                                    ${card.monto.toLocaleString('es-AR')}
                                                </span>
                                            )}
                                            {card.de_parte_de && (
                                                <span>
                                                    🎁 De: <strong>{card.de_parte_de}</strong>
                                                    {card.celular_comprador
                                                        ? ` (${card.celular_comprador})`
                                                        : ''}
                                                </span>
                                            )}
                                            {card.estado !== 'pendiente_pago' && (
                                                <span>
                                                    💳 {formatMetodoPagoLabel(card.metodo_pago)}
                                                </span>
                                            )}
                                            <span>
                                                📅 Vence:{' '}
                                                {card.valido_hasta.split('-').reverse().join('/')}
                                            </span>
                                        </div>

                                        {card.estado === 'pendiente_pago' && (
                                            <div className="bg-white rounded-xl border border-amber-200 p-2.5 space-y-2">
                                                <div>
                                                    <label className="block text-[10px] font-bold text-stone-500 uppercase mb-0.5">
                                                        Servicio del Voucher
                                                    </label>
                                                    <select
                                                        value={servicioDraft}
                                                        onChange={e => {
                                                            const nuevoSrv = e.target.value
                                                            const srvObj = serviciosPrincipales.find(
                                                                s =>
                                                                    s.nombre.toLowerCase() ===
                                                                    nuevoSrv.trim().toLowerCase()
                                                            )
                                                            setCobroDraft(prev => ({
                                                                ...prev,
                                                                [card.id]: {
                                                                    metodo: metodoDraft,
                                                                    servicio: nuevoSrv,
                                                                    monto: srvObj
                                                                        ? String(srvObj.precio)
                                                                        : montoDraft
                                                                }
                                                            }))
                                                        }}
                                                        className="w-full border border-stone-200 rounded-lg px-2 py-1.5 text-xs font-bold text-stone-900 bg-white"
                                                    >
                                                        <option value="Servicio de Manicuría a Elección">
                                                            Servicio de Manicuría a Elección ✨
                                                        </option>
                                                        {serviciosPrincipales.map(s => (
                                                            <option key={s.id} value={s.nombre}>
                                                                {s.nombre} (${s.precio.toLocaleString('es-AR')})
                                                            </option>
                                                        ))}
                                                    </select>
                                                </div>
                                                <div className="grid grid-cols-2 gap-2">
                                                    <div>
                                                        <label className="block text-[10px] font-bold text-stone-500 uppercase mb-0.5">
                                                            Importe a cobrar ($)
                                                        </label>
                                                        <input
                                                            type="number"
                                                            min={0}
                                                            step={500}
                                                            placeholder="Importe $"
                                                            value={montoDraft}
                                                            onChange={e =>
                                                                setCobroDraft(prev => ({
                                                                    ...prev,
                                                                    [card.id]: {
                                                                        metodo: metodoDraft,
                                                                        servicio: servicioDraft,
                                                                        monto: e.target.value
                                                                    }
                                                                }))
                                                            }
                                                            className="w-full border border-stone-200 rounded-lg px-2 py-1.5 text-xs font-bold text-stone-900"
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="block text-[10px] font-bold text-stone-500 uppercase mb-0.5">
                                                            Medio de pago
                                                        </label>
                                                        <select
                                                            value={metodoDraft}
                                                            onChange={e =>
                                                                setCobroDraft(prev => ({
                                                                    ...prev,
                                                                    [card.id]: {
                                                                        metodo: e.target.value as
                                                                            | 'local'
                                                                            | 'transferencia'
                                                                            | 'mp',
                                                                        servicio: servicioDraft,
                                                                        monto: montoDraft
                                                                    }
                                                                }))
                                                            }
                                                            className="w-full border border-stone-200 rounded-lg px-2 py-1.5 text-xs font-bold text-stone-900 bg-white"
                                                        >
                                                            <option value="transferencia">
                                                                Transferencia
                                                            </option>
                                                            <option value="local">Efectivo</option>
                                                            <option value="mp">Mercado Pago</option>
                                                        </select>
                                                    </div>
                                                </div>
                                                <div className="flex flex-col gap-1.5">
                                                    <button
                                                        type="button"
                                                        onClick={() => confirmarCobroYActivar(card, false)}
                                                        className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
                                                    >
                                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                                        Confirmar Cobro y Activar Gift Card
                                                    </button>
                                                    {servicioDraft === 'Servicio de Manicuría a Elección' && (
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                confirmarCobroYActivar(card, true)
                                                            }
                                                            className="w-full py-2 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 font-bold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
                                                        >
                                                            ✨ Habilitar (Cobro al definir servicio)
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        )}

                                        {card.estado === 'activa' && (
                                            <div className="bg-stone-50 rounded-xl border border-stone-200 p-2.5 space-y-2.5">
                                                {card.pagado === false && (
                                                    <div className="bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-2 space-y-2">
                                                        <p className="text-[11px] font-bold text-amber-800">
                                                            ⏳ Cobro pendiente al definir servicio ({card.de_parte_de || 'Compradora'})
                                                        </p>
                                                        {((card.info_comprador_enviada ? Number(card.monto) : parseInt(montoDraft.replace(/\D/g, ''), 10) || 0) > 0) && (
                                                            <button
                                                                type="button"
                                                                onClick={() => registrarCobroSinCanjear(card)}
                                                                className="w-full py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer"
                                                            >
                                                                <CheckCircle2 className="w-3.5 h-3.5" />
                                                                Registrar Cobro del Comprador ($
                                                                {(
                                                                    card.info_comprador_enviada
                                                                        ? Number(card.monto)
                                                                        : parseInt(montoDraft.replace(/\D/g, ''), 10) || 0
                                                                ).toLocaleString('es-AR')}
                                                                )
                                                            </button>
                                                        )}
                                                    </div>
                                                )}
                                                <div>
                                                    <div className="flex items-center justify-between gap-2 mb-0.5">
                                                        <label className="block text-[10px] font-bold text-stone-500 uppercase">
                                                            Servicio elegido por la agasajada
                                                        </label>
                                                        {card.info_comprador_enviada && (
                                                            <span className="text-[10px] font-bold text-sky-700 bg-sky-50 border border-sky-200 px-1.5 py-0.5 rounded-md">
                                                                🔒 Confirmado al comprador
                                                            </span>
                                                        )}
                                                    </div>
                                                    <select
                                                        disabled={Boolean(card.info_comprador_enviada)}
                                                        value={
                                                            card.info_comprador_enviada
                                                                ? card.servicio
                                                                : servicioDraft
                                                        }
                                                        onChange={e => {
                                                            if (card.info_comprador_enviada) return
                                                            const nuevoSrv = e.target.value
                                                            const srvObj = serviciosPrincipales.find(
                                                                s =>
                                                                    s.nombre.toLowerCase() ===
                                                                    nuevoSrv.trim().toLowerCase()
                                                            )
                                                            setCobroDraft(prev => ({
                                                                ...prev,
                                                                [card.id]: {
                                                                    metodo: metodoDraft,
                                                                    servicio: nuevoSrv,
                                                                    monto: srvObj
                                                                        ? String(srvObj.precio)
                                                                        : montoDraft
                                                                }
                                                            }))
                                                        }}
                                                        className={`w-full border rounded-lg px-2 py-1.5 text-[11px] font-bold ${
                                                            card.info_comprador_enviada
                                                                ? 'bg-stone-100 border-stone-200 text-stone-500 cursor-not-allowed'
                                                                : 'bg-white border-stone-200 text-stone-900'
                                                        }`}
                                                    >
                                                        <option value="Servicio de Manicuría a Elección">
                                                            Servicio de Manicuría a Elección ✨
                                                        </option>
                                                        {serviciosPrincipales.map(s => (
                                                            <option key={s.id} value={s.nombre}>
                                                                {s.nombre} (${s.precio.toLocaleString('es-AR')})
                                                            </option>
                                                        ))}
                                                    </select>
                                                </div>
                                                <div className="grid grid-cols-2 gap-2">
                                                    <div>
                                                        <label className="block text-[10px] font-bold text-stone-500 uppercase mb-0.5">
                                                            Importe ($)
                                                        </label>
                                                        <input
                                                            type="number"
                                                            min={0}
                                                            step={500}
                                                            disabled={Boolean(card.info_comprador_enviada)}
                                                            placeholder="Importe $"
                                                            value={
                                                                card.info_comprador_enviada
                                                                    ? String(card.monto)
                                                                    : montoDraft
                                                            }
                                                            onChange={e => {
                                                                if (card.info_comprador_enviada) return
                                                                setCobroDraft(prev => ({
                                                                    ...prev,
                                                                    [card.id]: {
                                                                        metodo: metodoDraft,
                                                                        servicio: servicioDraft,
                                                                        monto: e.target.value
                                                                    }
                                                                }))
                                                            }}
                                                            className={`w-full border rounded-lg px-2 py-1.5 text-xs font-bold ${
                                                                card.info_comprador_enviada
                                                                    ? 'bg-stone-100 border-stone-200 text-stone-500 cursor-not-allowed'
                                                                    : 'bg-white border-stone-200 text-stone-900'
                                                            }`}
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="block text-[10px] font-bold text-stone-500 uppercase mb-0.5">
                                                            Medio de pago
                                                        </label>
                                                        <select
                                                            value={metodoDraft}
                                                            onChange={e =>
                                                                setCobroDraft(prev => ({
                                                                    ...prev,
                                                                    [card.id]: {
                                                                        metodo: e.target.value as
                                                                            | 'local'
                                                                            | 'transferencia'
                                                                            | 'mp',
                                                                        servicio: servicioDraft,
                                                                        monto: montoDraft
                                                                    }
                                                                }))
                                                            }
                                                            className="w-full bg-white border border-stone-200 rounded-lg px-2 py-1.5 text-xs font-bold text-stone-900"
                                                        >
                                                            <option value="transferencia">
                                                                Transferencia
                                                            </option>
                                                            <option value="local">Efectivo</option>
                                                            <option value="mp">Mercado Pago</option>
                                                        </select>
                                                    </div>
                                                </div>
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <input
                                                        type="tel"
                                                        placeholder="WhatsApp agasajada (opcional)"
                                                        value={celDestVal}
                                                        onChange={e =>
                                                            setCelDestinoDraft(prev => ({
                                                                ...prev,
                                                                [card.id]: e.target.value.replace(
                                                                    /\D/g,
                                                                    ''
                                                                )
                                                            }))
                                                        }
                                                        className="flex-1 min-w-[140px] bg-white border border-stone-200 rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-stone-900"
                                                    />
                                                    {card.regalo_enviado ? (
                                                        <button
                                                            type="button"
                                                            disabled
                                                            className="px-2.5 py-1.5 rounded-lg bg-emerald-100 text-emerald-800 border border-emerald-300 text-[11px] font-bold flex items-center gap-1 cursor-not-allowed select-none"
                                                        >
                                                            <CheckCircle2 className="w-3 h-3" />
                                                            Regalo enviado ✓
                                                        </button>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                enviarRegaloDesdeHistorial(
                                                                    card,
                                                                    servicioDraft
                                                                )
                                                            }
                                                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                                                        >
                                                            <Send className="w-3 h-3" />
                                                            Enviar Regalo
                                                        </button>
                                                    )}
                                                </div>
                                                {card.celular_comprador &&
                                                    (card.info_comprador_enviada ? (
                                                        <button
                                                            type="button"
                                                            disabled
                                                            className="w-full py-1.5 rounded-lg bg-sky-100/80 text-sky-800 border border-sky-200 font-bold text-[11px] flex items-center justify-center gap-1.5 cursor-not-allowed select-none"
                                                        >
                                                            <CheckCircle2 className="w-3 h-3" />
                                                            Info enviada a {card.de_parte_de || 'compradora'} ✓
                                                        </button>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                avisarCobroCompradorWpp(
                                                                    card,
                                                                    servicioDraft,
                                                                    Math.max(
                                                                        0,
                                                                        parseInt(
                                                                            montoDraft.replace(
                                                                                /\D/g,
                                                                                ''
                                                                            ),
                                                                            10
                                                                        ) || 0
                                                                    ),
                                                                    metodoDraft
                                                                )
                                                            }
                                                            className="w-full py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 font-bold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
                                                        >
                                                            <Send className="w-3 h-3" />
                                                            Enviar info al comprador ({card.de_parte_de || 'WhatsApp'})
                                                        </button>
                                                    ))}

                                                {/* Vinculación de fecha y horario real en la Agenda */}
                                                {card.reserva_id && card.fecha_turno ? (
                                                    <div className="space-y-2">
                                                        <div className="rounded-xl bg-indigo-50 border border-indigo-200 px-3 py-2 flex items-center justify-between gap-2 text-[11px] text-indigo-900">
                                                            <span className="font-bold flex items-center gap-1.5">
                                                                <Calendar className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                                                                Turno agendado: {card.fecha_turno.split('-').reverse().join('/')} a las {card.horario_turno || '--:--'} hs
                                                            </span>
                                                            {card.reserva_codigo && (
                                                                <a
                                                                    href={`/mi-turno/${card.reserva_codigo}`}
                                                                    target="_blank"
                                                                    rel="noopener noreferrer"
                                                                    className="text-[10px] font-black text-indigo-700 underline shrink-0"
                                                                >
                                                                    Ver turno →
                                                                </a>
                                                            )}
                                                        </div>
                                                        {card.reserva_codigo && (
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    enviarConfirmacionTurnoGiftCardWpp({
                                                                        reservaId: card.reserva_id,
                                                                        codigoReserva:
                                                                            turnoRecienAgendado?.cardId === card.id
                                                                                ? turnoRecienAgendado.codigoReserva
                                                                                : card.reserva_codigo || '',
                                                                        fecha: card.fecha_turno || '',
                                                                        horario: card.horario_turno || '',
                                                                        servicio: servicioDraft || card.servicio,
                                                                        adicionalesLabels: card.adicionales_labels,
                                                                        paraNombre: card.para_nombre,
                                                                        celular:
                                                                            celDestVal ||
                                                                            card.celular_destino ||
                                                                            '',
                                                                        codigoGc: card.codigo
                                                                    })
                                                                }
                                                                className="w-full py-2 rounded-lg bg-[#25D366] hover:bg-[#20b857] text-white font-bold text-[11px] flex items-center justify-center gap-1.5 shadow-sm transition cursor-pointer"
                                                            >
                                                                <Send className="w-3.5 h-3.5" />
                                                                Enviar confirmación del turno a {card.para_nombre} por WhatsApp
                                                            </button>
                                                        )}
                                                    </div>
                                                ) : (
                                                    <div className="pt-1 border-t border-stone-200/70 space-y-2">
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    enviarLinkAgendaAgasajadaWpp(
                                                                        card,
                                                                        celDestVal
                                                                    )
                                                                }
                                                                className="flex-1 min-w-[180px] py-2 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center justify-center gap-1.5 shadow-sm transition cursor-pointer"
                                                            >
                                                                <Send className="w-3.5 h-3.5 shrink-0" />
                                                                Enviar link de agenda a {card.para_nombre}
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    copiarLinkCanjeDirecto(card.codigo)
                                                                }
                                                                title="Copiar enlace directo /canjear/GC-..."
                                                                className="py-2 px-2.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 border border-stone-200 font-bold text-[11px] flex items-center gap-1 transition cursor-pointer shrink-0"
                                                            >
                                                                <Link2 className="w-3.5 h-3.5" />
                                                                Copiar link
                                                            </button>
                                                        </div>
                                                        <button
                                                            type="button"
                                                            onClick={() => abrirAgendadorParaCard(card)}
                                                            className="w-full py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] flex items-center justify-center gap-1.5 shadow-sm transition cursor-pointer"
                                                        >
                                                            <Calendar className="w-3.5 h-3.5" />
                                                            {agendandoCardId === card.id
                                                                ? 'Cerrar calendario de turnos'
                                                                : 'Agendar fecha y horario en Agenda'}
                                                        </button>

                                                        {agendandoCardId === card.id && (
                                                            <div className="rounded-xl bg-white border border-rose-200 p-3 space-y-3 shadow-sm">
                                                                <div className="flex items-center justify-between gap-2">
                                                                    <p className="text-[11px] font-black text-rose-800 uppercase tracking-wider">
                                                                        Calendario disponible para {card.para_nombre}
                                                                    </p>
                                                                    <span className="text-[10px] font-bold text-stone-500">
                                                                        Hasta {card.valido_hasta.split('-').reverse().join('/')}
                                                                    </span>
                                                                </div>

                                                                {(servicioDraft || '').toLowerCase().includes('elecci') && (
                                                                    <p className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-2">
                                                                        ⚠️ Primero seleccioná el servicio concreto arriba en <strong>&ldquo;Servicio elegido por la agasajada&rdquo;</strong>.
                                                                    </p>
                                                                )}

                                                                <CalendarioReserva
                                                                    fechaSeleccionada={agendaFechaSel}
                                                                    onSelectFecha={f => {
                                                                        setAgendaFechaSel(f)
                                                                        setAgendaHoraSel('')
                                                                    }}
                                                                    disponibilidadPorDia={agendaDispDias}
                                                                    hoy={hoyStr}
                                                                    maxFecha={
                                                                        card.valido_hasta && card.valido_hasta >= hoyStr
                                                                            ? card.valido_hasta
                                                                            : hoyStr
                                                                    }
                                                                    mesesVisibles={3}
                                                                    loading={cargandoDispAgenda}
                                                                />

                                                                {agendaFechaSel && agendaDispDias[agendaFechaSel] && (
                                                                    <div className="pt-2 border-t border-stone-100">
                                                                        <label className="block text-[10px] font-bold text-stone-500 uppercase mb-1.5">
                                                                            Horarios disponibles del{' '}
                                                                            {agendaFechaSel.split('-').reverse().join('/')}
                                                                        </label>
                                                                        <div className="grid grid-cols-3 gap-1.5">
                                                                            {agendaDispDias[agendaFechaSel].horariosBase.map(h => {
                                                                                const ocupado = agendaDispDias[
                                                                                    agendaFechaSel
                                                                                ].ocupados.some(
                                                                                    o =>
                                                                                        o.horario.substring(0, 5) === h
                                                                                )
                                                                                const sel = agendaHoraSel === h
                                                                                return (
                                                                                    <button
                                                                                        key={h}
                                                                                        type="button"
                                                                                        disabled={ocupado}
                                                                                        onClick={() =>
                                                                                            setAgendaHoraSel(h)
                                                                                        }
                                                                                        className={`py-2 rounded-lg text-xs font-bold border transition cursor-pointer ${
                                                                                            ocupado
                                                                                                ? 'bg-stone-100 text-stone-400 border-stone-200 line-through cursor-not-allowed'
                                                                                                : sel
                                                                                                  ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                                                                                                  : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                                                                                        }`}
                                                                                    >
                                                                                        {h} hs
                                                                                    </button>
                                                                                )
                                                                            })}
                                                                        </div>
                                                                    </div>
                                                                )}

                                                                <button
                                                                    type="button"
                                                                    disabled={
                                                                        guardandoTurnoGc ||
                                                                        !agendaFechaSel ||
                                                                        !agendaHoraSel ||
                                                                        (servicioDraft || '')
                                                                            .toLowerCase()
                                                                            .includes('elecci')
                                                                    }
                                                                    onClick={() =>
                                                                        confirmarTurnoDesdeGiftCard(
                                                                            card,
                                                                            servicioDraft
                                                                        )
                                                                    }
                                                                    className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs shadow-sm transition disabled:opacity-50 cursor-pointer"
                                                                >
                                                                    {guardandoTurnoGc
                                                                        ? 'Guardando turno...'
                                                                        : agendaFechaSel && agendaHoraSel
                                                                          ? `✓ Confirmar Turno (${agendaFechaSel.split('-').reverse().join('/')} · ${agendaHoraSel} hs)`
                                                                          : 'Elegí día y horario para confirmar'}
                                                                </button>
                                                            </div>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        )}

                                        {card.estado === 'canjeada' && (
                                            <div className="bg-stone-50 rounded-xl border border-stone-200 p-2.5 space-y-2 text-[11px]">
                                                <div className="grid grid-cols-2 gap-2">
                                                    <div>
                                                        <span className="text-stone-400 block text-[10px] font-bold uppercase">
                                                            Servicio realizado
                                                        </span>
                                                        <span className="font-bold text-stone-900">
                                                            {card.servicio}
                                                        </span>
                                                    </div>
                                                    <div>
                                                        <span className="text-stone-400 block text-[10px] font-bold uppercase">
                                                            Importe
                                                        </span>
                                                        <span className="font-black text-stone-900">
                                                            {card.monto > 0
                                                                ? `$${card.monto.toLocaleString('es-AR')}`
                                                                : 'Sin importe registrado'}
                                                        </span>
                                                    </div>
                                                </div>
                                                <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-stone-200/70">
                                                    <span
                                                        className={`font-bold ${
                                                            card.pagado === false
                                                                ? 'text-amber-700'
                                                                : 'text-emerald-700'
                                                        }`}
                                                    >
                                                        {card.pagado === false
                                                            ? `⏳ Pendiente de cobro a ${card.de_parte_de || 'compradora'}`
                                                            : `✅ Cobrada (${formatMetodoPagoLabel(card.metodo_pago)})`}
                                                    </span>
                                                    {card.canjeada_en && (
                                                        <span className="text-stone-500">
                                                            Canjeada:{' '}
                                                            {new Date(card.canjeada_en).toLocaleDateString('es-AR')}
                                                        </span>
                                                    )}
                                                </div>
                                                {card.pagado === false && (
                                                    <div className="flex flex-wrap gap-2 pt-1">
                                                        {card.celular_comprador && (
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    avisarCobroCompradorWpp(
                                                                        card,
                                                                        card.servicio,
                                                                        card.monto
                                                                    )
                                                                }
                                                                className="flex-1 py-1.5 px-2 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer"
                                                            >
                                                                <Send className="w-3 h-3" />
                                                                Cobrar por WhatsApp
                                                            </button>
                                                        )}
                                                        <button
                                                            type="button"
                                                            onClick={() => confirmarCobroPostCanje(card)}
                                                            className="flex-1 py-1.5 px-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer"
                                                        >
                                                            <CheckCircle2 className="w-3 h-3" />
                                                            Registrar Cobro
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        )}

                                        <div className="flex items-center justify-end gap-2 pt-1 border-t border-stone-100">
                                            {card.estado === 'activa' && (
                                                <>
                                                    <button
                                                        type="button"
                                                        onClick={async () => {
                                                            const msg = construirMensajeRegalo({
                                                                paraNombre: card.para_nombre,
                                                                deParteDe: card.de_parte_de,
                                                                codigo: card.codigo,
                                                                servicio: servicioDraft,
                                                                adicionalesLabels:
                                                                    card.adicionales_labels,
                                                                validoHasta: card.valido_hasta,
                                                                nombreNegocio,
                                                                direccionSalon,
                                                                urlReserva
                                                            })
                                                            await navigator.clipboard.writeText(msg)
                                                            toast.success('Regalo copiado sin importe ✓')
                                                        }}
                                                        className="px-2.5 py-1 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-[11px] font-bold text-stone-700 flex items-center gap-1 cursor-pointer"
                                                    >
                                                        <Copy className="w-3 h-3" />
                                                        Copiar Regalo
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            marcarCanjeada(
                                                                card,
                                                                card.pagado === false
                                                            )
                                                        }
                                                        className="px-2.5 py-1 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-[11px] font-bold text-emerald-800 flex items-center gap-1 cursor-pointer"
                                                    >
                                                        <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                                        {card.pagado === false
                                                            ? 'Confirmar Servicio y Canjear'
                                                            : 'Marcar Canjeada (Usada en salón)'}
                                                    </button>
                                                </>
                                            )}
                                            {card.pagado !== true &&
                                                card.estado !== 'canjeada' &&
                                                !card.reserva_id && (
                                                    <button
                                                        type="button"
                                                        onClick={() => eliminarCard(card.id)}
                                                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                                                        title="Eliminar registro"
                                                    >
                                                        <Trash2 className="w-3.5 h-3.5" />
                                                    </button>
                                                )}
                                        </div>
                                    </div>
                                )
                            })
                        )}
                    </div>
                ) : (
                    <>
                        {/* Tarjeta Visual de la Gift Card (NUNCA muestra importe $) */}
                        <div className="relative rounded-2xl p-4 sm:p-6 bg-gradient-to-br from-[#FFF5F7] via-[#FFEBF0] to-[#FCE7ED] border-2 border-rose-200/80 shadow-md overflow-hidden text-center">
                            <div className="absolute -top-10 -right-10 w-32 h-32 bg-pink-300/20 rounded-full blur-2xl pointer-events-none" />
                            <div className="absolute -bottom-10 -left-10 w-32 h-32 bg-rose-400/20 rounded-full blur-2xl pointer-events-none" />

                            <div className="relative z-10">
                                <div className="flex items-center justify-between mb-1">
                                    <span className="text-[10px] font-black tracking-[0.25em] uppercase text-rose-500">
                                        EXPERIENCIA EXCLUSIVA
                                    </span>
                                    {(isAdmin || guardadoCodigo) && (
                                        <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-white/90 text-rose-700 border border-rose-200">
                                            {guardadoCodigo || codigoVoucher}
                                        </span>
                                    )}
                                </div>
                                <h2 className="font-editorial text-2xl sm:text-4xl font-extrabold tracking-wide text-stone-900 mb-1">
                                    GIFT CARD
                                </h2>
                                <p className="font-editorial italic text-stone-700 text-xs sm:text-base font-medium mb-3.5">
                                    ¡Nada mejora tu actitud como unas uñas preciosas!
                                </p>

                                <div className="space-y-2 text-left bg-white/95 rounded-xl p-3.5 border border-rose-200/70 text-xs">
                                    <div>
                                        <span className="text-[10px] font-bold uppercase tracking-wider text-rose-600 block">
                                            Vale por:
                                        </span>
                                        <p className="font-bold text-stone-900 text-sm">
                                            {servicio || 'Servicio a elección'}
                                        </p>
                                        {adicionalesLabelsSel.length > 0 && (
                                            <p className="text-[11px] font-semibold text-rose-700 mt-0.5">
                                                ✨ Incluye: +{adicionalesLabelsSel.join(' · +')}
                                            </p>
                                        )}
                                    </div>
                                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-rose-100">
                                        <div>
                                            <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400 block">
                                                Para:
                                            </span>
                                            <p className="font-semibold text-stone-800 truncate">
                                                {paraNombre || 'A designar'}
                                            </p>
                                            {deParteDe && (
                                                <p className="text-[10px] text-stone-500 truncate">
                                                    De: {deParteDe}
                                                </p>
                                            )}
                                        </div>
                                        <div>
                                            <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400 block">
                                                Válido hasta el día:
                                            </span>
                                            <p className="font-semibold text-stone-800">
                                                {fechaLatam}
                                            </p>
                                        </div>
                                    </div>
                                </div>

                                <div className="mt-3 pt-2 border-t border-rose-200/60 flex flex-col items-center justify-center text-center">
                                    <p className="font-editorial text-xs font-bold text-stone-800 tracking-wide">
                                        {nombreNegocio}
                                    </p>
                                    <p className="text-[11px] text-stone-600 font-medium">
                                        Cel: {whatsappSalon.replace(/^549/, '')} • {direccionSalon}
                                    </p>
                                </div>
                            </div>
                        </div>

                        {/* Formulario de personalización */}
                        <div className="space-y-3 bg-stone-50 rounded-2xl p-4 border border-stone-200/70 text-xs">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="block font-bold text-stone-700 mb-1">
                                        ¿A quién se la regalás? *
                                    </label>
                                    <input
                                        type="text"
                                        placeholder="Ej: Rocío Méndez"
                                        value={paraNombre}
                                        onChange={e => setParaNombre(e.target.value)}
                                        className="w-full bg-white border border-stone-200 rounded-xl px-3 py-2.5 text-stone-900 focus:outline-none focus:ring-2 focus:ring-rose-400 font-medium"
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-stone-700 mb-1">
                                        De parte de {isAdmin ? '(Opcional)' : '*'}
                                    </label>
                                    <input
                                        type="text"
                                        placeholder="Ej: Romina / Mamá..."
                                        value={deParteDe}
                                        onChange={e => setDeParteDe(e.target.value)}
                                        className="w-full bg-white border border-stone-200 rounded-xl px-3 py-2.5 text-stone-900 focus:outline-none focus:ring-2 focus:ring-rose-400 font-medium"
                                    />
                                </div>
                            </div>

                            {!isAdmin && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div>
                                        <label className="block font-bold text-stone-700 mb-1">
                                            Tu WhatsApp * (para coordinar el pago)
                                        </label>
                                        <input
                                            type="tel"
                                            placeholder="Ej: 3814556677 (sin 0 ni 15)"
                                            value={celularComprador}
                                            onChange={e =>
                                                setCelularComprador(
                                                    e.target.value.replace(/\D/g, '')
                                                )
                                            }
                                            className="w-full bg-white border border-stone-200 rounded-xl px-3 py-2.5 text-stone-900 focus:outline-none focus:ring-2 focus:ring-rose-400 font-medium"
                                        />
                                    </div>
                                    <div>
                                        <label className="block font-bold text-stone-700 mb-1">
                                            WhatsApp de la agasajada (Opcional)
                                        </label>
                                        <input
                                            type="tel"
                                            placeholder="Opcional: o coordiná con la dueña"
                                            value={celularEnvio}
                                            onChange={e =>
                                                setCelularEnvio(
                                                    e.target.value.replace(/\D/g, '')
                                                )
                                            }
                                            className="w-full bg-white border border-stone-200 rounded-xl px-3 py-2.5 text-stone-900 focus:outline-none focus:ring-2 focus:ring-rose-400 font-medium"
                                        />
                                    </div>
                                </div>
                            )}

                            {isAdmin && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div>
                                        <label className="block font-bold text-stone-700 mb-1">
                                            WhatsApp de la agasajada (para enviar regalo)
                                        </label>
                                        <input
                                            type="tel"
                                            placeholder="Ej: 3814556677"
                                            value={celularEnvio}
                                            onChange={e =>
                                                setCelularEnvio(e.target.value.replace(/\D/g, ''))
                                            }
                                            className="w-full bg-white border border-stone-200 rounded-xl px-3 py-2.5 text-stone-900 focus:outline-none focus:ring-2 focus:ring-rose-400 font-medium"
                                        />
                                    </div>
                                    <div>
                                        <label className="block font-bold text-stone-700 mb-1">
                                            WhatsApp del comprador (Opcional)
                                        </label>
                                        <input
                                            type="tel"
                                            placeholder="Ej: 3814556677"
                                            value={celularComprador}
                                            onChange={e =>
                                                setCelularComprador(
                                                    e.target.value.replace(/\D/g, '')
                                                )
                                            }
                                            className="w-full bg-white border border-stone-200 rounded-xl px-3 py-2.5 text-stone-900 focus:outline-none focus:ring-2 focus:ring-rose-400 font-medium"
                                        />
                                    </div>
                                </div>
                            )}

                            <div>
                                <label className="block font-bold text-stone-700 mb-1">
                                    Servicio del Voucher
                                </label>
                                <select
                                    value={servicio}
                                    onChange={e => setServicio(e.target.value)}
                                    className="w-full bg-white border border-stone-200 rounded-xl px-3 py-2.5 text-stone-900 font-medium focus:outline-none focus:ring-2 focus:ring-rose-400"
                                >
                                    <option value="Servicio de Manicuría a Elección">
                                        Cualquier servicio a elección ✨
                                    </option>
                                    {serviciosPrincipales.map(s => (
                                        <option key={s.id} value={s.nombre}>
                                            {s.nombre} (${s.precio.toLocaleString('es-AR')})
                                        </option>
                                    ))}
                                    {servicio &&
                                        servicio !== 'Servicio de Manicuría a Elección' &&
                                        !serviciosPrincipales.some(
                                            s =>
                                                s.nombre.toLowerCase() ===
                                                servicio.trim().toLowerCase()
                                        ) && <option value={servicio}>{servicio}</option>}
                                </select>
                            </div>

                            {/* Adicionales & Nail Art (Selector desplegable compacto + chips removibles) */}
                            <div>
                                <div className="flex items-center justify-between mb-1">
                                    <label className="font-bold text-stone-700 flex items-center gap-1">
                                        <Sparkles className="w-3.5 h-3.5 text-rose-500" />
                                        Adicionales &amp; Nail Art (Opcional)
                                    </label>
                                    {adicionalesSel.length > 0 && (
                                        <span className="text-[11px] font-bold text-rose-600">
                                            +${montoAdicionalesSel.toLocaleString('es-AR')}
                                        </span>
                                    )}
                                </div>
                                <select
                                    value=""
                                    onChange={e => {
                                        const val = e.target.value
                                        if (val && !adicionalesSel.includes(val)) {
                                            setAdicionalesSel(prev => [...prev, val])
                                        }
                                    }}
                                    className="w-full bg-white border border-stone-200 rounded-xl px-3 py-2.5 text-stone-700 font-medium focus:outline-none focus:ring-2 focus:ring-rose-400 cursor-pointer"
                                >
                                    <option value="">
                                        {adicionalesSel.length === 0
                                            ? '— Agregar servicio adicional o decoración (opcional) —'
                                            : '+ Agregar otro adicional...'}
                                    </option>
                                    {ADICIONALES_CATALOGO.filter(
                                        a => !adicionalesSel.includes(a.id)
                                    ).map(adic => (
                                        <option key={adic.id} value={adic.id}>
                                            {adic.label} (+${adic.precio.toLocaleString('es-AR')})
                                        </option>
                                    ))}
                                </select>

                                {adicionalesSel.length > 0 && (
                                    <div className="flex flex-wrap gap-1.5 mt-2">
                                        {adicionalesSel.map(id => {
                                            const adic = ADICIONALES_CATALOGO.find(a => a.id === id)
                                            if (!adic) return null
                                            return (
                                                <span
                                                    key={id}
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
                            </div>

                            {!isAdmin && (
                                <div className="rounded-xl bg-white border border-rose-200/80 px-3 py-2.5 text-[11px] text-stone-700 flex items-center justify-between gap-2">
                                    <span>
                                        {montoNumerico > 0
                                            ? 'Valor del servicio a abonar:'
                                            : 'Servicio a elección:'}
                                    </span>
                                    <span className="font-black text-rose-600">
                                        {montoNumerico > 0
                                            ? `$${montoNumerico.toLocaleString('es-AR')}`
                                            : 'A coordinar con el salón'}
                                    </span>
                                </div>
                            )}

                            {isAdmin && (
                                <>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div>
                                            <label className="block font-bold text-stone-700 mb-1">
                                                Valor / Monto ($) — uso interno
                                            </label>
                                            <input
                                                type="number"
                                                min={0}
                                                step={500}
                                                placeholder="Ej: 24000"
                                                value={monto}
                                                onChange={e => setMonto(e.target.value)}
                                                className="w-full bg-white border border-stone-200 rounded-xl px-3 py-2.5 text-stone-900 focus:outline-none focus:ring-2 focus:ring-rose-400 font-bold"
                                            />
                                        </div>
                                        <div>
                                            <label className="block font-bold text-stone-700 mb-1">
                                                Válido hasta:
                                            </label>
                                            <input
                                                type="date"
                                                min={hoyStr}
                                                value={validoHasta}
                                                onChange={e => setValidoHasta(e.target.value)}
                                                className="w-full bg-white border border-stone-200 rounded-xl px-3 py-2.5 text-stone-900 focus:outline-none focus:ring-2 focus:ring-rose-400 font-medium"
                                            />
                                        </div>
                                    </div>

                                    <div>
                                        <label className="block font-bold text-stone-700 mb-1">
                                            Medio de Pago Cobrado (uso interno)
                                        </label>
                                        <select
                                            value={metodoPago}
                                            onChange={e =>
                                                setMetodoPago(
                                                    e.target.value as
                                                        | 'local'
                                                        | 'transferencia'
                                                        | 'mp'
                                                )
                                            }
                                            className="w-full bg-white border border-stone-200 rounded-xl px-3 py-2.5 text-stone-900 font-bold focus:outline-none focus:ring-2 focus:ring-rose-400"
                                        >
                                            <option value="local">
                                                💵 Efectivo / En el Salón
                                            </option>
                                            <option value="transferencia">
                                                🏦 Transferencia / Alias
                                            </option>
                                            <option value="mp">💳 Mercado Pago</option>
                                        </select>
                                    </div>
                                </>
                            )}
                        </div>

                        <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
                            <Clock className="w-4 h-4 shrink-0 text-emerald-600" />
                            <span>
                                {isAdmin
                                    ? 'El importe y medio de pago se guardan solo en tu registro interno; no aparecen en la tarjeta ni en el mensaje para la agasajada.'
                                    : `Medios de pago aceptados: Efectivo y Transferencia bancaria${config?.pagos_habilitados ? ' y Mercado Pago' : ''}. El importe no se muestra en la tarjeta de regalo.`}
                            </span>
                        </div>
                    </>
                )}
                    </>
                )}
            </div>
        </BottomSheetModal>
    )
}
