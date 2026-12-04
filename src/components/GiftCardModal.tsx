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
    RefreshCw
} from 'lucide-react'
import { toast } from 'sonner'
import BottomSheetModal from './ui/BottomSheetModal'
import { abrirWhatsAppSeguro } from './ui/WhatsAppActionPrompt'
import {
    esServicioPrincipal,
    formatMetodoPagoLabel
} from '@/lib/utils'
import type { GiftCardEmitida } from '@/lib/reservas-server'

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
        direccion?: string
        pagos_habilitados?: boolean
    } | null
    serviciosCatalogo?: ServicioGiftCard[]
}

const generarCodigoVoucher = () =>
    `GC-${Math.floor(1000 + Math.random() * 9000)}`

export default function GiftCardModal({
    isOpen,
    onClose,
    isAdmin = false,
    defaultServicio = 'Servicio de Manicuría a Elección',
    clienteDestino,
    config,
    serviciosCatalogo
}: GiftCardModalProps) {
    const [tabActiva, setTabActiva] = useState<'emitir' | 'historial'>('emitir')
    const [paraNombre, setParaNombre] = useState(clienteDestino?.nombre || '')
    const [deParteDe, setDeParteDe] = useState('')
    const [celularEnvio, setCelularEnvio] = useState(clienteDestino?.celular || '')
    const [servicio, setServicio] = useState(defaultServicio)
    const [monto, setMonto] = useState<string>('')
    const [metodoPago, setMetodoPago] = useState<'local' | 'transferencia' | 'mp'>('local')
    const [codigoVoucher, setCodigoVoucher] = useState(generarCodigoVoucher)
    const [validoHasta, setValidoHasta] = useState(() => {
        const d = new Date()
        d.setDate(d.getDate() + 45)
        return d.toISOString().split('T')[0]
    })
    const [copiado, setCopiado] = useState(false)
    const [guardando, setGuardando] = useState(false)
    const [guardadoCodigo, setGuardadoCodigo] = useState<string | null>(null)
    const [serviciosLista, setServiciosLista] = useState<ServicioGiftCard[]>(
        serviciosCatalogo || []
    )
    const [historialCards, setHistorialCards] = useState<GiftCardEmitida[]>([])
    const [cargandoHistorial, setCargandoHistorial] = useState(false)

    const hoyStr = new Date(Date.now() - 3 * 3600 * 1000)
        .toISOString()
        .split('T')[0]

    const nombreNegocio =
        config?.nombre_negocio || 'Pintaditas Nails by Mili Tripolone'
    const whatsappSalonRaw = (config?.whatsapp || '5493816988692').replace(/\D/g, '')
    const whatsappSalon = whatsappSalonRaw.startsWith('54')
        ? whatsappSalonRaw
        : `549${whatsappSalonRaw}`
    const direccionSalon =
        config?.direccion || 'Bartolomé Mitre 155, B° 25 de Mayo • Lules, Tucumán'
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
        setTabActiva('emitir')
        setParaNombre(clienteDestino?.nombre || '')
        setCelularEnvio((clienteDestino?.celular || '').replace(/\D/g, ''))
        setServicio(defaultServicio || 'Servicio de Manicuría a Elección')
        setCodigoVoucher(generarCodigoVoucher())
        setGuardadoCodigo(null)
        setDeParteDe('')
    }, [isOpen, clienteDestino?.nombre, clienteDestino?.celular, defaultServicio])

    useEffect(() => {
        if (!isOpen) return
        if (serviciosCatalogo && serviciosCatalogo.length > 0) {
            setServiciosLista(serviciosCatalogo)
        } else {
            fetch('/api/servicios')
                .then(r => (r.ok ? r.json() : null))
                .then(data => {
                    if (Array.isArray(data?.servicios)) {
                        setServiciosLista(data.servicios)
                    }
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
                    }
                })
                .catch(() => {})
                .finally(() => setCargandoHistorial(false))
        }
    }, [isOpen, isAdmin, serviciosCatalogo])

    // Sincronizar monto automático cuando cambia el servicio seleccionado
    useEffect(() => {
        if (!isOpen) return
        const match = serviciosPrincipales.find(
            s => s.nombre.toLowerCase() === servicio.trim().toLowerCase()
        )
        if (match) {
            setMonto(String(match.precio))
        } else if (servicio === 'Servicio de Manicuría a Elección') {
            setMonto(prev => prev || '')
        }
    }, [servicio, serviciosPrincipales, isOpen])

    const fechaLatam = validoHasta.split('-').reverse().join('/')
    const montoNumerico = Math.max(0, parseInt(monto.replace(/\D/g, ''), 10) || 0)

    const textoWhatsAppCliente = `¡Hola! 🌸 Quiero solicitar una *GIFT CARD DE REGALO* de *${nombreNegocio}* 🎁✨
• *Para:* ${paraNombre || 'Una persona especial'}
• *De parte de:* ${deParteDe || 'Yo'}
• *Vale por:* ${servicio}${montoNumerico > 0 ? ` ($${montoNumerico.toLocaleString('es-AR')})` : ''}
• *Válido hasta:* ${fechaLatam}
¿Me pasás los datos para abonarla y recibir la tarjeta digital? ¡Muchas gracias! 💕`

    const textoWhatsAppAdmin = `🎁✨ *¡TENÉS UNA GIFT CARD DE REGALO!* ✨🎁
¡Hola ${paraNombre || 'hermosa'}! Te regalaron una experiencia en *${nombreNegocio}* 💅🌸

_¡Nada mejora tu actitud, cómo unas uñas preciosas!_

• *Código de Voucher:* ${codigoVoucher}
• *Vale por:* ${servicio}${montoNumerico > 0 ? ` ($${montoNumerico.toLocaleString('es-AR')})` : ''}
• *Válido hasta el día:* ${fechaLatam}
${deParteDe ? `• *De parte de:* ${deParteDe}\n` : ''}
📍 *Salón:* ${direccionSalon}
📲 *Reservá tu turno online en:* ${urlReserva}
o escribinos a este WhatsApp. ¡Te esperamos para mimarte! 🥂💕`

    const mensajeAEnviar = isAdmin ? textoWhatsAppAdmin : textoWhatsAppCliente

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
                    celular_destino: celularEnvio.trim() || undefined,
                    servicio,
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
        }
        const celLimpio = (isAdmin ? celularEnvio : whatsappSalon).replace(/\D/g, '')
        if (isAdmin && !celLimpio) {
            toast.info('Gift Card guardada. Ingresá un WhatsApp para enviarla directo.')
            return
        }
        const celFinal = celLimpio.startsWith('54') ? celLimpio : `549${celLimpio}`
        const url = `https://wa.me/${celFinal}?text=${encodeURIComponent(mensajeAEnviar)}`
        const { bloqueado } = abrirWhatsAppSeguro(url)
        if (bloqueado) {
            toast.info('Si no se abrió WhatsApp, usá "Copiar Texto" y pegalo en el chat.')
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

    const toggleEstadoCard = async (card: GiftCardEmitida) => {
        const nuevoEstado = card.estado === 'activa' ? 'canjeada' : 'activa'
        try {
            const res = await fetch('/api/admin/gift-cards', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id: card.id, estado: nuevoEstado })
            })
            if (!res.ok) throw new Error()
            setHistorialCards(prev =>
                prev.map(c =>
                    c.id === card.id ? { ...c, estado: nuevoEstado } : c
                )
            )
            toast.success(
                nuevoEstado === 'canjeada'
                    ? `Voucher ${card.codigo} marcado como canjeado`
                    : `Voucher ${card.codigo} reactivado`
            )
        } catch {
            toast.error('No se pudo actualizar el voucher')
        }
    }

    const eliminarCard = async (id: string) => {
        try {
            const res = await fetch(`/api/admin/gift-cards?id=${encodeURIComponent(id)}`, {
                method: 'DELETE'
            })
            if (!res.ok) throw new Error()
            setHistorialCards(prev => prev.filter(c => c.id !== id))
            toast.success('Gift Card eliminada del historial')
        } catch {
            toast.error('No se pudo eliminar')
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
            title={isAdmin ? 'Emitir Gift Card de Regalo' : 'Regalá una Gift Card de Uñas'}
            subtitle={nombreNegocio}
            footer={
                tabActiva === 'emitir' ? (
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
                            className={`flex-1 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                                tabActiva === 'historial'
                                    ? 'bg-white text-stone-900 shadow-xs'
                                    : 'text-stone-600 hover:text-stone-900'
                            }`}
                        >
                            📋 Emitidas ({historialCards.length})
                        </button>
                    </div>
                )}

                {tabActiva === 'historial' && isAdmin ? (
                    <div className="space-y-2.5">
                        {cargandoHistorial ? (
                            <p className="text-xs text-stone-500 text-center py-8">
                                Cargando Gift Cards emitidas...
                            </p>
                        ) : historialCards.length === 0 ? (
                            <div className="text-center py-8 bg-stone-50 rounded-2xl border border-stone-200 text-xs text-stone-500">
                                Todavía no registraste ninguna Gift Card emitida.
                            </div>
                        ) : (
                            historialCards.map(card => {
                                const vencida =
                                    card.estado === 'activa' && card.valido_hasta < hoyStr
                                return (
                                    <div
                                        key={card.id}
                                        className="rounded-2xl border border-stone-200 bg-white p-3.5 text-xs space-y-2 shadow-2xs"
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <div className="flex items-center gap-2">
                                                <span className="font-black text-rose-600 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-md">
                                                    {card.codigo}
                                                </span>
                                                <span className="font-bold text-stone-900">
                                                    {card.para_nombre}
                                                </span>
                                            </div>
                                            <span
                                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                                    card.estado === 'canjeada'
                                                        ? 'bg-stone-100 text-stone-600 border-stone-200'
                                                        : vencida
                                                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                                                          : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                }`}
                                            >
                                                {card.estado === 'canjeada'
                                                    ? '✓ Canjeada'
                                                    : vencida
                                                      ? 'Vencida'
                                                      : 'Activa'}
                                            </span>
                                        </div>
                                        <div className="text-stone-600 flex flex-wrap gap-x-3 gap-y-1 text-[11px]">
                                            <span>💅 {card.servicio}</span>
                                            {card.monto > 0 && (
                                                <span className="font-bold text-stone-900">
                                                    ${card.monto.toLocaleString('es-AR')}
                                                </span>
                                            )}
                                            <span>
                                                💳 {formatMetodoPagoLabel(card.metodo_pago)}
                                            </span>
                                            <span>
                                                📅 Vence:{' '}
                                                {card.valido_hasta.split('-').reverse().join('/')}
                                            </span>
                                            {card.de_parte_de && (
                                                <span>🎁 De: {card.de_parte_de}</span>
                                            )}
                                        </div>
                                        <div className="flex items-center justify-end gap-2 pt-1 border-t border-stone-100">
                                            <button
                                                type="button"
                                                onClick={() => toggleEstadoCard(card)}
                                                className="px-2.5 py-1 rounded-lg border border-stone-200 bg-stone-50 hover:bg-stone-100 text-[11px] font-bold text-stone-700 flex items-center gap-1 cursor-pointer"
                                            >
                                                {card.estado === 'activa' ? (
                                                    <>
                                                        <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                                        Marcar Canjeada
                                                    </>
                                                ) : (
                                                    <>
                                                        <RefreshCw className="w-3 h-3 text-indigo-600" />
                                                        Reactivar
                                                    </>
                                                )}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => eliminarCard(card.id)}
                                                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                                                title="Eliminar registro"
                                            >
                                                <Trash2 className="w-3.5 h-3.5" />
                                            </button>
                                        </div>
                                    </div>
                                )
                            })
                        )}
                    </div>
                ) : (
                    <>
                        {/* Tarjeta Visual de la Gift Card */}
                        <div className="relative rounded-2xl p-4 sm:p-6 bg-gradient-to-br from-[#FFF5F7] via-[#FFEBF0] to-[#FCE7ED] border-2 border-rose-200/80 shadow-md overflow-hidden text-center">
                            <div className="absolute -top-10 -right-10 w-32 h-32 bg-pink-300/20 rounded-full blur-2xl pointer-events-none" />
                            <div className="absolute -bottom-10 -left-10 w-32 h-32 bg-rose-400/20 rounded-full blur-2xl pointer-events-none" />

                            <div className="relative z-10">
                                <div className="flex items-center justify-between mb-1">
                                    <span className="text-[10px] font-black tracking-[0.25em] uppercase text-rose-500">
                                        EXPERIENCIA EXCLUSIVA
                                    </span>
                                    {isAdmin && (
                                        <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-white/90 text-rose-700 border border-rose-200">
                                            {codigoVoucher}
                                        </span>
                                    )}
                                </div>
                                <h2 className="font-editorial text-2xl sm:text-4xl font-extrabold tracking-wide text-stone-900 mb-1">
                                    GIFT CARD
                                </h2>
                                <p className="font-editorial italic text-stone-700 text-xs sm:text-base font-medium mb-3.5">
                                    ¡Nada mejora tu actitud, cómo unas uñas preciosas!
                                </p>

                                <div className="space-y-2 text-left bg-white/95 rounded-xl p-3.5 border border-rose-200/70 text-xs">
                                    <div className="flex items-start justify-between gap-2">
                                        <div>
                                            <span className="text-[10px] font-bold uppercase tracking-wider text-rose-600 block">
                                                Vale por:
                                            </span>
                                            <p className="font-bold text-stone-900 text-sm">
                                                {servicio || 'Servicio a elección'}
                                            </p>
                                        </div>
                                        {montoNumerico > 0 && (
                                            <span className="text-sm font-black text-rose-600 shrink-0">
                                                ${montoNumerico.toLocaleString('es-AR')}
                                            </span>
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
                                        De parte de (Opcional)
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

                            {isAdmin && (
                                <div>
                                    <label className="block font-bold text-stone-700 mb-1">
                                        WhatsApp para enviar (Sin 0 ni 15)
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

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="block font-bold text-stone-700 mb-1">
                                        Valor / Monto ($)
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

                            {isAdmin && (
                                <div>
                                    <label className="block font-bold text-stone-700 mb-1">
                                        Medio de Pago Cobrado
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
                                        <option value="local">💵 Efectivo / En el Salón</option>
                                        <option value="transferencia">
                                            🏦 Transferencia / Alias
                                        </option>
                                        <option value="mp">💳 Mercado Pago</option>
                                    </select>
                                </div>
                            )}
                        </div>

                        <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
                            <span>💵</span>
                            <span>
                                <strong>Medios de pago aceptados:</strong> Efectivo,
                                Transferencia bancaria
                                {config?.pagos_habilitados ? ' y Mercado Pago' : ''}.
                            </span>
                        </div>
                    </>
                )}
            </div>
        </BottomSheetModal>
    )
}
