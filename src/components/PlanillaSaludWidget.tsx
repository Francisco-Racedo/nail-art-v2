'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { formatearFechaHoraArg } from '@/lib/utils'

interface PlanillaSaludWidgetProps {
    celular?: string
    nombre?: string
    codigoTurno?: string
    initialCompletada?: boolean
    initialActualizadaEn?: string | null
    className?: string
}

export default function PlanillaSaludWidget({
    celular,
    nombre,
    codigoTurno,
    initialCompletada,
    initialActualizadaEn,
    className = ''
}: PlanillaSaludWidgetProps) {
    const [loading, setLoading] = useState(initialCompletada === undefined)
    const [completada, setCompletada] = useState(Boolean(initialCompletada))
    const [actualizadaEn, setActualizadaEn] = useState<string | null>(initialActualizadaEn || null)

    // Control de novedades para clientas recurrentes
    const [estadoNovedad, setEstadoNovedad] = useState<'sin_responder' | 'no' | 'si'>('sin_responder')
    const [descripcionNovedad, setDescripcionNovedad] = useState('')
    const [enviandoNovedad, setEnviandoNovedad] = useState(false)
    const [novedadEnviada, setNovedadEnviada] = useState(false)
    const [errorNovedad, setErrorNovedad] = useState('')

    useEffect(() => {
        if (initialCompletada !== undefined) {
            setCompletada(initialCompletada)
            setActualizadaEn(initialActualizadaEn || null)
            setLoading(false)
            return
        }
        if (!celular && !codigoTurno) {
            setLoading(false)
            return
        }

        let cancelado = false
        setLoading(true)
        const params = new URLSearchParams()
        if (codigoTurno) {
            params.set('codigo', codigoTurno)
        } else {
            if (celular) params.set('celular', celular)
            if (nombre) params.set('nombre', nombre)
        }

        fetch(`/api/ficha-salud/estado?${params.toString()}`, { cache: 'no-store' })
            .then(r => (r.ok ? r.json() : null))
            .then(data => {
                if (cancelado || !data) return
                setCompletada(Boolean(data.completada))
                setActualizadaEn(data.ultimaActualizacionEn || data.completadaEn || null)
            })
            .catch(() => {})
            .finally(() => {
                if (!cancelado) setLoading(false)
            })

        return () => {
            cancelado = true
        }
    }, [celular, nombre, codigoTurno, initialCompletada, initialActualizadaEn])

    const buildHref = (editar = false) => {
        const params = new URLSearchParams()
        if (codigoTurno) {
            // Cuando existe código de turno, no exponer teléfono ni nombre en la URL (OWASP ASVS 8.3.1)
            params.set('codigo', codigoTurno)
        } else {
            if (celular) params.set('tel', celular)
            if (nombre) params.set('nombre', nombre)
        }
        if (editar) params.set('editar', '1')
        const qs = params.toString()
        return qs ? `/ficha-salud?${qs}` : '/ficha-salud'
    }

    async function enviarNovedad() {
        if (!descripcionNovedad.trim() || descripcionNovedad.trim().length < 3) {
            setErrorNovedad('Por favor indicá brevemente cuál fue el problema o cambio.')
            return
        }
        setErrorNovedad('')
        setEnviandoNovedad(true)
        try {
            const res = await fetch('/api/ficha-salud', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    modo: 'novedad',
                    celular: celular || undefined,
                    nombre: nombre || undefined,
                    codigoTurno: codigoTurno || undefined,
                    huboCambio: true,
                    descripcion: descripcionNovedad.trim()
                })
            })
            const data = await res.json()
            if (!res.ok) {
                throw new Error(data?.error || 'No se pudo registrar el aviso')
            }
            setNovedadEnviada(true)
            setActualizadaEn(data.fecha || new Date().toISOString())
        } catch (err: any) {
            setErrorNovedad(err.message || 'Ocurrió un error al enviar el aviso')
        } finally {
            setEnviandoNovedad(false)
        }
    }

    if (loading) {
        return (
            <div
                className={`rounded-2xl border border-stone-200 bg-stone-50/80 p-4 text-left animate-pulse ${className}`}
            >
                <div className="h-3 w-44 bg-stone-200 rounded mb-2" />
                <div className="h-3 w-full bg-stone-200/70 rounded" />
            </div>
        )
    }

    if (!completada) {
        return (
            <div
                className={`rounded-2xl border-2 border-rose-300 bg-gradient-to-br from-rose-50 via-amber-50/60 to-white p-4 sm:p-5 text-left shadow-sm ${className}`}
            >
                <div className="flex items-start gap-3">
                    <span className="text-2xl leading-none shrink-0 mt-0.5" aria-hidden="true">
                        🩺
                    </span>
                    <div className="flex-1">
                        <p className="text-[11px] font-extrabold uppercase tracking-wider text-rose-700">
                            Paso obligatorio antes de tu cita
                        </p>
                        <h3 className="text-sm sm:text-base font-extrabold text-stone-900 mt-0.5">
                            Completá tu Planilla Pre-Turno de Salud
                        </h3>
                        <p className="text-xs sm:text-sm text-stone-700 leading-relaxed mt-1.5">
                            Para conservar y cuidar la salud de tus manos y uñas, tomate 2 minutos para
                            completar este breve cuestionario. Es indispensable para adaptar los
                            productos de forma segura y evitar reacciones o inconvenientes durante tu
                            servicio.
                        </p>
                        <div className="mt-3.5">
                            <Link
                                href={buildHref(false)}
                                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs sm:text-sm px-5 py-3 rounded-xl shadow-sm transition-all min-h-[44px]"
                            >
                                Completar Planilla Pre-Turno →
                            </Link>
                        </div>
                    </div>
                </div>
            </div>
        )
    }

    return (
        <div
            className={`rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 sm:p-5 text-left ${className}`}
        >
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <p className="text-xs font-extrabold text-emerald-800 flex items-center gap-1.5">
                        <span>✓</span> Planilla Pre-Turno registrada
                    </p>
                    {actualizadaEn && (
                        <p className="text-[11px] text-emerald-700/80 mt-0.5">
                            Última actualización: {formatearFechaHoraArg(actualizadaEn)} hs
                        </p>
                    )}
                </div>
                <Link
                    href={buildHref(true)}
                    className="text-[11px] font-bold text-emerald-800 hover:text-emerald-950 underline underline-offset-2"
                >
                    Editar planilla completa
                </Link>
            </div>

            <div className="mt-3 pt-3 border-t border-emerald-200/80">
                <p className="text-xs font-bold text-stone-800 mb-2">
                    ¿Surgió algún cambio o problema en tus uñas, piel o salud desde tu última visita?
                </p>

                <div className="flex flex-wrap gap-2">
                    <button
                        type="button"
                        onClick={() => {
                            setEstadoNovedad('no')
                            setNovedadEnviada(false)
                            setErrorNovedad('')
                        }}
                        className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                            estadoNovedad === 'no'
                                ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                                : 'bg-white text-stone-700 border-stone-200 hover:border-emerald-400'
                        }`}
                    >
                        No, todo sigue igual
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            setEstadoNovedad('si')
                            setNovedadEnviada(false)
                        }}
                        className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                            estadoNovedad === 'si'
                                ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                                : 'bg-white text-stone-700 border-stone-200 hover:border-amber-400'
                        }`}
                    >
                        Sí, informar un cambio o problema
                    </button>
                </div>

                {estadoNovedad === 'no' && (
                    <p className="text-xs text-emerald-800 font-semibold mt-2.5">
                        ✓ Perfecto, tu ficha de salud sigue vigente tal como la completaste.
                    </p>
                )}

                {estadoNovedad === 'si' && !novedadEnviada && (
                    <div className="mt-3 space-y-2.5 bg-white border border-amber-200 rounded-xl p-3">
                        <label className="block text-[11px] font-bold text-stone-700 uppercase tracking-wider">
                            Indicá cuál fue el problema o novedad que surgió *
                        </label>
                        <textarea
                            rows={2}
                            maxLength={500}
                            value={descripcionNovedad}
                            onChange={e => setDescripcionNovedad(e.target.value)}
                            placeholder="Ej: Me lastimé una uña, tuve irritación con un producto, comencé medicación nueva..."
                            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs text-stone-900 focus:outline-none focus:border-amber-500"
                        />
                        {errorNovedad && (
                            <p className="text-xs font-semibold text-red-600">{errorNovedad}</p>
                        )}
                        <button
                            type="button"
                            disabled={enviandoNovedad}
                            onClick={enviarNovedad}
                            className="bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-xs font-bold px-4 py-2 rounded-lg transition cursor-pointer"
                        >
                            {enviandoNovedad ? 'Guardando aviso...' : 'Registrar aviso en mi ficha'}
                        </button>
                    </div>
                )}

                {novedadEnviada && (
                    <p className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 mt-2.5">
                        🔔 ¡Gracias por avisar! Tu novedad quedó registrada en tu ficha y la dueña
                        recibirá el aviso antes de tu atención.
                    </p>
                )}
            </div>
        </div>
    )
}
