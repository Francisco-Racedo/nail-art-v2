'use client'

import React, { useState, useRef, useMemo } from 'react'
import {
    MessageCircle,
    Search,
    Save,
    RotateCcw,
    Trash2,
    Copy,
    Check,
    Send,
    Smile,
    Sparkles,
    Eye,
    Power,
    X
} from 'lucide-react'
import { toast } from 'sonner'
import {
    CATALOGO_PLANTILLAS_WPP,
    CategoriaPlantillaWpp,
    EMOJIS_ELEGANTES_WPP,
    PlantillaWhatsAppId,
    PlantillasWhatsAppMap,
    construirUrlWhatsApp,
    obtenerFirmaSalon,
    renderizarPlantillaWhatsApp
} from '@/lib/whatsapp-templates'
import { abrirWhatsAppSeguro } from '@/components/ui/WhatsAppActionPrompt'
import { ConfirmBottomSheetModal } from '@/components/ui/BottomSheetModal'

interface TabMensajesWppProps {
    plantillas: PlantillasWhatsAppMap
    setPlantillas: React.Dispatch<React.SetStateAction<PlantillasWhatsAppMap>>
    guardando: boolean
    onGuardar: (plantillas: PlantillasWhatsAppMap) => Promise<void>
    nombreNegocio: string
    whatsappNumero: string
}

/**
 * Renderiza formato básico de WhatsApp (*negrita* y _cursiva_) de forma 100% segura en React (sin HTML crudo).
 */
function renderWhatsAppFormattedLine(line: string, lineIdx: number): React.ReactNode {
    const tokens = line.split(/(\*[^*\n]+\*|_[^_\n]+_)/g)
    return (
        <React.Fragment key={lineIdx}>
            {tokens.map((tok, i) => {
                if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
                    return (
                        <strong key={i} className="font-bold text-stone-900">
                            {tok.slice(1, -1)}
                        </strong>
                    )
                }
                if (tok.startsWith('_') && tok.endsWith('_') && tok.length > 2) {
                    return (
                        <em key={i} className="italic text-stone-700">
                            {tok.slice(1, -1)}
                        </em>
                    )
                }
                return <React.Fragment key={i}>{tok}</React.Fragment>
            })}
        </React.Fragment>
    )
}

const CATEGORIAS_META: { id: 'todas' | CategoriaPlantillaWpp; label: string; emoji: string }[] = [
    { id: 'todas', label: 'Todas', emoji: '💬' },
    { id: 'agenda', label: 'Agenda y Turnos', emoji: '📅' },
    { id: 'clientes', label: 'Clientes y Salud', emoji: '💖' },
    { id: 'gift_cards', label: 'Gift Cards', emoji: '🎁' }
]

export default function TabMensajesWpp({
    plantillas,
    setPlantillas,
    guardando,
    onGuardar,
    nombreNegocio,
    whatsappNumero
}: TabMensajesWppProps) {
    const [categoria, setCategoria] = useState<'todas' | CategoriaPlantillaWpp>('todas')
    const [busqueda, setBusqueda] = useState('')
    const [seleccionadaId, setSeleccionadaId] = useState<PlantillaWhatsAppId>('confirmacion_turno')
    const [emojiOpen, setEmojiOpen] = useState(false)
    const [copiado, setCopiado] = useState(false)
    const [confirmEliminarId, setConfirmEliminarId] = useState<PlantillaWhatsAppId | null>(null)
    const textareaRef = useRef<HTMLTextAreaElement | null>(null)

    const filtradas = useMemo(() => {
        const q = busqueda.toLowerCase().trim()
        return CATALOGO_PLANTILLAS_WPP.filter(p => {
            if (categoria !== 'todas' && p.categoria !== categoria) return false
            if (!q) return true
            return (
                p.titulo.toLowerCase().includes(q) ||
                p.descripcion.toLowerCase().includes(q) ||
                p.dondeSeUsa.toLowerCase().includes(q)
            )
        })
    }, [categoria, busqueda])

    const defActiva = useMemo(
        () =>
            CATALOGO_PLANTILLAS_WPP.find(p => p.id === seleccionadaId) ||
            CATALOGO_PLANTILLAS_WPP[0],
        [seleccionadaId]
    )

    const guardadaActiva = plantillas[defActiva.id]
    const textoActual =
        guardadaActiva !== undefined ? guardadaActiva.texto : defActiva.textoDefault
    const estaPersonalizada =
        guardadaActiva !== undefined &&
        guardadaActiva.texto.trim() !== defActiva.textoDefault.trim()
    const estaActiva = guardadaActiva ? guardadaActiva.activa !== false : true

    const personalizadasCount = useMemo(() => {
        return CATALOGO_PLANTILLAS_WPP.filter(def => {
            const g = plantillas[def.id]
            return g && g.texto.trim() !== def.textoDefault.trim()
        }).length
    }, [plantillas])

    const actualizarTexto = (nuevoTexto: string) => {
        setPlantillas(prev => ({
            ...prev,
            [defActiva.id]: {
                texto: nuevoTexto,
                activa: prev[defActiva.id]?.activa !== false
            }
        }))
    }

    const toggleActiva = () => {
        setPlantillas(prev => ({
            ...prev,
            [defActiva.id]: {
                texto: prev[defActiva.id]?.texto ?? defActiva.textoDefault,
                activa: !(prev[defActiva.id]?.activa !== false)
            }
        }))
    }

    const insertarEnCursor = (fragmento: string) => {
        const el = textareaRef.current
        if (!el) {
            actualizarTexto(textoActual + fragmento)
            return
        }
        const start = el.selectionStart ?? textoActual.length
        const end = el.selectionEnd ?? textoActual.length
        const next = textoActual.slice(0, start) + fragmento + textoActual.slice(end)
        actualizarTexto(next)
        requestAnimationFrame(() => {
            el.focus()
            const pos = start + fragmento.length
            el.setSelectionRange(pos, pos)
        })
    }

    const restaurarPredeterminado = () => {
        setPlantillas(prev => {
            const next = { ...prev }
            delete next[defActiva.id]
            return next
        })
        toast.info('Texto restaurado al predeterminado · Recordá tocar Guardar Mensajes')
    }

    const confirmarEliminarPersonalizacion = () => {
        if (!confirmEliminarId) return
        setPlantillas(prev => {
            const next = { ...prev }
            delete next[confirmEliminarId]
            return next
        })
        setConfirmEliminarId(null)
        toast.info('Personalización eliminada (vuelve al mensaje estándar) · Recordá Guardar')
    }

    // Generar vista previa realista con los ejemplos de variables
    const previewMensaje = useMemo(() => {
        const varsEjemplo: Record<string, string> = {}
        for (const v of defActiva.variables) {
            varsEjemplo[v.key] =
                v.key === 'negocio'
                    ? nombreNegocio || v.ejemplo
                    : v.key === 'firma'
                      ? obtenerFirmaSalon(nombreNegocio)
                      : v.ejemplo
        }
        const tempMap: PlantillasWhatsAppMap = {
            ...plantillas,
            [defActiva.id]: {
                texto: textoActual,
                activa: estaActiva
            }
        }
        return renderizarPlantillaWhatsApp(defActiva.id, varsEjemplo, tempMap)
    }, [defActiva, nombreNegocio, plantillas, textoActual, estaActiva])

    const copiarPreview = async () => {
        try {
            await navigator.clipboard.writeText(previewMensaje)
            setCopiado(true)
            toast.success('Vista previa copiada al portapapeles ✓')
            setTimeout(() => setCopiado(false), 2000)
        } catch {
            toast.error('No se pudo copiar el mensaje')
        }
    }

    const probarEnWhatsApp = () => {
        const num = (whatsappNumero || '').replace(/\D/g, '')
        if (!num) {
            toast.error('Configurá primero el WhatsApp del salón en 1. Negocio & Horarios.')
            return
        }
        const url = construirUrlWhatsApp(num, previewMensaje)
        const { bloqueado } = abrirWhatsAppSeguro(url)
        if (bloqueado) {
            navigator.clipboard?.writeText(previewMensaje).catch(() => {})
            toast.info(
                'Tu navegador bloqueó la ventana de WhatsApp. Copiamos el mensaje al portapapeles para probarlo.'
            )
        }
    }

    return (
        <div className="space-y-6 animate-in fade-in">
            {/* 1. Cabecera y Barra de Filtros */}
            <div className="bg-white border border-stone-200/90 rounded-3xl p-6 sm:p-7 shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-stone-100">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 shrink-0">
                            <MessageCircle className="w-5 h-5" />
                        </div>
                        <div>
                            <div className="flex flex-wrap items-center gap-2">
                                <h3 className="text-base font-black text-stone-900">
                                    Centro de Mensajes WhatsApp
                                </h3>
                                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                                    {CATALOGO_PLANTILLAS_WPP.length} mensajes ·{' '}
                                    {personalizadasCount} editados
                                </span>
                            </div>
                            <p className="text-xs text-stone-500 mt-0.5">
                                Personalizá cada notificación de turnos, reprogramaciones,
                                recordatorios, salud y Gift Cards con emojis elegantes y variables
                                automáticas.
                            </p>
                        </div>
                    </div>

                    <button
                        type="button"
                        disabled={guardando}
                        onClick={() => onGuardar(plantillas)}
                        className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 shadow-md shadow-emerald-200 transition disabled:opacity-50 shrink-0 cursor-pointer"
                    >
                        <Save className="w-4 h-4" />
                        {guardando ? 'Guardando...' : 'Guardar Mensajes'}
                    </button>
                </div>

                <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                        {CATEGORIAS_META.map(cat => {
                            const count =
                                cat.id === 'todas'
                                    ? CATALOGO_PLANTILLAS_WPP.length
                                    : CATALOGO_PLANTILLAS_WPP.filter(p => p.categoria === cat.id)
                                          .length
                            return (
                                <button
                                    key={cat.id}
                                    type="button"
                                    onClick={() => setCategoria(cat.id)}
                                    className={`px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                                        categoria === cat.id
                                            ? 'bg-stone-900 text-white shadow-xs'
                                            : 'bg-stone-50 text-stone-600 hover:bg-stone-100 border border-stone-200/80'
                                    }`}
                                >
                                    {cat.emoji} {cat.label}{' '}
                                    <span className="opacity-70 ml-0.5">({count})</span>
                                </button>
                            )
                        })}
                    </div>

                    <div className="relative min-w-[230px]">
                        <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400" />
                        <input
                            type="text"
                            value={busqueda}
                            onChange={e => setBusqueda(e.target.value)}
                            placeholder="Buscar mensaje o sección..."
                            className="w-full pl-9 pr-8 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs text-stone-800 focus:bg-white focus:outline-none focus:border-emerald-400"
                        />
                        {busqueda && (
                            <button
                                type="button"
                                onClick={() => setBusqueda('')}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 cursor-pointer"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        )}
                    </div>
                </div>
            </div>

            {/* 2. Panel Maestro-Detalle: Lista de Mensajes + Editor & Vista Previa */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Columna Izquierda: Lista de Plantillas */}
                <div className="lg:col-span-4 space-y-2">
                    {filtradas.length === 0 ? (
                        <div className="bg-white border border-stone-200 rounded-2xl p-6 text-center text-xs text-stone-500">
                            No se encontraron plantillas con ese filtro.
                        </div>
                    ) : (
                        filtradas.map(item => {
                            const g = plantillas[item.id]
                            const isCustom = g && g.texto.trim() !== item.textoDefault.trim()
                            const isPaused = g && g.activa === false
                            const selected = defActiva.id === item.id

                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => {
                                        setSeleccionadaId(item.id)
                                        setEmojiOpen(false)
                                    }}
                                    className={`w-full text-left p-3.5 rounded-2xl border transition-all cursor-pointer ${
                                        selected
                                            ? 'bg-white border-emerald-400 ring-2 ring-emerald-400/25 shadow-sm'
                                            : 'bg-white/90 border-stone-200/80 hover:border-stone-300 hover:bg-white'
                                    }`}
                                >
                                    <div className="flex items-start justify-between gap-2">
                                        <span className="font-extrabold text-xs text-stone-900 leading-snug">
                                            {item.titulo}
                                        </span>
                                        <span
                                            className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full shrink-0 border ${
                                                isPaused
                                                    ? 'bg-stone-100 text-stone-500 border-stone-200'
                                                    : isCustom
                                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                      : 'bg-stone-50 text-stone-500 border-stone-200'
                                            }`}
                                        >
                                            {isPaused
                                                ? 'Pausada'
                                                : isCustom
                                                  ? 'Editada'
                                                  : 'Estándar'}
                                        </span>
                                    </div>
                                    <p className="text-[11px] text-stone-500 mt-1 line-clamp-1">
                                        {item.dondeSeUsa}
                                    </p>
                                </button>
                            )
                        })
                    )}
                </div>

                {/* Columna Derecha: Editor Completo + Selector Emojis + Vista Previa WhatsApp */}
                <div className="lg:col-span-8 bg-white border border-stone-200/90 rounded-3xl p-5 sm:p-6 shadow-xs space-y-5">
                    {/* Info y estado de la plantilla */}
                    <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-stone-100">
                        <div>
                            <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full mb-1.5">
                                <Sparkles className="w-3 h-3" /> {defActiva.dondeSeUsa}
                            </span>
                            <h4 className="text-base font-black text-stone-900">
                                {defActiva.titulo}
                            </h4>
                            <p className="text-xs text-stone-500 mt-0.5">{defActiva.descripcion}</p>
                        </div>

                        <div className="flex items-center gap-1.5">
                            <button
                                type="button"
                                onClick={toggleActiva}
                                className={`px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition cursor-pointer ${
                                    estaActiva
                                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                        : 'bg-amber-50 text-amber-800 border-amber-200'
                                }`}
                                title="Si se pausa una plantilla editada, el sistema enviará el texto estándar automáticamente"
                            >
                                <Power className="w-3.5 h-3.5" />
                                {estaActiva ? 'Activa' : 'Usando Estándar'}
                            </button>
                            {estaPersonalizada && (
                                <button
                                    type="button"
                                    onClick={() => setConfirmEliminarId(defActiva.id)}
                                    className="p-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 transition cursor-pointer"
                                    title="Eliminar personalización y volver al predeterminado"
                                >
                                    <Trash2 className="w-4 h-4" />
                                </button>
                            )}
                        </div>
                    </div>

                    {/* Variables dinámicas insertables */}
                    <div className="space-y-1.5">
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-600">
                            Variables automáticas (tocá para insertar en el texto)
                        </label>
                        <div className="flex flex-wrap gap-1.5">
                            {defActiva.variables.map(v => (
                                <button
                                    key={v.key}
                                    type="button"
                                    onClick={() => insertarEnCursor(`{${v.key}}`)}
                                    title={`Ejemplo: ${v.ejemplo}`}
                                    className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold transition cursor-pointer"
                                >
                                    + {`{${v.key}}`}
                                    <span className="text-rose-400 font-normal ml-1">
                                        ({v.label})
                                    </span>
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Barra de Emojis Elegantes + Textarea */}
                    <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                            <label className="text-[11px] font-bold uppercase tracking-wider text-stone-600">
                                Texto del Mensaje (*negrita* · _cursiva_)
                            </label>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => setEmojiOpen(v => !v)}
                                    className={`px-3 py-1 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition cursor-pointer ${
                                        emojiOpen
                                            ? 'bg-amber-100 text-amber-900 border-amber-300'
                                            : 'bg-stone-50 hover:bg-stone-100 text-stone-700 border-stone-200'
                                    }`}
                                >
                                    <Smile className="w-3.5 h-3.5 text-amber-600" />
                                    {emojiOpen ? 'Cerrar Emojis' : 'Insertar Emoji ✨'}
                                </button>
                                <span
                                    className={`text-[11px] font-mono font-bold ${
                                        textoActual.length > 1800
                                            ? 'text-rose-600'
                                            : 'text-stone-400'
                                    }`}
                                >
                                    {textoActual.length}/2000
                                </span>
                            </div>
                        </div>

                        {emojiOpen && (
                            <div className="p-3 rounded-2xl bg-amber-50/50 border border-amber-200/80 space-y-2.5">
                                {EMOJIS_ELEGANTES_WPP.map(grp => (
                                    <div key={grp.grupo}>
                                        <span className="text-[10px] font-black uppercase tracking-wider text-stone-500 block mb-1">
                                            {grp.grupo}
                                        </span>
                                        <div className="flex flex-wrap gap-1">
                                            {grp.emojis.map(em => (
                                                <button
                                                    key={em}
                                                    type="button"
                                                    onClick={() => insertarEnCursor(em)}
                                                    className="w-8 h-8 rounded-xl bg-white hover:bg-rose-50 border border-stone-200 hover:border-rose-300 text-base flex items-center justify-center transition hover:scale-110 cursor-pointer"
                                                >
                                                    {em}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}

                        <textarea
                            ref={textareaRef}
                            rows={8}
                            maxLength={2000}
                            value={textoActual}
                            onChange={e => actualizarTexto(e.target.value)}
                            className="w-full p-3.5 rounded-2xl border border-stone-200 bg-stone-50/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-400/30 focus:border-emerald-400 text-xs sm:text-sm text-stone-900 font-medium leading-relaxed"
                        />
                    </div>

                    {/* Vista Previa Estilo Burbuja de WhatsApp */}
                    <div className="rounded-2xl bg-[#EFEAE2] border border-stone-200 p-4 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-stone-600">
                                <Eye className="w-3.5 h-3.5 text-emerald-600" />
                                Vista Previa Real en WhatsApp
                            </span>
                            <div className="flex items-center gap-1.5">
                                <button
                                    type="button"
                                    onClick={copiarPreview}
                                    className="px-2.5 py-1 rounded-lg bg-white hover:bg-stone-50 border border-stone-200 text-[11px] font-bold text-stone-700 flex items-center gap-1 cursor-pointer"
                                >
                                    {copiado ? (
                                        <Check className="w-3 h-3 text-emerald-600" />
                                    ) : (
                                        <Copy className="w-3 h-3" />
                                    )}
                                    {copiado ? 'Copiado' : 'Copiar'}
                                </button>
                                <button
                                    type="button"
                                    onClick={probarEnWhatsApp}
                                    className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                                >
                                    <Send className="w-3 h-3" />
                                    Probar
                                </button>
                            </div>
                        </div>

                        <div className="bg-[#D9FDD3] rounded-2xl rounded-tr-sm p-3.5 shadow-xs border border-emerald-200/70 max-w-md ml-auto text-xs text-stone-800 whitespace-pre-wrap leading-relaxed">
                            {previewMensaje.split('\n').map((line, i, arr) => (
                                <React.Fragment key={i}>
                                    {renderWhatsAppFormattedLine(line, i)}
                                    {i < arr.length - 1 && <br />}
                                </React.Fragment>
                            ))}
                            <span className="block text-right text-[10px] text-emerald-800/60 mt-1">
                                15:00 ✓✓
                            </span>
                        </div>
                    </div>

                    {/* Pie del editor */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-100">
                        <button
                            type="button"
                            onClick={restaurarPredeterminado}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stone-50 hover:bg-stone-100 border border-stone-200 text-xs font-bold text-stone-600 transition cursor-pointer"
                        >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Restaurar predeterminado
                        </button>

                        <button
                            type="button"
                            disabled={guardando}
                            onClick={() => onGuardar(plantillas)}
                            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black uppercase tracking-wider shadow-sm transition disabled:opacity-50 cursor-pointer"
                        >
                            <Save className="w-4 h-4" />
                            {guardando ? 'Guardando...' : 'Guardar Cambios'}
                        </button>
                    </div>
                </div>
            </div>

            <ConfirmBottomSheetModal
                isOpen={!!confirmEliminarId}
                onClose={() => setConfirmEliminarId(null)}
                onConfirm={confirmarEliminarPersonalizacion}
                title="¿Eliminar personalización de este mensaje?"
                description="Se borrará tu texto personalizado y el sistema volverá a enviar el mensaje elegante predeterminado. Recordá tocar Guardar Mensajes para aplicar el cambio."
                confirmLabel="Sí, Eliminar Personalización"
                cancelLabel="Cancelar"
                variant="danger"
            />
        </div>
    )
}
