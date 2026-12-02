'use client'

import React, { useState, useEffect } from 'react'
import { toast } from 'sonner'
import BottomSheetModal from '../ui/BottomSheetModal'
import {
    PREGUNTAS_PLANILLA_SALUD,
    PlanillaSaludCliente,
    PreguntaSaludId,
    RespuestasPlanillaSalud,
    ResumenSaludCliente,
    SECCIONES_PLANILLA_SALUD
} from '@/lib/ficha-salud'
import { formatearFechaHoraArg } from '@/lib/utils'
import {
    guardarPlanillaSaludAdminAction,
    marcarNovedadesSaludLeidasAction
} from '@/app/admin/dashboard/clientes/actions'

interface FichaSaludModalProps {
    isOpen: boolean
    onClose: () => void
    clienteKey: string
    nombre: string
    celular?: string
    planilla?: PlanillaSaludCliente
    resumen?: ResumenSaludCliente
    onActualizado?: () => void
}

export default function FichaSaludModal({
    isOpen,
    onClose,
    clienteKey,
    nombre,
    celular,
    planilla,
    resumen,
    onActualizado
}: FichaSaludModalProps) {
    const [modoEdicion, setModoEdicion] = useState(false)
    const [guardando, setGuardando] = useState(false)
    const [marcandoVista, setMarcandoVista] = useState(false)
    const [respuestasEdit, setRespuestasEdit] = useState<
        Partial<Record<PreguntaSaludId, { valor?: 'si' | 'no'; detalle?: string }>>
    >({})

    useEffect(() => {
        if (!isOpen) return
        setModoEdicion(!planilla?.completada)
        if (planilla?.respuestas) {
            setRespuestasEdit(planilla.respuestas)
        } else {
            setRespuestasEdit({})
        }
    }, [isOpen, planilla])

    async function handleMarcarNovedadesVistas() {
        setMarcandoVista(true)
        try {
            const res = await marcarNovedadesSaludLeidasAction(clienteKey)
            if (res?.error) throw new Error(res.error)
            toast.success('Novedades marcadas como vistas')
            onActualizado?.()
        } catch (err: any) {
            toast.error(err.message || 'No se pudo actualizar')
        } finally {
            setMarcandoVista(false)
        }
    }

    async function handleGuardarManual(e: React.FormEvent) {
        e.preventDefault()
        const payload: Record<string, { valor: 'si' | 'no'; detalle?: string }> = {}
        for (const def of PREGUNTAS_PLANILLA_SALUD) {
            const item = respuestasEdit[def.id]
            if (!item?.valor) {
                toast.error(`Respondé la pregunta ${def.numero}: ${def.etiquetaCorta}`)
                return
            }
            const det = (item.detalle || '').trim()
            if (def.requiereDetalleSiSi && item.valor === 'si' && det.length < 2) {
                toast.error(`Especificá el detalle en la pregunta ${def.numero}`)
                return
            }
            payload[def.id] = { valor: item.valor, ...(det ? { detalle: det } : {}) }
        }

        setGuardando(true)
        try {
            const res = await guardarPlanillaSaludAdminAction({
                key: clienteKey,
                nombre,
                celular,
                respuestas: payload as RespuestasPlanillaSalud
            })
            if (res?.error) throw new Error(res.error)
            toast.success('Planilla Pre-Turno guardada en la ficha')
            setModoEdicion(false)
            onActualizado?.()
        } catch (err: any) {
            toast.error(err.message || 'Error al guardar')
        } finally {
            setGuardando(false)
        }
    }

    const sec1 = PREGUNTAS_PLANILLA_SALUD.filter(p => p.seccion === 1)
    const sec2 = PREGUNTAS_PLANILLA_SALUD.filter(p => p.seccion === 2)

    return (
        <BottomSheetModal
            isOpen={isOpen}
            onClose={onClose}
            badge={<span className="text-rose-600">🩺 Planilla Pre-Turno &amp; Salud</span>}
            title={nombre}
            subtitle={celular ? `WhatsApp: ${celular}` : undefined}
            footer={
                <div className="flex flex-wrap items-center gap-2 w-full">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2.5 rounded-xl border border-stone-300 bg-white hover:bg-stone-100 text-stone-700 font-bold text-xs sm:text-sm cursor-pointer"
                    >
                        Cerrar
                    </button>
                    {planilla?.completada && !modoEdicion && (
                        <button
                            type="button"
                            onClick={() => setModoEdicion(true)}
                            className="px-4 py-2.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs sm:text-sm cursor-pointer"
                        >
                            Editar / Actualizar respuestas
                        </button>
                    )}
                    {modoEdicion && (
                        <button
                            type="submit"
                            form="form-salud-admin"
                            disabled={guardando}
                            className="flex-1 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-black py-2.5 px-5 rounded-xl text-xs sm:text-sm shadow-sm cursor-pointer"
                        >
                            {guardando ? 'Guardando...' : 'Guardar Planilla Pre-Turno'}
                        </button>
                    )}
                </div>
            }
        >
            <div className="space-y-4">
                {/* Novedades reportadas por clientas recurrentes */}
                {resumen && resumen.novedades.length > 0 && (
                    <div className="rounded-2xl border border-amber-300 bg-amber-50/90 p-3.5 space-y-2.5">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                            <p className="text-xs font-extrabold uppercase tracking-wider text-amber-900">
                                🔔 Novedades de salud reportadas ({resumen.novedades.length})
                            </p>
                            {resumen.novedadesNoLeidas > 0 && (
                                <button
                                    type="button"
                                    disabled={marcandoVista}
                                    onClick={handleMarcarNovedadesVistas}
                                    className="text-[11px] font-bold bg-amber-600 hover:bg-amber-700 text-white px-2.5 py-1 rounded-lg cursor-pointer"
                                >
                                    {marcandoVista ? 'Marcando...' : '✓ Marcar como vista'}
                                </button>
                            )}
                        </div>
                        <div className="space-y-2">
                            {resumen.novedades.map(nov => (
                                <div
                                    key={nov.id}
                                    className={`rounded-xl p-2.5 text-xs border ${
                                        nov.leidaPorAdmin
                                            ? 'bg-white/80 border-amber-200 text-stone-700'
                                            : 'bg-white border-amber-400 text-stone-900 font-semibold shadow-2xs'
                                    }`}
                                >
                                    <div className="flex items-center justify-between gap-2 text-[10px] text-stone-500 mb-0.5">
                                        <span>{formatearFechaHoraArg(nov.fecha)} hs</span>
                                        {!nov.leidaPorAdmin && (
                                            <span className="bg-rose-600 text-white px-1.5 py-0.5 rounded font-black uppercase">
                                                Nueva
                                            </span>
                                        )}
                                    </div>
                                    <p>{nov.descripcion}</p>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {!modoEdicion && planilla?.completada ? (
                    <div className="space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 text-xs">
                            <span className="font-bold text-emerald-800">
                                ✓ Completada el {formatearFechaHoraArg(planilla.completadaEn)} hs
                            </span>
                            <span className="text-emerald-700 text-[11px]">
                                Origen: {planilla.origen}
                            </span>
                        </div>

                        {[
                            { titulo: SECCIONES_PLANILLA_SALUD[1], items: sec1 },
                            { titulo: SECCIONES_PLANILLA_SALUD[2], items: sec2 }
                        ].map(bloque => (
                            <div key={bloque.titulo} className="space-y-2">
                                <h4 className="text-xs font-extrabold uppercase tracking-wider text-stone-700 border-b border-stone-200 pb-1">
                                    {bloque.titulo}
                                </h4>
                                <div className="space-y-1.5">
                                    {bloque.items.map(def => {
                                        const r = planilla.respuestas?.[def.id]
                                        const esAlerta = def.alertaSiNo
                                            ? r?.valor === 'no'
                                            : r?.valor === 'si'
                                        return (
                                            <div
                                                key={def.id}
                                                className={`rounded-xl p-2.5 border text-xs ${
                                                    esAlerta
                                                        ? 'bg-rose-50 border-rose-300 text-rose-950'
                                                        : 'bg-stone-50/70 border-stone-200/80 text-stone-700'
                                                }`}
                                            >
                                                <div className="flex items-start justify-between gap-2">
                                                    <span className="font-medium">
                                                        {def.numero}. {def.pregunta}
                                                    </span>
                                                    <span
                                                        className={`shrink-0 px-2 py-0.5 rounded-md font-black uppercase text-[10px] ${
                                                            esAlerta
                                                                ? 'bg-rose-600 text-white'
                                                                : 'bg-stone-200 text-stone-700'
                                                        }`}
                                                    >
                                                        {r?.valor === 'si' ? 'Sí' : 'No'}
                                                    </span>
                                                </div>
                                                {r?.detalle && (
                                                    <p className="mt-1 font-bold text-rose-800">
                                                        Detalle: {r.detalle}
                                                    </p>
                                                )}
                                            </div>
                                        )
                                    })}
                                </div>
                            </div>
                        ))}
                    </div>
                ) : (
                    <form id="form-salud-admin" onSubmit={handleGuardarManual} className="space-y-4">
                        <p className="text-xs text-stone-500">
                            Completá o actualizá manualmente las respuestas de la clienta:
                        </p>
                        {[
                            { titulo: SECCIONES_PLANILLA_SALUD[1], items: sec1 },
                            { titulo: SECCIONES_PLANILLA_SALUD[2], items: sec2 }
                        ].map(bloque => (
                            <div key={bloque.titulo} className="space-y-2.5">
                                <h4 className="text-xs font-extrabold uppercase tracking-wider text-stone-800 border-b border-stone-200 pb-1">
                                    {bloque.titulo}
                                </h4>
                                {bloque.items.map(def => {
                                    const cur = respuestasEdit[def.id]
                                    return (
                                        <div
                                            key={def.id}
                                            className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 space-y-2"
                                        >
                                            <p className="text-xs font-semibold text-stone-900">
                                                {def.numero}. {def.pregunta}
                                            </p>
                                            <div className="flex gap-2">
                                                {(['si', 'no'] as const).map(op => (
                                                    <button
                                                        key={op}
                                                        type="button"
                                                        onClick={() =>
                                                            setRespuestasEdit(prev => ({
                                                                ...prev,
                                                                [def.id]: {
                                                                    valor: op,
                                                                    detalle:
                                                                        op === 'no'
                                                                            ? ''
                                                                            : prev[def.id]?.detalle || ''
                                                                }
                                                            }))
                                                        }
                                                        className={`px-3 py-1.5 rounded-lg text-[11px] font-extrabold uppercase border cursor-pointer ${
                                                            cur?.valor === op
                                                                ? op === 'si'
                                                                    ? 'bg-rose-600 text-white border-rose-600'
                                                                    : 'bg-stone-800 text-white border-stone-800'
                                                                : 'bg-white text-stone-700 border-stone-200'
                                                        }`}
                                                    >
                                                        {op === 'si' ? 'Sí' : 'No'}
                                                    </button>
                                                ))}
                                            </div>
                                            {def.requiereDetalleSiSi && cur?.valor === 'si' && (
                                                <input
                                                    type="text"
                                                    required
                                                    value={cur.detalle || ''}
                                                    onChange={e =>
                                                        setRespuestasEdit(prev => ({
                                                            ...prev,
                                                            [def.id]: {
                                                                ...prev[def.id],
                                                                detalle: e.target.value
                                                            }
                                                        }))
                                                    }
                                                    placeholder={`${def.placeholderDetalle || 'Especificar'} *`}
                                                    className="w-full rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs text-stone-900"
                                                />
                                            )}
                                        </div>
                                    )
                                })}
                            </div>
                        ))}
                    </form>
                )}
            </div>
        </BottomSheetModal>
    )
}
