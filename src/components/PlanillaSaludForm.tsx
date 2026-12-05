'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import {
    PREGUNTAS_PLANILLA_SALUD,
    PreguntaSaludId,
    RespuestasPlanillaSalud,
    SECCIONES_PLANILLA_SALUD
} from '@/lib/ficha-salud'
import { formatearFechaHoraArg } from '@/lib/utils'

interface PlanillaSaludFormProps {
    codigoInicial?: string
    telefonoInicial?: string
    nombreInicial?: string
    forzarEdicion?: boolean
    nombreNegocio?: string
}

type TurnoResumen = {
    codigo: string
    fecha: string
    horario: string
    servicio: string
}

export default function PlanillaSaludForm({
    codigoInicial = '',
    telefonoInicial = '',
    nombreInicial = '',
    forzarEdicion = false,
    nombreNegocio = 'Pintaditas Nails'
}: PlanillaSaludFormProps) {
    const [nombre, setNombre] = useState(nombreInicial)
    const [celular, setCelular] = useState(telefonoInicial)
    const [codigoTurno] = useState(codigoInicial)
    const [turnoInfo, setTurnoInfo] = useState<TurnoResumen | null>(null)

    const [cargandoEstado, setCargandoEstado] = useState(Boolean(codigoInicial || telefonoInicial))
    const [yaCompletada, setYaCompletada] = useState(false)
    const [actualizadaEn, setActualizadaEn] = useState<string | null>(null)
    const [mostrarFormularioCompleto, setMostrarFormularioCompleto] = useState(forzarEdicion)

    // Novedad rápida cuando ya completó antes
    const [opcionCambio, setOpcionCambio] = useState<'sin_elegir' | 'no' | 'si'>('sin_elegir')
    const [descripcionNovedad, setDescripcionNovedad] = useState('')
    const [novedadGuardada, setNovedadGuardada] = useState(false)

    // Respuestas de las 13 preguntas
    const [respuestas, setRespuestas] = useState<
        Partial<Record<PreguntaSaludId, { valor?: 'si' | 'no'; detalle?: string }>>
    >({})
    const [declaracionVeracidad, setDeclaracionVeracidad] = useState(false)
    const [enviando, setEnviando] = useState(false)
    const [errorMsg, setErrorMsg] = useState('')
    const [guardadoExitoso, setGuardadoExitoso] = useState(false)

    useEffect(() => {
        if (!codigoTurno && !telefonoInicial) {
            setCargandoEstado(false)
            setMostrarFormularioCompleto(true)
            return
        }

        const params = new URLSearchParams()
        if (codigoTurno) params.set('codigo', codigoTurno)
        if (telefonoInicial) params.set('celular', telefonoInicial)
        if (nombreInicial) params.set('nombre', nombreInicial)

        fetch(`/api/ficha-salud/estado?${params.toString()}`, { cache: 'no-store' })
            .then(r => (r.ok ? r.json() : null))
            .then(data => {
                if (!data) return
                if (data.turno) setTurnoInfo(data.turno)
                if (data.nombreSugerido && !nombreInicial) setNombre(data.nombreSugerido)
                if (data.celularSugerido && !telefonoInicial) setCelular(data.celularSugerido)
                setYaCompletada(Boolean(data.completada))
                setActualizadaEn(data.ultimaActualizacionEn || data.completadaEn || null)
                if (!data.completada || forzarEdicion) {
                    setMostrarFormularioCompleto(true)
                }
            })
            .catch(() => {
                setMostrarFormularioCompleto(true)
            })
            .finally(() => setCargandoEstado(false))
    }, [codigoTurno, telefonoInicial, nombreInicial, forzarEdicion])

    function setRespuestaValor(id: PreguntaSaludId, valor: 'si' | 'no') {
        if (errorMsg) setErrorMsg('')
        setRespuestas(prev => ({
            ...prev,
            [id]: {
                ...prev[id],
                valor,
                detalle: valor === 'no' ? '' : prev[id]?.detalle || ''
            }
        }))
    }

    function setRespuestaDetalle(id: PreguntaSaludId, detalle: string) {
        if (errorMsg) setErrorMsg('')
        setRespuestas(prev => ({
            ...prev,
            [id]: {
                ...prev[id],
                detalle
            }
        }))
    }

    async function handleSubmitCompleto(e: React.FormEvent) {
        e.preventDefault()
        setErrorMsg('')

        if (!celular.trim() || celular.replace(/\D/g, '').length < 8) {
            setErrorMsg('Por favor ingresá un número de WhatsApp válido (mínimo 8 dígitos).')
            return
        }

        const payloadRespuestas: Record<string, { valor: 'si' | 'no'; detalle?: string }> = {}
        for (const def of PREGUNTAS_PLANILLA_SALUD) {
            const item = respuestas[def.id]
            if (!item?.valor) {
                setErrorMsg(`Por favor respondé la pregunta ${def.numero}: "${def.pregunta}"`)
                return
            }
            const det = (item.detalle || '').trim()
            if (def.requiereDetalleSiSi && item.valor === 'si' && det.length < 2) {
                setErrorMsg(
                    `Por favor completá el campo "${def.placeholderDetalle || 'Especificar'}" en la pregunta ${def.numero}.`
                )
                return
            }
            payloadRespuestas[def.id] = {
                valor: item.valor,
                ...(det ? { detalle: det } : {})
            }
        }

        if (!declaracionVeracidad) {
            setErrorMsg(
                'Marcá la casilla confirmando que la información brindada es verídica.'
            )
            return
        }

        setEnviando(true)
        try {
            const res = await fetch('/api/ficha-salud', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    modo: 'completa',
                    celular: celular.trim(),
                    nombre: nombre.trim() || undefined,
                    codigoTurno: codigoTurno || undefined,
                    origen: codigoTurno ? 'mi_turno' : 'enlace_directo',
                    declaracionVeracidad: true,
                    respuestas: payloadRespuestas as RespuestasPlanillaSalud
                })
            })
            const data = await res.json()
            if (!res.ok) {
                throw new Error(data?.error || 'No se pudo guardar tu Planilla Pre-Turno.')
            }
            setGuardadoExitoso(true)
            setYaCompletada(true)
            setActualizadaEn(data.ultimaActualizacionEn || new Date().toISOString())
        } catch (err: any) {
            setErrorMsg(err.message || 'Ocurrió un error al guardar.')
        } finally {
            setEnviando(false)
        }
    }

    async function handleEnviarNovedad() {
        setErrorMsg('')
        if (descripcionNovedad.trim().length < 3) {
            setErrorMsg('Indicá cuál fue el cambio o problema que surgió.')
            return
        }
        setEnviando(true)
        try {
            const res = await fetch('/api/ficha-salud', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    modo: 'novedad',
                    celular: celular.trim() || undefined,
                    nombre: nombre.trim() || undefined,
                    codigoTurno: codigoTurno || undefined,
                    huboCambio: true,
                    descripcion: descripcionNovedad.trim()
                })
            })
            const data = await res.json()
            if (!res.ok) {
                throw new Error(data?.error || 'No se pudo registrar tu novedad.')
            }
            setNovedadGuardada(true)
            setActualizadaEn(data.fecha || new Date().toISOString())
        } catch (err: any) {
            setErrorMsg(err.message || 'Error al enviar la novedad.')
        } finally {
            setEnviando(false)
        }
    }

    if (cargandoEstado) {
        return (
            <div className="bg-white border border-stone-200 rounded-3xl p-8 text-center shadow-sm">
                <div className="w-8 h-8 border-2 border-rose-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                <p className="text-sm font-semibold text-stone-600">
                    Verificando tu Planilla Pre-Turno...
                </p>
            </div>
        )
    }

    if (guardadoExitoso || novedadGuardada) {
        return (
            <div className="bg-white border border-emerald-200 rounded-3xl p-6 sm:p-10 text-center shadow-sm space-y-4">
                <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto text-3xl">
                    ✓
                </div>
                <h2 className="text-2xl font-black text-stone-900">
                    {novedadGuardada
                        ? '¡Novedad registrada en tu ficha!'
                        : '¡Planilla Pre-Turno completada!'}
                </h2>
                <p className="text-sm text-stone-600 max-w-md mx-auto leading-relaxed">
                    {novedadGuardada
                        ? 'Tu actualización quedó guardada y la profesional verá el aviso antes de tu atención para cuidar la salud de tus manos y uñas.'
                        : 'Muchas gracias por tomarte estos minutos. Tu información ya quedó vinculada a tu ficha para que tu atención en ' +
                          nombreNegocio +
                          ' sea totalmente segura.'}
                </p>
                <div className="pt-2 flex flex-col sm:flex-row gap-3 justify-center">
                    {codigoTurno ? (
                        <Link
                            href={`/mi-turno/${codigoTurno}`}
                            className="inline-flex items-center justify-center gap-2 bg-rose-600 hover:bg-rose-700 text-white font-bold px-6 py-3 rounded-xl text-sm shadow-sm transition"
                        >
                            ← Volver a mi turno
                        </Link>
                    ) : (
                        <Link
                            href="/"
                            className="inline-flex items-center justify-center gap-2 bg-stone-900 hover:bg-stone-800 text-white font-bold px-6 py-3 rounded-xl text-sm shadow-sm transition"
                        >
                            ← Volver al inicio
                        </Link>
                    )}
                </div>
            </div>
        )
    }

    const preguntasSeccion1 = PREGUNTAS_PLANILLA_SALUD.filter(p => p.seccion === 1)
    const preguntasSeccion2 = PREGUNTAS_PLANILLA_SALUD.filter(p => p.seccion === 2)

    return (
        <div className="space-y-6">
            {turnoInfo && (
                <div className="bg-rose-50/90 border border-rose-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-rose-700">
                            Turno vinculado
                        </p>
                        <p className="text-sm font-extrabold text-stone-900">
                            {turnoInfo.servicio} · {turnoInfo.fecha.split('-').reverse().join('/')} a las{' '}
                            {turnoInfo.horario} hs
                        </p>
                    </div>
                    <Link
                        href={`/mi-turno/${turnoInfo.codigo}`}
                        className="text-xs font-bold text-rose-700 hover:underline"
                    >
                        Ver mi turno →
                    </Link>
                </div>
            )}

            {yaCompletada && !mostrarFormularioCompleto && (
                <div className="bg-white border border-emerald-200 rounded-3xl p-6 sm:p-8 shadow-sm space-y-5">
                    <div>
                        <span className="inline-flex items-center gap-1.5 text-xs font-extrabold px-3 py-1 rounded-full bg-emerald-100 text-emerald-800">
                            ✓ Planilla Pre-Turno ya registrada
                        </span>
                        {actualizadaEn && (
                            <p className="text-xs text-stone-500 mt-2">
                                Última actualización: {formatearFechaHoraArg(actualizadaEn)} hs
                            </p>
                        )}
                    </div>

                    <div className="border-t border-stone-100 pt-5 space-y-3">
                        <h3 className="text-base font-extrabold text-stone-900">
                            ¿Surgió algún cambio o problema en tus uñas, piel o salud desde tu última
                            visita?
                        </h3>
                        <div className="flex flex-wrap gap-2.5">
                            <button
                                type="button"
                                onClick={() => {
                                    setOpcionCambio('no')
                                    setErrorMsg('')
                                }}
                                className={`px-4 py-2.5 rounded-xl text-sm font-bold border transition cursor-pointer ${
                                    opcionCambio === 'no'
                                        ? 'bg-emerald-600 text-white border-emerald-600'
                                        : 'bg-stone-50 text-stone-700 border-stone-200 hover:border-emerald-400'
                                }`}
                            >
                                No, todo sigue igual
                            </button>
                            <button
                                type="button"
                                onClick={() => setOpcionCambio('si')}
                                className={`px-4 py-2.5 rounded-xl text-sm font-bold border transition cursor-pointer ${
                                    opcionCambio === 'si'
                                        ? 'bg-amber-600 text-white border-amber-600'
                                        : 'bg-stone-50 text-stone-700 border-stone-200 hover:border-amber-400'
                                }`}
                            >
                                Sí, informar un cambio o problema
                            </button>
                        </div>

                        {opcionCambio === 'no' && (
                            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 text-sm text-emerald-900 font-semibold flex flex-wrap items-center justify-between gap-3">
                                <span>✓ Perfecto, tu ficha de salud sigue vigente sin cambios.</span>
                                {codigoTurno && (
                                    <Link
                                        href={`/mi-turno/${codigoTurno}`}
                                        className="text-xs font-bold underline"
                                    >
                                        Volver a mi turno →
                                    </Link>
                                )}
                            </div>
                        )}

                        {opcionCambio === 'si' && (
                            <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-4 space-y-3">
                                <label className="block text-xs font-bold uppercase tracking-wider text-stone-800">
                                    Indicá cuál fue el problema o cambio que surgió *
                                </label>
                                <textarea
                                    rows={3}
                                    maxLength={500}
                                    value={descripcionNovedad}
                                    onChange={e => setDescripcionNovedad(e.target.value)}
                                    placeholder="Ej: Me lastimé una uña, tuve reacción alérgica, estoy tomando medicación nueva..."
                                    className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:outline-none focus:border-amber-500"
                                />
                                {errorMsg && (
                                    <p className="text-xs font-semibold text-red-600">{errorMsg}</p>
                                )}
                                <button
                                    type="button"
                                    disabled={enviando}
                                    onClick={handleEnviarNovedad}
                                    className="bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white font-bold text-sm px-5 py-2.5 rounded-xl transition cursor-pointer"
                                >
                                    {enviando ? 'Enviando...' : 'Enviar aviso a la profesional'}
                                </button>
                            </div>
                        )}
                    </div>

                    <div className="border-t border-stone-100 pt-4 flex items-center justify-between flex-wrap gap-2">
                        <p className="text-xs text-stone-500">
                            ¿Preferís revisar y volver a responder las 13 preguntas completas?
                        </p>
                        <button
                            type="button"
                            onClick={() => setMostrarFormularioCompleto(true)}
                            className="text-xs font-bold text-rose-600 hover:text-rose-700 underline cursor-pointer"
                        >
                            Actualizar planilla completa
                        </button>
                    </div>
                </div>
            )}

            {mostrarFormularioCompleto && (
                <form
                    onSubmit={handleSubmitCompleto}
                    className="bg-white border border-stone-200 rounded-3xl p-5 sm:p-8 shadow-sm space-y-8"
                >
                    {/* Identificación de la clienta */}
                    <div className="space-y-4">
                        <h2 className="text-sm font-extrabold uppercase tracking-wider text-stone-800 border-b border-stone-100 pb-2">
                            Tus datos para vincular tu ficha
                        </h2>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                                <label className="block text-xs font-bold text-stone-700 mb-1">
                                    Nombre y Apellido
                                </label>
                                <input
                                    type="text"
                                    value={nombre}
                                    onChange={e => setNombre(e.target.value)}
                                    placeholder="Tu nombre completo"
                                    className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm text-stone-900 focus:outline-none focus:border-rose-500"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-stone-700 mb-1">
                                    Número de WhatsApp *
                                </label>
                                <input
                                    type="tel"
                                    required
                                    value={celular}
                                    onChange={e => setCelular(e.target.value)}
                                    placeholder="Ej: 381 555 1234"
                                    className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm text-stone-900 focus:outline-none focus:border-rose-500"
                                />
                                <p className="text-[11px] text-stone-500 mt-1">
                                    Usá el mismo número con el que reservás tus turnos.
                                </p>
                            </div>
                        </div>
                    </div>

                    {/* Sección 1 */}
                    <div className="space-y-4">
                        <h2 className="text-base font-black text-stone-900 border-b border-rose-100 pb-2">
                            {SECCIONES_PLANILLA_SALUD[1]}
                        </h2>
                        <div className="space-y-4">
                            {preguntasSeccion1.map(def => {
                                const resp = respuestas[def.id]
                                return (
                                    <div
                                        key={def.id}
                                        className="rounded-2xl border border-stone-200/90 bg-stone-50/50 p-4 space-y-3"
                                    >
                                        <p className="text-sm font-semibold text-stone-900 leading-snug">
                                            <span className="text-rose-600 font-black mr-1.5">
                                                {def.numero}.
                                            </span>
                                            {def.pregunta}
                                        </p>
                                        <div className="flex gap-2.5">
                                            {(['si', 'no'] as const).map(opcion => (
                                                <button
                                                    key={opcion}
                                                    type="button"
                                                    onClick={() => setRespuestaValor(def.id, opcion)}
                                                    className={`flex-1 sm:flex-none sm:min-w-[100px] py-2 px-4 rounded-xl text-xs font-extrabold uppercase tracking-wider border transition cursor-pointer ${
                                                        resp?.valor === opcion
                                                            ? opcion === 'si'
                                                                ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                                                                : 'bg-stone-800 text-white border-stone-800 shadow-xs'
                                                            : 'bg-white text-stone-700 border-stone-200 hover:border-stone-400'
                                                    }`}
                                                >
                                                    {opcion === 'si' ? 'Sí' : 'No'}
                                                </button>
                                            ))}
                                        </div>
                                        {def.requiereDetalleSiSi && resp?.valor === 'si' && (
                                            <div>
                                                <input
                                                    type="text"
                                                    required
                                                    maxLength={200}
                                                    value={resp.detalle || ''}
                                                    onChange={e =>
                                                        setRespuestaDetalle(def.id, e.target.value)
                                                    }
                                                    placeholder={`${def.placeholderDetalle || 'Especificar'} *`}
                                                    className="w-full rounded-xl border border-rose-300 bg-white px-3.5 py-2 text-sm text-stone-900 focus:outline-none focus:border-rose-500"
                                                />
                                            </div>
                                        )}
                                    </div>
                                )
                            })}
                        </div>
                    </div>

                    {/* Sección 2 */}
                    <div className="space-y-4">
                        <h2 className="text-base font-black text-stone-900 border-b border-rose-100 pb-2">
                            {SECCIONES_PLANILLA_SALUD[2]}
                        </h2>
                        <div className="space-y-4">
                            {preguntasSeccion2.map(def => {
                                const resp = respuestas[def.id]
                                return (
                                    <div
                                        key={def.id}
                                        className="rounded-2xl border border-stone-200/90 bg-stone-50/50 p-4 space-y-3"
                                    >
                                        <p className="text-sm font-semibold text-stone-900 leading-snug">
                                            <span className="text-rose-600 font-black mr-1.5">
                                                {def.numero}.
                                            </span>
                                            {def.pregunta}
                                        </p>
                                        <div className="flex gap-2.5">
                                            {(['si', 'no'] as const).map(opcion => (
                                                <button
                                                    key={opcion}
                                                    type="button"
                                                    onClick={() => setRespuestaValor(def.id, opcion)}
                                                    className={`flex-1 sm:flex-none sm:min-w-[100px] py-2 px-4 rounded-xl text-xs font-extrabold uppercase tracking-wider border transition cursor-pointer ${
                                                        resp?.valor === opcion
                                                            ? opcion === 'si'
                                                                ? def.alertaSiNo
                                                                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                                                                    : 'bg-rose-600 text-white border-rose-600 shadow-xs'
                                                                : def.alertaSiNo
                                                                  ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                                                                  : 'bg-stone-800 text-white border-stone-800 shadow-xs'
                                                            : 'bg-white text-stone-700 border-stone-200 hover:border-stone-400'
                                                    }`}
                                                >
                                                    {opcion === 'si' ? 'Sí' : 'No'}
                                                </button>
                                            ))}
                                        </div>
                                        {def.requiereDetalleSiSi && resp?.valor === 'si' && (
                                            <div>
                                                <input
                                                    type="text"
                                                    required
                                                    maxLength={200}
                                                    value={resp.detalle || ''}
                                                    onChange={e =>
                                                        setRespuestaDetalle(def.id, e.target.value)
                                                    }
                                                    placeholder={`${def.placeholderDetalle || 'Especificar'} *`}
                                                    className="w-full rounded-xl border border-rose-300 bg-white px-3.5 py-2 text-sm text-stone-900 focus:outline-none focus:border-rose-500"
                                                />
                                            </div>
                                        )}
                                    </div>
                                )
                            })}
                        </div>
                    </div>

                    {/* Declaración de veracidad */}
                    <label
                        className={`flex items-start gap-3 p-4 rounded-2xl border cursor-pointer transition-colors ${
                            !declaracionVeracidad && errorMsg.toLowerCase().includes('casilla')
                                ? 'border-red-400 bg-red-50/70'
                                : 'border-rose-200 bg-rose-50/50'
                        }`}
                    >
                        <input
                            type="checkbox"
                            checked={declaracionVeracidad}
                            onChange={e => {
                                const checked = e.target.checked
                                setDeclaracionVeracidad(checked)
                                if (checked && errorMsg) {
                                    setErrorMsg('')
                                }
                            }}
                            className="mt-1 w-4 h-4 accent-rose-600 shrink-0"
                        />
                        <span className="text-xs sm:text-sm text-stone-800 leading-relaxed">
                            Declaro que la información brindada en esta Planilla Pre-Turno es verídica
                            y me comprometo a informar cualquier cambio o lesión antes de cada cita
                            para cuidar la salud de mis manos y uñas.
                        </span>
                    </label>

                    {errorMsg && (
                        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs sm:text-sm font-semibold text-red-700">
                            {errorMsg}
                        </div>
                    )}

                    <button
                        type="submit"
                        disabled={enviando}
                        className="w-full bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white font-extrabold text-sm sm:text-base py-4 px-6 rounded-2xl shadow-md transition cursor-pointer"
                    >
                        {enviando ? 'Guardando Planilla Pre-Turno...' : 'Guardar Planilla Pre-Turno ✓'}
                    </button>
                </form>
            )}
        </div>
    )
}
