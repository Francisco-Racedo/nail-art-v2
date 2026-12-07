'use client'

import React, { useMemo, useState, useEffect } from 'react'
import {
    CalendarPlus,
    ClipboardList,
    Sparkles,
    CreditCard,
    Clock,
    FileText,
    Gift,
    ExternalLink,
    RefreshCw,
    CheckCircle2
} from 'lucide-react'
import BottomSheetModal from '../ui/BottomSheetModal'
import { formatearFechaHoraArg } from '@/lib/utils'
import type { ResumenCliente, TurnoHistorialCliente } from '@/lib/reservas-server'

function getEstadoBadge(estado: string): { label: string; cls: string } {
    switch (estado) {
        case 'completado':
            return {
                label: '✓ Cobrado',
                cls: 'bg-emerald-50 text-emerald-700 border-emerald-200'
            }
        case 'confirmado':
            return {
                label: 'Confirmado',
                cls: 'bg-sky-50 text-sky-700 border-sky-200'
            }
        case 'pendiente':
            return {
                label: 'Pendiente',
                cls: 'bg-amber-50 text-amber-800 border-amber-200'
            }
        case 'ausente':
            return {
                label: 'Ausente',
                cls: 'bg-rose-50 text-rose-700 border-rose-200'
            }
        case 'cancelado':
            return {
                label: 'Cancelado',
                cls: 'bg-stone-100 text-stone-600 border-stone-200'
            }
        default:
            return {
                label: estado,
                cls: 'bg-stone-100 text-stone-600 border-stone-200'
            }
    }
}

function getEstadoPagoInfo(t: TurnoHistorialCliente): { label: string; cls: string } {
    if (t.estado === 'completado') {
        return {
            label: `Pagado · ${t.metodoPagoLabel || 'Efectivo'}`,
            cls: 'text-emerald-700 bg-emerald-50/70 border-emerald-200'
        }
    }
    if (t.estadoPago === 'pagado_total') {
        return {
            label: `Pagado Total · ${t.metodoPagoLabel || 'Efectivo'}`,
            cls: 'text-emerald-700 bg-emerald-50/70 border-emerald-200'
        }
    }
    if (
        (t.estado === 'cancelado' || t.estado === 'ausente') &&
        (t.estadoPago === 'pagado_sena' || t.estadoPago === 'pagado_total') &&
        t.montoAbonado > 0
    ) {
        return {
            label: `Seña retenida $${t.montoAbonado.toLocaleString('es-AR')} (${t.metodoPagoLabel || 'Transferencia'})`,
            cls: 'text-indigo-700 bg-indigo-50/70 border-indigo-200'
        }
    }
    if (t.estadoPago === 'pagado_sena' && t.montoAbonado > 0) {
        return {
            label: `Seña $${t.montoAbonado.toLocaleString('es-AR')} (${t.metodoPagoLabel || 'Transferencia'}) · Resta $${t.saldoRestante.toLocaleString('es-AR')}`,
            cls: 'text-indigo-700 bg-indigo-50/70 border-indigo-200'
        }
    }
    return {
        label: `Sin cobro · ${t.metodoPagoLabel || 'Efectivo'}`,
        cls: 'text-amber-800 bg-amber-50/70 border-amber-200'
    }
}

export function HistorialTurnosContent({ cliente }: { cliente: ResumenCliente }) {
    const [vista, setVista] = useState<'turnos' | 'gift_cards'>('turnos')
    const [filtroEstado, setFiltroEstado] = useState<'todos' | 'completado' | 'agenda' | 'baja'>(
        'todos'
    )

    useEffect(() => {
        setVista('turnos')
        setFiltroEstado('todos')
    }, [cliente.key])

    const resumen = useMemo(() => {
        const completados = cliente.turnos.filter(t => t.estado === 'completado').length
        const enAgenda = cliente.turnos.filter(
            t => t.estado === 'confirmado' || t.estado === 'pendiente'
        ).length
        const bajas = cliente.turnos.filter(
            t => t.estado === 'ausente' || t.estado === 'cancelado'
        ).length
        const ticketPromedio =
            completados > 0 ? Math.round(cliente.totalInvertido / completados) : 0
        return { completados, enAgenda, bajas, ticketPromedio }
    }, [cliente])

    const turnosFiltrados = useMemo(() => {
        return cliente.turnos.filter(t => {
            if (filtroEstado === 'completado') return t.estado === 'completado'
            if (filtroEstado === 'agenda')
                return t.estado === 'confirmado' || t.estado === 'pendiente'
            if (filtroEstado === 'baja') return t.estado === 'ausente' || t.estado === 'cancelado'
            return true
        })
    }, [cliente.turnos, filtroEstado])

    const giftCards = cliente.giftCards || []

    return (
        <div className="space-y-4">
            {/* 1. Resumen KPI del Historial */}
            <div className="grid grid-cols-4 gap-2 bg-stone-50/90 p-2.5 rounded-2xl border border-stone-200/80 text-center">
                <div>
                    <span className="text-[9px] font-bold uppercase text-stone-400 block">
                        Cobrados
                    </span>
                    <span className="text-sm font-black text-emerald-700">
                        {resumen.completados}
                    </span>
                </div>
                <div className="border-l border-stone-200/80">
                    <span className="text-[9px] font-bold uppercase text-stone-400 block">
                        En Agenda
                    </span>
                    <span className="text-sm font-black text-sky-700">{resumen.enAgenda}</span>
                </div>
                <div className="border-l border-stone-200/80">
                    <span className="text-[9px] font-bold uppercase text-stone-400 block">
                        Bajas
                    </span>
                    <span className="text-sm font-black text-rose-600">{resumen.bajas}</span>
                </div>
                <div className="border-l border-stone-200/80">
                    <span className="text-[9px] font-bold uppercase text-stone-400 block">
                        Ticket Prom.
                    </span>
                    <span className="text-sm font-black text-stone-900">
                        ${resumen.ticketPromedio.toLocaleString('es-AR')}
                    </span>
                </div>
            </div>

            {/* 2. Selector Turnos vs Gift Cards (si la clienta tiene Gift Cards vinculadas) */}
            {giftCards.length > 0 && (
                <div className="grid grid-cols-2 gap-1.5 bg-stone-100 p-1 rounded-2xl border border-stone-200/80">
                    <button
                        type="button"
                        onClick={() => setVista('turnos')}
                        className={`py-1.5 px-3 rounded-xl text-xs font-bold transition cursor-pointer ${
                            vista === 'turnos'
                                ? 'bg-white text-stone-900 shadow-2xs'
                                : 'text-stone-500 hover:text-stone-800'
                        }`}
                    >
                        💅 Turnos ({cliente.turnos.length})
                    </button>
                    <button
                        type="button"
                        onClick={() => setVista('gift_cards')}
                        className={`py-1.5 px-3 rounded-xl text-xs font-bold transition cursor-pointer ${
                            vista === 'gift_cards'
                                ? 'bg-white text-pink-700 shadow-2xs'
                                : 'text-stone-500 hover:text-stone-800'
                        }`}
                    >
                        🎁 Gift Cards ({giftCards.length})
                    </button>
                </div>
            )}

            {vista === 'gift_cards' && giftCards.length > 0 ? (
                <div className="space-y-2.5">
                    {giftCards.map(gc => (
                        <div
                            key={gc.id}
                            className="p-3.5 rounded-2xl bg-gradient-to-r from-pink-50/60 to-amber-50/40 border border-pink-200/80 space-y-1.5"
                        >
                            <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                    <span className="font-mono text-xs font-black text-pink-700 bg-white border border-pink-200 px-2 py-0.5 rounded-lg">
                                        {gc.codigo}
                                    </span>
                                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-white border border-stone-200 text-stone-600">
                                        {gc.rol === 'agasajada' ? '🎁 Recibida' : '💳 Comprada'}
                                    </span>
                                </div>
                                <span className="text-sm font-black text-stone-900">
                                    ${gc.monto.toLocaleString('es-AR')}
                                </span>
                            </div>
                            <p className="text-xs font-bold text-stone-800">{gc.servicio}</p>
                            {gc.adicionales_labels && gc.adicionales_labels.length > 0 && (
                                <div className="flex flex-wrap gap-1">
                                    {gc.adicionales_labels.map((lbl, i) => (
                                        <span
                                            key={i}
                                            className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-lg bg-white text-rose-700 border border-rose-200"
                                        >
                                            <Sparkles className="w-2.5 h-2.5" />+{lbl}
                                        </span>
                                    ))}
                                </div>
                            )}
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-500">
                                <span>
                                    {gc.rol === 'agasajada'
                                        ? `De parte de: ${gc.de_parte_de || 'Regalo'}`
                                        : `Para: ${gc.para_nombre}`}
                                </span>
                                <span
                                    className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                                        gc.estado === 'canjeada'
                                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                            : gc.estado === 'activa'
                                              ? 'bg-sky-50 text-sky-700 border-sky-200'
                                              : 'bg-amber-50 text-amber-800 border-amber-200'
                                    }`}
                                >
                                    {gc.estado === 'canjeada'
                                        ? '✓ Canjeada'
                                        : gc.estado === 'activa'
                                          ? 'Activa'
                                          : 'Pendiente de pago'}
                                </span>
                            </div>
                        </div>
                    ))}
                </div>
            ) : (
                <>
                    {/* 3. Filtros rápidos por estado */}
                    {cliente.turnos.length > 1 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                            {(
                                [
                                    ['todos', `Todos (${cliente.turnos.length})`],
                                    ['completado', `Cobrados (${resumen.completados})`],
                                    ['agenda', `En Agenda (${resumen.enAgenda})`],
                                    ['baja', `Bajas (${resumen.bajas})`]
                                ] as const
                            ).map(([id, label]) => (
                                <button
                                    key={id}
                                    type="button"
                                    onClick={() => setFiltroEstado(id)}
                                    className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
                                        filtroEstado === id
                                            ? 'bg-stone-900 text-white border-stone-900'
                                            : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-50'
                                    }`}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>
                    )}

                    {/* 4. Lista Enriquecida de Turnos */}
                    {turnosFiltrados.length === 0 ? (
                        <p className="text-sm text-stone-400 py-8 text-center">
                            No hay turnos registrados con este filtro.
                        </p>
                    ) : (
                        <div className="space-y-3">
                            {turnosFiltrados.map(t => {
                                const estadoBadge = getEstadoBadge(t.estado)
                                const pagoInfo = getEstadoPagoInfo(t)
                                const servicioLimpio = (t.servicio || '').split('(')[0].trim()

                                return (
                                    <div
                                        key={t.id}
                                        className="p-4 rounded-2xl bg-white border border-stone-200/90 shadow-2xs space-y-2.5"
                                    >
                                        {/* Fila superior: Fecha/Hora + Estado + Total */}
                                        <div className="flex items-start justify-between gap-3">
                                            <div className="space-y-1 min-w-0">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <span className="text-xs font-black text-stone-900 flex items-center gap-1">
                                                        📅 {t.fecha.split('-').reverse().join('/')} ·{' '}
                                                        {t.horario} hs
                                                    </span>
                                                    <span
                                                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${estadoBadge.cls}`}
                                                    >
                                                        {estadoBadge.label}
                                                    </span>
                                                    {t.reprogramado && (
                                                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 inline-flex items-center gap-0.5">
                                                            <RefreshCw className="w-2.5 h-2.5" />
                                                            Reprog.
                                                        </span>
                                                    )}
                                                    {t.ocupaBloqueSiguiente && (
                                                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200 inline-flex items-center gap-0.5">
                                                            <Clock className="w-2.5 h-2.5" />
                                                            Turno largo
                                                        </span>
                                                    )}
                                                </div>

                                                <p className="text-sm font-extrabold text-stone-800">
                                                    {servicioLimpio}
                                                </p>
                                            </div>

                                            <div className="text-right shrink-0">
                                                <span className="block text-base font-black text-stone-900">
                                                    ${t.precioFinal.toLocaleString('es-AR')}
                                                </span>
                                                {(t.montoAdicionales > 0 ||
                                                    t.descuento_aplicado > 0) && (
                                                    <span className="text-[10px] text-stone-400 font-medium block">
                                                        Base $
                                                        {(
                                                            t.precioBaseServicio || t.precioBase
                                                        ).toLocaleString('es-AR')}
                                                        {t.montoAdicionales > 0 &&
                                                            ` + $${t.montoAdicionales.toLocaleString('es-AR')}`}
                                                    </span>
                                                )}
                                            </div>
                                        </div>

                                        {/* Adicionales & Nail Art */}
                                        {t.adicionalesLabels && t.adicionalesLabels.length > 0 && (
                                            <div className="flex flex-wrap gap-1">
                                                {t.adicionalesLabels.map((lbl, i) => (
                                                    <span
                                                        key={i}
                                                        className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200/80"
                                                    >
                                                        <Sparkles className="w-2.5 h-2.5" />+{lbl}
                                                    </span>
                                                ))}
                                            </div>
                                        )}

                                        {/* Descuento aplicado */}
                                        {t.descuento_aplicado > 0 && (
                                            <p className="text-[11px] font-bold text-rose-600">
                                                🎁 Descuento aplicado: -{t.descuento_aplicado}%
                                                {t.descuentoMotivo ? ` (${t.descuentoMotivo})` : ''}
                                            </p>
                                        )}

                                        {/* Medio y estado de pago */}
                                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                            <span
                                                className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-xl border ${pagoInfo.cls}`}
                                            >
                                                <CreditCard className="w-3 h-3" />
                                                {pagoInfo.label}
                                            </span>

                                            {t.codigo && (
                                                <a
                                                    href={`/mi-turno/${t.codigo}`}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-stone-500 hover:text-rose-600 bg-stone-50 hover:bg-rose-50 border border-stone-200 px-2 py-1 rounded-lg transition"
                                                    title="Abrir enlace de seguimiento del turno"
                                                >
                                                    #{t.codigo}
                                                    <ExternalLink className="w-2.5 h-2.5" />
                                                </a>
                                            )}
                                        </div>

                                        {/* Notas del turno */}
                                        {t.notasTurno && (
                                            <p className="text-[11px] text-stone-600 bg-stone-50 border border-stone-200/70 rounded-xl px-2.5 py-1.5 italic flex items-start gap-1.5">
                                                <FileText className="w-3.5 h-3.5 text-stone-400 shrink-0 mt-0.5" />
                                                <span>{t.notasTurno}</span>
                                            </p>
                                        )}

                                        {/* Política de reserva */}
                                        {t.politicaAceptada && (
                                            <p className="text-[10px] font-bold text-emerald-700 flex items-center gap-1 pt-0.5">
                                                <CheckCircle2 className="w-3 h-3" />
                                                Política y Seña aceptada
                                                {t.politicaAceptadaEn
                                                    ? ` (${formatearFechaHoraArg(t.politicaAceptadaEn)} hs)`
                                                    : ''}
                                            </p>
                                        )}
                                    </div>
                                )
                            })}
                        </div>
                    )}
                </>
            )}
        </div>
    )
}

export default function HistorialClienteModal({
    cliente,
    onClose,
    onDarTurno,
    onEmitirGiftCard
}: {
    cliente: ResumenCliente | null
    onClose: () => void
    onDarTurno: (c: ResumenCliente) => void
    onEmitirGiftCard: (c: ResumenCliente) => void
}) {
    return (
        <BottomSheetModal
            isOpen={!!cliente}
            onClose={onClose}
            maxWidthClass="max-w-xl"
            headerClassName="bg-gradient-to-r from-rose-50/80 via-pink-50/40 to-white"
            icon={
                <div className="w-10 h-10 rounded-2xl bg-rose-100 text-rose-600 border border-rose-200 flex items-center justify-center shadow-2xs">
                    <ClipboardList className="w-5 h-5" />
                </div>
            }
            badge={<span className="text-rose-500">Historial Completo</span>}
            title={cliente?.nombre || ''}
            subtitle={
                cliente
                    ? `${cliente.completados} ${cliente.completados === 1 ? 'servicio cobrado' : 'servicios cobrados'} · Inversión total: $${cliente.totalInvertido.toLocaleString('es-AR')}${cliente.giftCards?.length ? ` · ${cliente.giftCards.length} Gift Card(s)` : ''}`
                    : ''
            }
            footer={
                <div className="flex items-center gap-2 w-full">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-3 rounded-xl border border-stone-300 bg-white hover:bg-stone-100 text-stone-700 font-bold text-xs sm:text-sm transition cursor-pointer"
                    >
                        Cerrar
                    </button>
                    {cliente && (
                        <>
                            <button
                                type="button"
                                onClick={() => {
                                    const c = cliente
                                    onClose()
                                    onEmitirGiftCard(c)
                                }}
                                className="px-3.5 py-3 rounded-xl border border-pink-200 bg-pink-50 hover:bg-pink-100 text-pink-700 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition cursor-pointer"
                            >
                                <Gift className="w-4 h-4" />
                                <span className="hidden sm:inline">Gift Card</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    const c = cliente
                                    onClose()
                                    onDarTurno(c)
                                }}
                                className="flex-1 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm shadow-md shadow-emerald-200 flex items-center justify-center gap-1.5 transition cursor-pointer"
                            >
                                <CalendarPlus className="w-4 h-4" />
                                Dar Turno
                            </button>
                        </>
                    )}
                </div>
            }
        >
            {cliente && <HistorialTurnosContent cliente={cliente} />}
        </BottomSheetModal>
    )
}
