'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import {
    LayoutTemplate,
    Sparkles,
    Eye,
    EyeOff,
    Upload,
    Film,
    Image as ImageIcon,
    Type,
    Check,
    Smartphone,
    Sliders,
    Layers,
    Gift,
    Calendar,
    Compass,
    MapPin,
    Clock,
    Save,
    X,
    RotateCcw
} from 'lucide-react'
import {
    CMSContenido,
    DEFAULT_CMS_CONTENIDO,
    IconoAnimadoCMS,
    parsearBloquesHorarioFooter
} from '@/lib/cms-types'
import { IconoAnimadoRenderer } from '@/components/SeccionesPersonalizadas'
import { ConfirmBottomSheetModal } from '@/components/ui/BottomSheetModal'

interface TabCMSVisualProps {
    cms: CMSContenido
    setCms: React.Dispatch<React.SetStateAction<CMSContenido>>
    subirArchivoMultimedia: (file: File, onUrlReady: (url: string) => void) => Promise<void>
    subiendoArchivo: boolean
    guardandoCMS: boolean
    persistirCMS: (nuevoCms: CMSContenido, mensaje?: string) => Promise<void>
    nombreNegocio: string
    resumenHorariosAuto?: string
    bloquesHorariosAuto?: string[]
}

const OPCIONES_ICONOS: { value: IconoAnimadoCMS; label: string; desc: string }[] = [
    { value: 'crown', label: 'Corona Luxury', desc: 'Exclusividad y alta gama' },
    { value: 'sparkles', label: 'Destellos', desc: 'Brillo y acabado perfecto' },
    { value: 'gem', label: 'Diamante', desc: 'Calidad superior y durabilidad' },
    { value: 'heart', label: 'Corazón', desc: 'Atención con amor y cuidado' },
    { value: 'star', label: 'Estrella', desc: 'Destacados y valoraciones' },
    { value: 'flame', label: 'Tendencia', desc: 'Diseños más pedidos' },
    { value: 'award', label: 'Premio Calidad', desc: 'Certificación profesional' },
    { value: 'gift', label: 'Regalo / Promo', desc: 'Beneficios especiales' },
    { value: 'shield', label: 'Bioseguridad', desc: 'Higiene y esterilización' },
    { value: 'clock', label: 'Puntualidad', desc: 'Tiempo y turnos dedicados' }
]

export default function TabCMSVisual({
    cms,
    setCms,
    subirArchivoMultimedia,
    subiendoArchivo,
    guardandoCMS,
    persistirCMS,
    nombreNegocio,
    resumenHorariosAuto = 'Según horarios configurados',
    bloquesHorariosAuto
}: TabCMSVisualProps) {
    const [subSeccion, setSubSeccion] = useState<
        'portada' | 'servicios' | 'agenda' | 'lookbook' | 'nav_footer'
    >('portada')
    const [confirmRestaurarOpen, setConfirmRestaurarOpen] = useState(false)

    const restaurarSubSeccion = () => {
        setCms(prev => {
            if (subSeccion === 'portada')
                return {
                    ...prev,
                    hero: {
                        ...DEFAULT_CMS_CONTENIDO.hero,
                        imagen_principal: prev.hero.imagen_principal,
                        imagen_secundaria: prev.hero.imagen_secundaria,
                        media_principal_tipo: prev.hero.media_principal_tipo,
                        media_secundaria_tipo: prev.hero.media_secundaria_tipo
                    }
                }
            if (subSeccion === 'servicios')
                return { ...prev, servicios: { ...DEFAULT_CMS_CONTENIDO.servicios } }
            if (subSeccion === 'lookbook')
                return {
                    ...prev,
                    galeria: { ...DEFAULT_CMS_CONTENIDO.galeria },
                    reels: { ...DEFAULT_CMS_CONTENIDO.reels }
                }
            if (subSeccion === 'agenda')
                return { ...prev, reserva: { ...DEFAULT_CMS_CONTENIDO.reserva } }
            return {
                ...prev,
                navbar: { ...DEFAULT_CMS_CONTENIDO.navbar },
                footer: { ...DEFAULT_CMS_CONTENIDO.footer }
            }
        })
        setConfirmRestaurarOpen(false)
    }

    const inputCls =
        'w-full bg-stone-50 border border-stone-200/90 rounded-xl px-3.5 py-2.5 text-xs text-stone-900 placeholder:text-stone-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-400 transition-all font-medium'
    const labelCls =
        'block text-[11px] font-bold text-stone-700 mb-1.5 uppercase tracking-wider'

    return (
        <div className="space-y-6 animate-in fade-in">
            {/* Header del CMS Visual */}
            <div className="bg-white border border-stone-200/90 rounded-3xl p-6 sm:p-8 shadow-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-stone-100">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600">
                            <LayoutTemplate className="w-5 h-5" />
                        </div>
                        <div>
                            <h3 className="text-base font-black text-stone-900">
                                Personalización Visual & Textos de la Web
                            </h3>
                            <p className="text-xs text-stone-500">
                                Editá títulos con tipografía editorial, cursivas oro rosa, imágenes en arco e insignias con vista previa en tiempo real.
                            </p>
                        </div>
                    </div>

                    <button
                        type="button"
                        disabled={guardandoCMS}
                        onClick={() => persistirCMS(cms)}
                        className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider text-white bg-gradient-to-r from-rose-500 via-pink-500 to-amber-500 hover:from-rose-600 hover:to-amber-600 shadow-md shadow-rose-500/20 transition-all hover:scale-[1.02] active:scale-[0.98] disabled:opacity-50 shrink-0"
                    >
                        <Save className="w-4 h-4" />
                        {guardandoCMS ? 'Publicando en vivo...' : 'Guardar y Publicar en Vivo'}
                    </button>
                </div>

                {/* Sub-pestañas para navegar cada sección de la página web */}
                <div className="flex flex-wrap items-center gap-2 pt-5">
                    <button
                        type="button"
                        onClick={() => setSubSeccion('portada')}
                        className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all ${
                            subSeccion === 'portada'
                                ? 'bg-stone-900 text-white shadow-xs'
                                : 'bg-stone-50 text-stone-600 hover:bg-stone-100 border border-stone-200/80'
                        }`}
                    >
                        <Sparkles className="w-3.5 h-3.5 text-rose-400" />
                        1. Portada Principal (Hero)
                    </button>

                    <button
                        type="button"
                        onClick={() => setSubSeccion('servicios')}
                        className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all ${
                            subSeccion === 'servicios'
                                ? 'bg-stone-900 text-white shadow-xs'
                                : 'bg-stone-50 text-stone-600 hover:bg-stone-100 border border-stone-200/80'
                        }`}
                    >
                        <Gift className="w-3.5 h-3.5 text-amber-500" />
                        2. Tarifario & Tarjeta Cumpleaños
                    </button>

                    <button
                        type="button"
                        onClick={() => setSubSeccion('lookbook')}
                        className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all ${
                            subSeccion === 'lookbook'
                                ? 'bg-stone-900 text-white shadow-xs'
                                : 'bg-stone-50 text-stone-600 hover:bg-stone-100 border border-stone-200/80'
                        }`}
                    >
                        <ImageIcon className="w-3.5 h-3.5 text-pink-500" />
                        3. Galería Lookbook
                    </button>

                    <button
                        type="button"
                        onClick={() => setSubSeccion('agenda')}
                        className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all ${
                            subSeccion === 'agenda'
                                ? 'bg-stone-900 text-white shadow-xs'
                                : 'bg-stone-50 text-stone-600 hover:bg-stone-100 border border-stone-200/80'
                        }`}
                    >
                        <Calendar className="w-3.5 h-3.5 text-emerald-500" />
                        4. Agenda de Turnos
                    </button>

                    <button
                        type="button"
                        onClick={() => setSubSeccion('nav_footer')}
                        className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all ${
                            subSeccion === 'nav_footer'
                                ? 'bg-stone-900 text-white shadow-xs'
                                : 'bg-stone-50 text-stone-600 hover:bg-stone-100 border border-stone-200/80'
                        }`}
                    >
                        <Compass className="w-3.5 h-3.5 text-indigo-500" />
                        5. Navegación & Pie de Página
                    </button>
                </div>
            </div>

            {/* =========================================================================
                1. PORTADA PRINCIPAL (HERO)
               ========================================================================= */}
            {subSeccion === 'portada' && (
                <div className="space-y-6">
                    {/* LIVE PREVIEW COMPLETO DE LA PORTADA */}
                    <div className="bg-gradient-to-b from-[#FAF6F2] via-[#FDF8F5] to-[#F6EAE3] border border-rose-200/80 rounded-3xl p-6 sm:p-8 shadow-xs relative overflow-hidden">
                        <div className="flex items-center justify-between mb-4 pb-3 border-b border-rose-200/60">
                            <span className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-widest text-rose-800">
                                <Eye className="w-4 h-4 text-rose-600" />
                                Vista Previa en Vivo: Portada de Revista (Hero)
                            </span>
                            <button
                                type="button"
                                onClick={() =>
                                    setCms(p => ({
                                        ...p,
                                        hero: { ...p.hero, visible: !p.hero.visible }
                                    }))
                                }
                                className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${
                                    cms.hero.visible
                                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                        : 'bg-rose-100 text-rose-800 border border-rose-300'
                                }`}
                            >
                                {cms.hero.visible ? (
                                    <>
                                        <Eye className="w-3.5 h-3.5" /> Visible en la web
                                    </>
                                ) : (
                                    <>
                                        <EyeOff className="w-3.5 h-3.5" /> Oculta para clientas
                                    </>
                                )}
                            </button>
                        </div>

                        {/* Maqueta Editorial en Vivo */}
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                            {/* Columna Izquierda: Textos y Tipografías */}
                            <div className="lg:col-span-7 space-y-4">
                                {cms.hero.badge && (
                                    <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/90 border border-rose-200 shadow-xs">
                                        <IconoAnimadoRenderer
                                            icono={cms.hero.icono_badge || 'crown'}
                                            className="w-3.5 h-3.5 text-amber-600"
                                        />
                                        <span className="text-[10px] uppercase tracking-[0.2em] font-bold text-stone-700">
                                            {cms.hero.badge}
                                        </span>
                                    </div>
                                )}

                                {/* TÍTULO CON TIPOGRAFÍA EDITORIAL REAL Y CURSIVA ORO ROSA */}
                                <h1 className="font-editorial text-3xl sm:text-5xl font-semibold leading-[1.08] tracking-tight text-[#231C19]">
                                    {cms.hero.titulo_parte1}{' '}
                                    <span className="italic font-normal text-rose-gold-gradient block sm:inline">
                                        {cms.hero.titulo_resaltado}
                                    </span>{' '}
                                    {cms.hero.titulo_parte2}
                                </h1>

                                {/* CITA DE AUTOR */}
                                {(cms.hero.cita_texto || cms.hero.cita_destacado || cms.hero.cita_final) && (
                                    <p className="text-stone-600 text-xs sm:text-sm font-normal leading-relaxed max-w-lg">
                                        &ldquo;{cms.hero.cita_texto}{' '}
                                        {cms.hero.cita_destacado && (
                                            <strong className="font-semibold text-[#231C19] underline decoration-rose-300 decoration-2 underline-offset-4">
                                                {cms.hero.cita_destacado}
                                            </strong>
                                        )}{' '}
                                        {cms.hero.cita_final}&rdquo;
                                        <span className="font-editorial italic text-sm block mt-1.5 text-rose-700 font-semibold">
                                            — {nombreNegocio}
                                        </span>
                                    </p>
                                )}

                                {/* BOTONES */}
                                <div className="flex flex-wrap items-center gap-3 pt-2">
                                    {cms.hero.boton_primario && (
                                        <span className="inline-flex items-center gap-2 bg-gradient-to-r from-rose-500 via-pink-500 to-amber-500 text-white font-bold text-xs uppercase tracking-wider px-5 py-2.5 rounded-full shadow-md">
                                            <Sparkles className="w-3.5 h-3.5" />
                                            {cms.hero.boton_primario}
                                        </span>
                                    )}
                                    {cms.hero.boton_secundario && (
                                        <span className="inline-flex items-center gap-2 bg-white/90 text-stone-800 border border-rose-200 font-semibold text-xs uppercase tracking-wider px-5 py-2.5 rounded-full shadow-xs">
                                            {cms.hero.boton_secundario}
                                        </span>
                                    )}
                                </div>
                            </div>

                            {/* Columna Derecha: Arco Multimedia Principal + Retrato Secundario + Badge de Confianza */}
                            <div className="lg:col-span-5 relative flex justify-center py-4">
                                <div className="relative w-48 sm:w-56 h-64 sm:h-72">
                                    {/* 1. Marco Principal en Arco (Imagen o Video) */}
                                    <div className="w-full h-full rounded-t-full rounded-b-[2rem] border-4 border-white shadow-xl overflow-hidden bg-stone-100 relative">
                                        {(cms.hero.media_principal_tipo === 'video' ||
                                            /\.(mp4|webm|mov)(\?.*)?$/i.test(
                                                cms.hero.imagen_principal || ''
                                            )) &&
                                        cms.hero.imagen_principal ? (
                                            <video
                                                src={cms.hero.imagen_principal}
                                                autoPlay
                                                muted
                                                loop
                                                playsInline
                                                className="w-full h-full object-cover"
                                            />
                                        ) : (
                                            <img
                                                src={cms.hero.imagen_principal || '/img/nail-1.png'}
                                                alt="Preview Portada Principal"
                                                className="w-full h-full object-cover"
                                                onError={e => {
                                                    e.currentTarget.src =
                                                        'https://images.unsplash.com/photo-1519014816548-bf5fe059c98b?auto=format&fit=crop&w=800&q=85'
                                                }}
                                            />
                                        )}
                                        <span className="absolute top-2.5 left-1/2 -translate-x-1/2 bg-black/55 backdrop-blur-xs text-white text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full">
                                            Tarjeta 1 (Arco)
                                        </span>
                                    </div>

                                    {/* 2. Retrato Secundario Superpuesto (Imagen o Video) */}
                                    {cms.hero.imagen_secundaria && (
                                        <div className="absolute -bottom-4 -right-3 sm:-left-7 sm:right-auto w-24 sm:w-28 aspect-[3/4] rounded-2xl border-4 border-white overflow-hidden shadow-2xl z-20 bg-stone-100">
                                            {cms.hero.media_secundaria_tipo === 'video' ||
                                            /\.(mp4|webm|mov)(\?.*)?$/i.test(
                                                cms.hero.imagen_secundaria || ''
                                            ) ? (
                                                <video
                                                    src={cms.hero.imagen_secundaria}
                                                    autoPlay
                                                    muted
                                                    loop
                                                    playsInline
                                                    className="w-full h-full object-cover"
                                                />
                                            ) : (
                                                <img
                                                    src={cms.hero.imagen_secundaria}
                                                    alt="Preview Retrato Secundario"
                                                    className="w-full h-full object-cover"
                                                    onError={e => {
                                                        e.currentTarget.src =
                                                            'https://images.unsplash.com/photo-1604654894610-df63bc536371?auto=format&fit=crop&w=600&q=85'
                                                    }}
                                                />
                                            )}
                                            <span className="absolute bottom-1.5 left-1/2 -translate-x-1/2 bg-black/60 backdrop-blur-xs text-white text-[8px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full whitespace-nowrap">
                                                Tarjeta 2
                                            </span>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* CONTROLES EDITORIALES DE LA PORTADA */}
                    <div className="bg-white border border-stone-200/90 rounded-3xl p-6 sm:p-8 space-y-6 shadow-xs">
                        <div className="flex items-center gap-2 pb-3 border-b border-stone-100">
                            <Type className="w-5 h-5 text-rose-500" />
                            <h4 className="text-sm font-black text-stone-900 uppercase tracking-wider">
                                1. Titular Principal & Tipografía Editorial
                            </h4>
                        </div>

                        {/* Explicación de tipografía para el dueño */}
                        <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200/70 text-xs text-amber-900 flex items-start gap-3">
                            <Sparkles className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                            <div>
                                <span className="font-bold block mb-0.5">
                                    Cómo funciona la tipografía de la portada:
                                </span>
                                El titular combina la fuente serif de alta gama <em>(Cormorant Garamond)</em> con una palabra o frase en cursiva animada con gradiente oro rosa <em>(Rose Gold Shimmer)</em>. Completá cada fragmento para componer la frase.
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div>
                                <label className={labelCls}>
                                    Parte 1: Texto Inicial (Serif)
                                </label>
                                <input
                                    type="text"
                                    value={cms.hero.titulo_parte1}
                                    onChange={e =>
                                        setCms(p => ({
                                            ...p,
                                            hero: { ...p.hero, titulo_parte1: e.target.value }
                                        }))
                                    }
                                    placeholder="Ej: Manicuría Rusa &"
                                    className={inputCls}
                                />
                                <span className="text-[10px] text-stone-400 mt-1 block">
                                    Aparece al inicio en fuente serif elegante.
                                </span>
                            </div>

                            <div className="p-3 rounded-2xl bg-rose-50/60 border border-rose-200/80">
                                <label className="block text-[11px] font-bold text-rose-900 mb-1.5 uppercase tracking-wider flex items-center justify-between">
                                    <span>Parte 2: Cursiva Oro Rosa</span>
                                    <span className="text-[10px] bg-rose-200 text-rose-800 px-1.5 py-0.2 rounded font-normal">
                                        Efecto Shimmer
                                    </span>
                                </label>
                                <input
                                    type="text"
                                    value={cms.hero.titulo_resaltado}
                                    onChange={e =>
                                        setCms(p => ({
                                            ...p,
                                            hero: { ...p.hero, titulo_resaltado: e.target.value }
                                        }))
                                    }
                                    placeholder="Ej: Nail Art Exclusivo"
                                    className="w-full bg-white border border-rose-300 rounded-xl px-3 py-2 text-xs font-bold text-rose-900 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                                />
                                <span className="text-[10px] text-rose-700/80 mt-1 block">
                                    Se destaca con brillo fluido dorado y rosa.
                                </span>
                            </div>

                            <div>
                                <label className={labelCls}>
                                    Parte 3: Texto de Cierre
                                </label>
                                <input
                                    type="text"
                                    value={cms.hero.titulo_parte2}
                                    onChange={e =>
                                        setCms(p => ({
                                            ...p,
                                            hero: { ...p.hero, titulo_parte2: e.target.value }
                                        }))
                                    }
                                    placeholder="Ej: en Yerba Buena"
                                    className={inputCls}
                                />
                                <span className="text-[10px] text-stone-400 mt-1 block">
                                    Cierre de la frase o ubicación.
                                </span>
                            </div>
                        </div>

                        {/* Insignia Superior & Selector Visual de Icono */}
                        <div className="pt-4 border-t border-stone-100">
                            <label className={labelCls}>
                                Insignia Superior (Badge de Bienvenida)
                            </label>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
                                <input
                                    type="text"
                                    value={cms.hero.badge}
                                    onChange={e =>
                                        setCms(p => ({
                                            ...p,
                                            hero: { ...p.hero, badge: e.target.value }
                                        }))
                                    }
                                    placeholder="Ej: Salón Privado • Citas Exclusivas"
                                    className={inputCls}
                                />
                                <div className="text-xs text-stone-500 flex items-center">
                                    Se ubica como una pastilla flotante sobre el título con el icono animado seleccionado a continuación.
                                </div>
                            </div>

                            {/* Selector Visual de Iconos con Animación en Vivo */}
                            <label className={labelCls}>
                                Elegí el Icono Animado para la Insignia:
                            </label>
                            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                                {OPCIONES_ICONOS.map(op => {
                                    const activo = (cms.hero.icono_badge || 'crown') === op.value
                                    return (
                                        <button
                                            key={op.value}
                                            type="button"
                                            onClick={() =>
                                                setCms(p => ({
                                                    ...p,
                                                    hero: { ...p.hero, icono_badge: op.value }
                                                }))
                                            }
                                            className={`p-3 rounded-2xl border text-left transition-all flex flex-col justify-between gap-2 ${
                                                activo
                                                    ? 'bg-rose-50/90 border-rose-400 shadow-xs ring-2 ring-rose-400/20'
                                                    : 'bg-stone-50/80 border-stone-200/80 hover:bg-stone-100'
                                            }`}
                                        >
                                            <div className="flex items-center justify-between">
                                                <div className="w-8 h-8 rounded-xl bg-white border border-stone-200/70 flex items-center justify-center text-rose-600 shadow-xs">
                                                    <IconoAnimadoRenderer
                                                        icono={op.value}
                                                        className="w-4 h-4"
                                                    />
                                                </div>
                                                {activo && (
                                                    <Check className="w-4 h-4 text-rose-600" />
                                                )}
                                            </div>
                                            <div>
                                                <p className="text-xs font-bold text-stone-900 leading-tight">
                                                    {op.label}
                                                </p>
                                                <p className="text-[10px] text-stone-500 line-clamp-1">
                                                    {op.desc}
                                                </p>
                                            </div>
                                        </button>
                                    )
                                })}
                            </div>
                        </div>

                        {/* Cita de Autor */}
                        <div className="pt-4 border-t border-stone-100 space-y-3">
                            <label className={labelCls}>
                                Cita Inspiracional / Declaración del Estudio
                            </label>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div>
                                    <span className="text-[10px] font-bold text-stone-500 block mb-1">
                                        Texto Previo
                                    </span>
                                    <input
                                        type="text"
                                        value={cms.hero.cita_texto}
                                        onChange={e =>
                                            setCms(p => ({
                                                ...p,
                                                hero: { ...p.hero, cita_texto: e.target.value }
                                            }))
                                        }
                                        placeholder="Diseñamos cada detalle para"
                                        className={inputCls}
                                    />
                                </div>
                                <div>
                                    <span className="text-[10px] font-bold text-rose-700 block mb-1">
                                        Frase Subrayada con Rosa
                                    </span>
                                    <input
                                        type="text"
                                        value={cms.hero.cita_destacado}
                                        onChange={e =>
                                            setCms(p => ({
                                                ...p,
                                                hero: { ...p.hero, cita_destacado: e.target.value }
                                            }))
                                        }
                                        placeholder="resaltar la elegancia natural"
                                        className={inputCls}
                                    />
                                </div>
                                <div>
                                    <span className="text-[10px] font-bold text-stone-500 block mb-1">
                                        Texto Final de la Cita
                                    </span>
                                    <input
                                        type="text"
                                        value={cms.hero.cita_final}
                                        onChange={e =>
                                            setCms(p => ({
                                                ...p,
                                                hero: { ...p.hero, cita_final: e.target.value }
                                            }))
                                        }
                                        placeholder="de tus manos con técnicas seguras."
                                        className={inputCls}
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Botones de Llamado a la Acción (CTAs) */}
                        <div className="pt-4 border-t border-stone-100">
                            <label className={labelCls}>
                                Botones de Acción (Llamados a la Acción)
                            </label>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                    <span className="text-[10px] font-bold text-stone-500 block mb-1">
                                        Botón Principal (Lleva a la agenda de turnos)
                                    </span>
                                    <input
                                        type="text"
                                        value={cms.hero.boton_primario}
                                        onChange={e =>
                                            setCms(p => ({
                                                ...p,
                                                hero: { ...p.hero, boton_primario: e.target.value }
                                            }))
                                        }
                                        placeholder="Reservar Turno"
                                        className={inputCls}
                                    />
                                </div>
                                <div>
                                    <span className="text-[10px] font-bold text-stone-500 block mb-1">
                                        Botón Secundario (Lleva al tarifario)
                                    </span>
                                    <input
                                        type="text"
                                        value={cms.hero.boton_secundario}
                                        onChange={e =>
                                            setCms(p => ({
                                                ...p,
                                                hero: {
                                                    ...p.hero,
                                                    boton_secundario: e.target.value
                                                }
                                            }))
                                        }
                                        placeholder="Ver Tratamientos"
                                        className={inputCls}
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Multimedia de la Portada: 2 Tarjetas en Arco (Imagen o Video en ambas) */}
                        <div className="pt-4 border-t border-stone-100 space-y-4">
                            <div>
                                <label className={labelCls}>
                                    Multimedia de la Portada: 2 Tarjetas Visuales (Imagen o Video)
                                </label>
                                <p className="text-xs text-stone-500">
                                    Podés subir una foto o un video corto (MP4, WebM, MOV) tanto en el arco principal como en la tarjeta secundaria superpuesta.
                                </p>
                            </div>

                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                {/* TARJETA 1: MARCO PRINCIPAL EN ARCO */}
                                <div className="p-4 rounded-2xl bg-stone-50/90 border border-stone-200/90 space-y-3">
                                    <div className="flex items-center justify-between gap-2">
                                        <div>
                                            <span className="text-xs font-black text-stone-900 block">
                                                1. Tarjeta Principal del Arco (Grande)
                                            </span>
                                            <span className="text-[11px] text-stone-500">
                                                Marco central en arco romano
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setCms(p => ({
                                                        ...p,
                                                        hero: {
                                                            ...p.hero,
                                                            media_principal_tipo: 'imagen'
                                                        }
                                                    }))
                                                }
                                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition cursor-pointer ${
                                                    (cms.hero.media_principal_tipo || 'imagen') ===
                                                    'imagen'
                                                        ? 'bg-rose-500 text-white shadow-2xs'
                                                        : 'bg-white text-stone-600 border border-stone-200 hover:bg-stone-100'
                                                }`}
                                            >
                                                <ImageIcon className="w-3 h-3" /> Imagen
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setCms(p => ({
                                                        ...p,
                                                        hero: {
                                                            ...p.hero,
                                                            media_principal_tipo: 'video'
                                                        }
                                                    }))
                                                }
                                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition cursor-pointer ${
                                                    cms.hero.media_principal_tipo === 'video'
                                                        ? 'bg-rose-500 text-white shadow-2xs'
                                                        : 'bg-white text-stone-600 border border-stone-200 hover:bg-stone-100'
                                                }`}
                                            >
                                                <Film className="w-3 h-3" /> Video
                                            </button>
                                        </div>
                                    </div>

                                    {/* Mini vista previa de la Tarjeta 1 */}
                                    <div className="flex items-center gap-3 bg-white p-2.5 rounded-xl border border-stone-200/80">
                                        <div className="w-16 h-20 rounded-t-full rounded-b-xl overflow-hidden bg-stone-100 border border-stone-200 shrink-0">
                                            {(cms.hero.media_principal_tipo === 'video' ||
                                                /\.(mp4|webm|mov)(\?.*)?$/i.test(
                                                    cms.hero.imagen_principal || ''
                                                )) &&
                                            cms.hero.imagen_principal ? (
                                                <video
                                                    src={cms.hero.imagen_principal}
                                                    autoPlay
                                                    muted
                                                    loop
                                                    playsInline
                                                    className="w-full h-full object-cover"
                                                />
                                            ) : (
                                                <img
                                                    src={
                                                        cms.hero.imagen_principal || '/img/nail-1.png'
                                                    }
                                                    alt="Miniatura Tarjeta 1"
                                                    className="w-full h-full object-cover"
                                                    onError={e => {
                                                        e.currentTarget.src =
                                                            'https://images.unsplash.com/photo-1519014816548-bf5fe059c98b?auto=format&fit=crop&w=400&q=80'
                                                    }}
                                                />
                                            )}
                                        </div>
                                        <div className="flex-1 min-w-0 space-y-2">
                                            <input
                                                type="text"
                                                value={cms.hero.imagen_principal}
                                                onChange={e => {
                                                    const val = e.target.value
                                                    const esVideo = /\.(mp4|webm|mov)(\?.*)?$/i.test(
                                                        val
                                                    )
                                                    setCms(p => ({
                                                        ...p,
                                                        hero: {
                                                            ...p.hero,
                                                            imagen_principal: val,
                                                            media_principal_tipo: esVideo
                                                                ? 'video'
                                                                : p.hero.media_principal_tipo
                                                        }
                                                    }))
                                                }}
                                                placeholder="URL o subí imagen/video..."
                                                className={inputCls}
                                            />
                                            <label className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-2 bg-stone-900 hover:bg-black text-white text-xs font-bold rounded-xl cursor-pointer transition shadow-2xs">
                                                <Upload className="w-3.5 h-3.5 text-rose-400" />
                                                {subiendoArchivo
                                                    ? 'Subiendo archivo...'
                                                    : 'Subir Imagen o Video (Tarjeta 1)'}
                                                <input
                                                    type="file"
                                                    accept="image/*,video/*"
                                                    className="hidden"
                                                    disabled={subiendoArchivo}
                                                    onChange={e => {
                                                        const f = e.target.files?.[0]
                                                        if (f) {
                                                            const esVideo =
                                                                f.type.startsWith('video/') ||
                                                                /\.(mp4|webm|mov)$/i.test(f.name)
                                                            subirArchivoMultimedia(f, url =>
                                                                setCms(p => ({
                                                                    ...p,
                                                                    hero: {
                                                                        ...p.hero,
                                                                        imagen_principal: url,
                                                                        media_principal_tipo: esVideo
                                                                            ? 'video'
                                                                            : 'imagen'
                                                                    }
                                                                }))
                                                            )
                                                        }
                                                        e.target.value = ''
                                                    }}
                                                />
                                            </label>
                                        </div>
                                    </div>
                                </div>

                                {/* TARJETA 2: RETRATO SECUNDARIO SUPERPUESTO */}
                                <div className="p-4 rounded-2xl bg-stone-50/90 border border-stone-200/90 space-y-3">
                                    <div className="flex items-center justify-between gap-2">
                                        <div>
                                            <span className="text-xs font-black text-stone-900 block">
                                                2. Tarjeta Secundaria Superpuesta (Chica)
                                            </span>
                                            <span className="text-[11px] text-stone-500">
                                                Recuadro flotante en la esquina inferior
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setCms(p => ({
                                                        ...p,
                                                        hero: {
                                                            ...p.hero,
                                                            media_secundaria_tipo: 'imagen'
                                                        }
                                                    }))
                                                }
                                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition cursor-pointer ${
                                                    (cms.hero.media_secundaria_tipo || 'imagen') ===
                                                    'imagen'
                                                        ? 'bg-rose-500 text-white shadow-2xs'
                                                        : 'bg-white text-stone-600 border border-stone-200 hover:bg-stone-100'
                                                }`}
                                            >
                                                <ImageIcon className="w-3 h-3" /> Imagen
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setCms(p => ({
                                                        ...p,
                                                        hero: {
                                                            ...p.hero,
                                                            media_secundaria_tipo: 'video'
                                                        }
                                                    }))
                                                }
                                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition cursor-pointer ${
                                                    cms.hero.media_secundaria_tipo === 'video'
                                                        ? 'bg-rose-500 text-white shadow-2xs'
                                                        : 'bg-white text-stone-600 border border-stone-200 hover:bg-stone-100'
                                                }`}
                                            >
                                                <Film className="w-3 h-3" /> Video
                                            </button>
                                        </div>
                                    </div>

                                    {/* Mini vista previa de la Tarjeta 2 */}
                                    <div className="flex items-center gap-3 bg-white p-2.5 rounded-xl border border-stone-200/80">
                                        <div className="w-16 h-20 rounded-2xl overflow-hidden bg-stone-100 border border-stone-200 shrink-0">
                                            {(cms.hero.media_secundaria_tipo === 'video' ||
                                                /\.(mp4|webm|mov)(\?.*)?$/i.test(
                                                    cms.hero.imagen_secundaria || ''
                                                )) &&
                                            cms.hero.imagen_secundaria ? (
                                                <video
                                                    src={cms.hero.imagen_secundaria}
                                                    autoPlay
                                                    muted
                                                    loop
                                                    playsInline
                                                    className="w-full h-full object-cover"
                                                />
                                            ) : (
                                                <img
                                                    src={
                                                        cms.hero.imagen_secundaria ||
                                                        '/img/hero-secondary.png'
                                                    }
                                                    alt="Miniatura Tarjeta 2"
                                                    className="w-full h-full object-cover"
                                                    onError={e => {
                                                        e.currentTarget.src =
                                                            'https://images.unsplash.com/photo-1604654894610-df63bc536371?auto=format&fit=crop&w=400&q=80'
                                                    }}
                                                />
                                            )}
                                        </div>
                                        <div className="flex-1 min-w-0 space-y-2">
                                            <input
                                                type="text"
                                                value={cms.hero.imagen_secundaria || ''}
                                                onChange={e => {
                                                    const val = e.target.value
                                                    const esVideo = /\.(mp4|webm|mov)(\?.*)?$/i.test(
                                                        val
                                                    )
                                                    setCms(p => ({
                                                        ...p,
                                                        hero: {
                                                            ...p.hero,
                                                            imagen_secundaria: val,
                                                            media_secundaria_tipo: esVideo
                                                                ? 'video'
                                                                : p.hero.media_secundaria_tipo ||
                                                                  'imagen'
                                                        }
                                                    }))
                                                }}
                                                placeholder="URL o subí imagen/video..."
                                                className={inputCls}
                                            />
                                            <label className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-2 bg-stone-900 hover:bg-black text-white text-xs font-bold rounded-xl cursor-pointer transition shadow-2xs">
                                                <Upload className="w-3.5 h-3.5 text-rose-400" />
                                                {subiendoArchivo
                                                    ? 'Subiendo archivo...'
                                                    : 'Subir Imagen o Video (Tarjeta 2)'}
                                                <input
                                                    type="file"
                                                    accept="image/*,video/*"
                                                    className="hidden"
                                                    disabled={subiendoArchivo}
                                                    onChange={e => {
                                                        const f = e.target.files?.[0]
                                                        if (f) {
                                                            const esVideo =
                                                                f.type.startsWith('video/') ||
                                                                /\.(mp4|webm|mov)$/i.test(f.name)
                                                            subirArchivoMultimedia(f, url =>
                                                                setCms(p => ({
                                                                    ...p,
                                                                    hero: {
                                                                        ...p.hero,
                                                                        imagen_secundaria: url,
                                                                        media_secundaria_tipo: esVideo
                                                                            ? 'video'
                                                                            : 'imagen'
                                                                    }
                                                                }))
                                                            )
                                                        }
                                                        e.target.value = ''
                                                    }}
                                                />
                                            </label>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* =========================================================================
                2. TARIFARIO & TARJETA CUMPLEAÑOS
               ========================================================================= */}
            {subSeccion === 'servicios' && (
                <div className="space-y-6">
                    {/* Live Preview del encabezado y tarjeta de cumpleaños */}
                    <div className="bg-[#FAF6F2] border border-rose-200/80 rounded-3xl p-6 sm:p-8 shadow-xs space-y-6">
                        <div className="flex items-center justify-between pb-3 border-b border-rose-200/60">
                            <span className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-widest text-rose-800">
                                <Eye className="w-4 h-4 text-rose-600" />
                                Vista Previa en Vivo: Tarifario & Cumpleaños
                            </span>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() =>
                                        setCms(p => ({
                                            ...p,
                                            servicios: {
                                                ...p.servicios,
                                                visible: !p.servicios.visible
                                            }
                                        }))
                                    }
                                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                                        cms.servicios.visible
                                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                            : 'bg-rose-100 text-rose-800 border border-rose-300'
                                    }`}
                                >
                                    {cms.servicios.visible ? 'Tarifario Visible' : 'Tarifario Oculto'}
                                </button>
                                <button
                                    type="button"
                                    onClick={() =>
                                        setCms(p => ({
                                            ...p,
                                            servicios: {
                                                ...p.servicios,
                                                mostrar_cumple: !p.servicios.mostrar_cumple
                                            }
                                        }))
                                    }
                                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                                        cms.servicios.mostrar_cumple
                                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                            : 'bg-stone-200 text-stone-600'
                                    }`}
                                >
                                    {cms.servicios.mostrar_cumple
                                        ? 'Tarjeta Cumple Visible'
                                        : 'Tarjeta Cumple Oculta'}
                                </button>
                            </div>
                        </div>

                        {/* Encabezado Editorial de Tarifario */}
                        <div className="text-center max-w-xl mx-auto space-y-2">
                            <h2 className="font-editorial text-3xl sm:text-4xl font-bold text-[#231C19]">
                                {cms.servicios.titulo}{' '}
                                <span className="italic font-normal text-rose-gold-gradient">
                                    {cms.servicios.titulo_resaltado}
                                </span>
                            </h2>
                            <p className="text-xs sm:text-sm text-stone-600">
                                {cms.servicios.subtitulo}
                            </p>
                        </div>

                        {/* Tarjeta de Cumpleaños Estilizada */}
                        {cms.servicios.mostrar_cumple && (
                            <div className="max-w-xl mx-auto p-5 rounded-2xl bg-gradient-to-r from-rose-100/90 via-pink-50 to-amber-100/80 border border-rose-200/90 shadow-xs flex items-center gap-4">
                                <div className="w-12 h-12 rounded-2xl bg-white shadow-xs border border-rose-200 flex items-center justify-center text-2xl shrink-0">
                                    🎂
                                </div>
                                <div className="space-y-0.5">
                                    <h4 className="font-editorial font-bold text-base text-[#231C19]">
                                        {cms.servicios.titulo_cumple_resaltado}
                                    </h4>
                                    <p className="text-xs text-stone-600 leading-relaxed">
                                        {cms.servicios.texto_cumple}
                                    </p>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Controles del Tarifario */}
                    <div className="bg-white border border-stone-200/90 rounded-3xl p-6 sm:p-8 space-y-5 shadow-xs">
                        <h4 className="text-sm font-black text-stone-900 uppercase tracking-wider pb-3 border-b border-stone-100">
                            Textos del Encabezado del Tarifario
                        </h4>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div>
                                <label className={labelCls}>Título Base (Serif)</label>
                                <input
                                    type="text"
                                    value={cms.servicios.titulo}
                                    onChange={e =>
                                        setCms(p => ({
                                            ...p,
                                            servicios: { ...p.servicios, titulo: e.target.value }
                                        }))
                                    }
                                    placeholder="Lista de Precios &"
                                    className={inputCls}
                                />
                            </div>
                            <div className="p-3 rounded-2xl bg-rose-50/60 border border-rose-200/80">
                                <label className="block text-[11px] font-bold text-rose-900 mb-1.5 uppercase tracking-wider">
                                    Resaltado (Cursiva Oro Rosa)
                                </label>
                                <input
                                    type="text"
                                    value={cms.servicios.titulo_resaltado}
                                    onChange={e =>
                                        setCms(p => ({
                                            ...p,
                                            servicios: {
                                                ...p.servicios,
                                                titulo_resaltado: e.target.value
                                            }
                                        }))
                                    }
                                    placeholder="Tratamientos Exclusivos"
                                    className="w-full bg-white border border-rose-300 rounded-xl px-3 py-2 text-xs font-bold text-rose-900 focus:outline-none"
                                />
                            </div>
                            <div>
                                <label className={labelCls}>Subtítulo Descriptivo</label>
                                <input
                                    type="text"
                                    value={cms.servicios.subtitulo}
                                    onChange={e =>
                                        setCms(p => ({
                                            ...p,
                                            servicios: { ...p.servicios, subtitulo: e.target.value }
                                        }))
                                    }
                                    placeholder="Elegí el servicio ideal para tus manos."
                                    className={inputCls}
                                />
                            </div>
                        </div>

                        <div className="pt-4 border-t border-stone-100 space-y-3">
                            <h4 className="text-sm font-black text-stone-900 uppercase tracking-wider">
                                Tarjeta Promocional de Cumpleaños
                            </h4>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                <div>
                                    <label className={labelCls}>Prefijo del Título</label>
                                    <input
                                        type="text"
                                        value={cms.servicios.titulo_cumple}
                                        onChange={e =>
                                            setCms(p => ({
                                                ...p,
                                                servicios: {
                                                    ...p.servicios,
                                                    titulo_cumple: e.target.value
                                                }
                                            }))
                                        }
                                        placeholder="¡Celebramos tu"
                                        className={inputCls}
                                    />
                                </div>
                                <div>
                                    <label className={labelCls}>Título Resaltado</label>
                                    <input
                                        type="text"
                                        value={cms.servicios.titulo_cumple_resaltado}
                                        onChange={e =>
                                            setCms(p => ({
                                                ...p,
                                                servicios: {
                                                    ...p.servicios,
                                                    titulo_cumple_resaltado: e.target.value
                                                }
                                            }))
                                        }
                                        placeholder="Cumpleaños! 🎁"
                                        className={inputCls}
                                    />
                                </div>
                                <div>
                                    <label className={labelCls}>Detalle del Regalo o Descuento</label>
                                    <input
                                        type="text"
                                        value={cms.servicios.texto_cumple}
                                        onChange={e =>
                                            setCms(p => ({
                                                ...p,
                                                servicios: {
                                                    ...p.servicios,
                                                    texto_cumple: e.target.value
                                                }
                                            }))
                                        }
                                        placeholder="Presentando tu DNI tenés un 15% OFF o nail art simple de regalo."
                                        className={inputCls}
                                    />
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* =========================================================================
                3. GALERÍA LOOKBOOK & NAILS EN MOVIMIENTO (REELS)
               ========================================================================= */}
            {subSeccion === 'lookbook' && (
                <div className="space-y-6">
                    {/* Acceso directo al módulo de subida de fotos y reels */}
                    <div className="bg-rose-50/70 border border-rose-200 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                        <p className="text-xs text-rose-950 font-medium">
                            📸 Acá editás los títulos y visibilidad de Galería y Reels. Para subir o borrar fotos y videos, usá la pestaña <strong>Carrusel</strong>.
                        </p>
                        <Link
                            href="/admin/dashboard/carrusel"
                            className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition shrink-0"
                        >
                            Administrar Fotos y Reels →
                        </Link>
                    </div>

                    {/* A. SECCIÓN GALERÍA LOOKBOOK */}
                    <div className="bg-white border border-stone-200/90 rounded-3xl p-6 sm:p-8 space-y-5 shadow-xs">
                        <div className="flex items-center justify-between pb-3 border-b border-stone-100">
                            <div>
                                <h4 className="text-sm font-black text-stone-900 uppercase tracking-wider">
                                    Sección Galería Lookbook (Fotos)
                                </h4>
                                <p className="text-xs text-stone-500">
                                    Controlá el carrusel de fotografías destacadas de tus trabajos en el estudio.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() =>
                                    setCms(p => ({
                                        ...p,
                                        galeria: {
                                            ...p.galeria,
                                            visible: !p.galeria.visible
                                        }
                                    }))
                                }
                                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                                    cms.galeria.visible
                                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                        : 'bg-rose-100 text-rose-800 border border-rose-300'
                                }`}
                            >
                                {cms.galeria.visible ? 'Galería Visible' : 'Galería Oculta'}
                            </button>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div>
                                <label className={labelCls}>Título Base</label>
                                <input
                                    type="text"
                                    value={cms.galeria.titulo}
                                    onChange={e =>
                                        setCms(p => ({
                                            ...p,
                                            galeria: { ...p.galeria, titulo: e.target.value }
                                        }))
                                    }
                                    placeholder="Nuestros Últimos"
                                    className={inputCls}
                                />
                            </div>
                            <div className="p-3 rounded-2xl bg-rose-50/60 border border-rose-200/80">
                                <label className="block text-[11px] font-bold text-rose-900 mb-1.5 uppercase tracking-wider">
                                    Resaltado (Cursiva Oro Rosa)
                                </label>
                                <input
                                    type="text"
                                    value={cms.galeria.titulo_resaltado}
                                    onChange={e =>
                                        setCms(p => ({
                                            ...p,
                                            galeria: {
                                                ...p.galeria,
                                                titulo_resaltado: e.target.value
                                            }
                                        }))
                                    }
                                    placeholder="Diseños de Autor"
                                    className="w-full bg-white border border-rose-300 rounded-xl px-3 py-2 text-xs font-bold text-rose-900 focus:outline-none"
                                />
                            </div>
                            <div>
                                <label className={labelCls}>Subtítulo</label>
                                <input
                                    type="text"
                                    value={cms.galeria.subtitulo}
                                    onChange={e =>
                                        setCms(p => ({
                                            ...p,
                                            galeria: { ...p.galeria, subtitulo: e.target.value }
                                        }))
                                    }
                                    placeholder="Deslizá para inspirarte con trabajos reales realizados en nuestro estudio."
                                    className={inputCls}
                                />
                            </div>
                        </div>
                    </div>

                    {/* B. SECCIÓN NAILS EN MOVIMIENTO (REELS EN VIDEO) */}
                    <div className="bg-white border border-stone-200/90 rounded-3xl p-6 sm:p-8 space-y-5 shadow-xs">
                        <div className="flex items-center justify-between pb-3 border-b border-stone-100">
                            <div>
                                <div className="flex items-center gap-2">
                                    <Film className="w-4 h-4 text-rose-600" />
                                    <h4 className="text-sm font-black text-stone-900 uppercase tracking-wider">
                                        Sección Nails en Movimiento (Reels)
                                    </h4>
                                </div>
                                <p className="text-xs text-stone-500">
                                    Videos verticales continuos tipo Instagram Reels para lucir el brillo, relieves y terminación de tus uñas.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() =>
                                    setCms(p => ({
                                        ...p,
                                        reels: {
                                            ...p.reels,
                                            visible: !p.reels.visible
                                        }
                                    }))
                                }
                                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                                    cms.reels?.visible
                                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                        : 'bg-rose-100 text-rose-800 border border-rose-300'
                                }`}
                            >
                                {cms.reels?.visible ? 'Reels Visibles' : 'Reels Ocultos'}
                            </button>
                        </div>

                        {/* LIVE PREVIEW DE NAILS EN MOVIMIENTO */}
                        <div className="p-5 rounded-2xl bg-gradient-to-b from-[#FAF6F2] via-[#FDF8F5] to-[#FAF3EE] border border-rose-200/80 space-y-3">
                            <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-rose-800">
                                <Eye className="w-3.5 h-3.5 text-rose-600" />
                                Vista Previa en Vivo: Nails en Movimiento
                            </span>

                            <div className="p-6 rounded-2xl bg-white/80 border border-rose-200/60 text-center space-y-2.5 shadow-xs max-w-xl mx-auto">
                                {cms.reels?.badge && (
                                    <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-rose-100/90 border border-rose-200 text-rose-700 text-[10px] font-bold uppercase tracking-[0.25em] shadow-xs">
                                        <Sparkles className="w-3 h-3 text-rose-600" />
                                        {cms.reels.badge}
                                    </div>
                                )}
                                <h3 className="font-editorial text-2xl sm:text-3xl font-bold text-[#231C19]">
                                    {cms.reels?.titulo || 'Reels &'}{' '}
                                    <span className="italic font-normal text-rose-gold-gradient">
                                        {cms.reels?.titulo_resaltado || 'Trabajos Reales'}
                                    </span>
                                </h3>
                                {cms.reels?.subtitulo && (
                                    <p className="text-xs text-stone-500 leading-relaxed max-w-md mx-auto">
                                        {cms.reels.subtitulo}
                                    </p>
                                )}

                                {/* Simulación visual de tarjetas de video vertical */}
                                <div className="flex items-center justify-center gap-2.5 pt-3">
                                    <div className="w-20 h-32 rounded-xl bg-stone-900 border border-rose-300/50 flex flex-col justify-between p-2 shadow-sm text-left">
                                        <span className="text-[9px] text-white/80 font-bold">🎬 Reel #1</span>
                                        <span className="text-[8px] text-rose-300">✨ En vivo</span>
                                    </div>
                                    <div className="w-24 h-36 rounded-xl bg-gradient-to-br from-stone-900 to-[#231C19] border-2 border-rose-400 flex flex-col justify-between p-2.5 shadow-md text-left scale-105">
                                        <span className="text-[10px] text-white font-bold">▶ Reproduciendo</span>
                                        <span className="text-[9px] text-emerald-400 font-semibold">📲 Pedir diseño</span>
                                    </div>
                                    <div className="w-20 h-32 rounded-xl bg-stone-900 border border-rose-300/50 flex flex-col justify-between p-2 shadow-sm text-left">
                                        <span className="text-[9px] text-white/80 font-bold">🎬 Reel #2</span>
                                        <span className="text-[8px] text-rose-300">✨ En vivo</span>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Controles de Nails en Movimiento */}
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div>
                                <label className={labelCls}>Insignia Superior (Badge)</label>
                                <input
                                    type="text"
                                    value={cms.reels?.badge || ''}
                                    onChange={e =>
                                        setCms(p => ({
                                            ...p,
                                            reels: {
                                                ...p.reels,
                                                badge: e.target.value
                                            }
                                        }))
                                    }
                                    placeholder="NAILS EN MOVIMIENTO"
                                    className={inputCls}
                                />
                                <span className="text-[10px] text-stone-400 mt-1 block">
                                    Etiqueta con destello sobre el título.
                                </span>
                            </div>

                            <div>
                                <label className={labelCls}>Título Base (Serif)</label>
                                <input
                                    type="text"
                                    value={cms.reels?.titulo || ''}
                                    onChange={e =>
                                        setCms(p => ({
                                            ...p,
                                            reels: {
                                                ...p.reels,
                                                titulo: e.target.value
                                            }
                                        }))
                                    }
                                    placeholder="Reels &"
                                    className={inputCls}
                                />
                                <span className="text-[10px] text-stone-400 mt-1 block">
                                    Texto inicial del título de los videos.
                                </span>
                            </div>

                            <div className="p-3 rounded-2xl bg-rose-50/60 border border-rose-200/80">
                                <label className="block text-[11px] font-bold text-rose-900 mb-1.5 uppercase tracking-wider">
                                    Resaltado (Cursiva Oro Rosa)
                                </label>
                                <input
                                    type="text"
                                    value={cms.reels?.titulo_resaltado || ''}
                                    onChange={e =>
                                        setCms(p => ({
                                            ...p,
                                            reels: {
                                                ...p.reels,
                                                titulo_resaltado: e.target.value
                                            }
                                        }))
                                    }
                                    placeholder="Trabajos Reales"
                                    className="w-full bg-white border border-rose-300 rounded-xl px-3 py-2 text-xs font-bold text-rose-900 focus:outline-none"
                                />
                                <span className="text-[10px] text-rose-700/80 mt-1 block">
                                    Efecto caligráfico animado en oro rosa.
                                </span>
                            </div>
                        </div>

                        <div>
                            <label className={labelCls}>Subtítulo Descriptivo</label>
                            <input
                                type="text"
                                value={cms.reels?.subtitulo || ''}
                                onChange={e =>
                                    setCms(p => ({
                                        ...p,
                                        reels: {
                                            ...p.reels,
                                            subtitulo: e.target.value
                                        }
                                    }))
                                }
                                placeholder="Apreciá el brillo, los relieves y la terminación en video. Se reproducen de forma continua uno tras otro."
                                className={inputCls}
                            />
                        </div>

                        <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200 text-xs text-stone-600 flex items-center justify-between">
                            <span>
                                🎬 <strong>¿Querés subir o cambiar los videos de tus Reels?</strong> Podés hacerlo directamente desde la pestaña <strong>Carrusel</strong> del menú superior seleccionando la pestaña Reels.
                            </span>
                        </div>
                    </div>
                </div>
            )}

            {/* =========================================================================
                4. AGENDA DE TURNOS
               ========================================================================= */}
            {subSeccion === 'agenda' && (
                <div className="space-y-6">
                    <div className="bg-white border border-stone-200/90 rounded-3xl p-6 sm:p-8 space-y-5 shadow-xs">
                        <div className="flex items-center justify-between pb-3 border-b border-stone-100">
                            <div>
                                <h4 className="text-sm font-black text-stone-900 uppercase tracking-wider">
                                    Encabezado de la Agenda de Turnos
                                </h4>
                                <p className="text-xs text-stone-500">
                                    Textos que le dan la bienvenida a la clienta al momento de elegir fecha y horario.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() =>
                                    setCms(p => ({
                                        ...p,
                                        reserva: {
                                            ...p.reserva,
                                            visible: !p.reserva.visible
                                        }
                                    }))
                                }
                                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                                    cms.reserva.visible
                                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                        : 'bg-rose-100 text-rose-800 border border-rose-300'
                                }`}
                            >
                                {cms.reserva.visible ? 'Agenda Visible' : 'Agenda Oculta'}
                            </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                                <label className={labelCls}>Título de la Sección Agenda</label>
                                <input
                                    type="text"
                                    value={cms.reserva.titulo}
                                    onChange={e =>
                                        setCms(p => ({
                                            ...p,
                                            reserva: { ...p.reserva, titulo: e.target.value }
                                        }))
                                    }
                                    placeholder="Agendá tu Cita"
                                    className={inputCls}
                                />
                            </div>
                            <div>
                                <label className={labelCls}>Subtítulo Descriptivo</label>
                                <input
                                    type="text"
                                    value={cms.reserva.subtitulo}
                                    onChange={e =>
                                        setCms(p => ({
                                            ...p,
                                            reserva: { ...p.reserva, subtitulo: e.target.value }
                                        }))
                                    }
                                    placeholder="Elegí día y horario disponible para tu atención personalizada."
                                    className={inputCls}
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-stone-100">
                            <div>
                                <label className={labelCls}>Texto del Botón Confirmar</label>
                                <input
                                    type="text"
                                    value={cms.reserva.texto_boton_confirmar}
                                    onChange={e =>
                                        setCms(p => ({
                                            ...p,
                                            reserva: { ...p.reserva, texto_boton_confirmar: e.target.value }
                                        }))
                                    }
                                    placeholder="Confirmar Reserva"
                                    className={inputCls}
                                />
                            </div>
                            <div>
                                <label className={labelCls}>Nota al Pie del Formulario</label>
                                <input
                                    type="text"
                                    value={cms.reserva.texto_compromiso}
                                    onChange={e =>
                                        setCms(p => ({
                                            ...p,
                                            reserva: { ...p.reserva, texto_compromiso: e.target.value }
                                        }))
                                    }
                                    placeholder="Al confirmar, te contactaremos por WhatsApp para coordinar la seña del 50%."
                                    className={inputCls}
                                />
                            </div>
                        </div>
                    </div>

                    {/* Tarjeta editable de Política de Reserva de Turnos & Seña */}
                    <div className="bg-white border border-rose-200/90 rounded-3xl p-6 sm:p-8 space-y-5 shadow-xs">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-rose-100 pb-4">
                            <div>
                                <h3 className="text-base font-bold text-stone-900 flex items-center gap-2">
                                    <span>💕</span> Política de Reserva de Turnos &amp; Seña
                                </h3>
                                <p className="text-xs text-stone-500 mt-0.5">
                                    Tarjeta informativa visible en la agenda pública y casilla de aceptación obligatoria para las clientas.
                                </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() =>
                                        setCms(p => ({
                                            ...p,
                                            reserva: {
                                                ...p.reserva,
                                                politica_reserva: {
                                                    ...p.reserva.politica_reserva,
                                                    visible: !(p.reserva.politica_reserva?.visible ?? true)
                                                }
                                            }
                                        }))
                                    }
                                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                                        (cms.reserva.politica_reserva?.visible ?? true)
                                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                            : 'bg-stone-100 text-stone-500 border-stone-200'
                                    }`}
                                >
                                    {(cms.reserva.politica_reserva?.visible ?? true) ? '✓ Tarjeta visible' : 'Tarjeta oculta'}
                                </button>
                                <button
                                    type="button"
                                    onClick={() =>
                                        setCms(p => ({
                                            ...p,
                                            reserva: {
                                                ...p.reserva,
                                                politica_reserva: {
                                                    ...p.reserva.politica_reserva,
                                                    requerir_aceptacion: !(p.reserva.politica_reserva?.requerir_aceptacion ?? true)
                                                }
                                            }
                                        }))
                                    }
                                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                                        (cms.reserva.politica_reserva?.requerir_aceptacion ?? true)
                                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                                            : 'bg-stone-100 text-stone-500 border-stone-200'
                                    }`}
                                >
                                    {(cms.reserva.politica_reserva?.requerir_aceptacion ?? true)
                                        ? '✓ Check obligatorio'
                                        : 'Check desactivado'}
                                </button>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="sm:col-span-2">
                                <label className={labelCls}>Título de la Tarjeta de Política</label>
                                <input
                                    type="text"
                                    value={cms.reserva.politica_reserva?.titulo ?? ''}
                                    onChange={e =>
                                        setCms(p => ({
                                            ...p,
                                            reserva: {
                                                ...p.reserva,
                                                politica_reserva: {
                                                    ...p.reserva.politica_reserva,
                                                    titulo: e.target.value
                                                }
                                            }
                                        }))
                                    }
                                    placeholder="POLÍTICA DE RESERVA DE TURNOS – PINTADITAS NAILS"
                                    className={inputCls}
                                />
                            </div>

                            <div className="sm:col-span-2">
                                <label className={labelCls}>Punto 1 · Seña del 50%</label>
                                <textarea
                                    rows={2}
                                    value={cms.reserva.politica_reserva?.punto_sena ?? ''}
                                    onChange={e =>
                                        setCms(p => ({
                                            ...p,
                                            reserva: {
                                                ...p.reserva,
                                                politica_reserva: {
                                                    ...p.reserva.politica_reserva,
                                                    punto_sena: e.target.value
                                                }
                                            }
                                        }))
                                    }
                                    className={inputCls}
                                />
                            </div>

                            <div className="sm:col-span-2">
                                <label className={labelCls}>Punto 2 · Modificación / Reprogramación</label>
                                <textarea
                                    rows={2}
                                    value={cms.reserva.politica_reserva?.punto_reprogramacion ?? ''}
                                    onChange={e =>
                                        setCms(p => ({
                                            ...p,
                                            reserva: {
                                                ...p.reserva,
                                                politica_reserva: {
                                                    ...p.reserva.politica_reserva,
                                                    punto_reprogramacion: e.target.value
                                                }
                                            }
                                        }))
                                    }
                                    className={inputCls}
                                />
                            </div>

                            <div className="sm:col-span-2">
                                <label className={labelCls}>Punto 3 · Inasistencia / No Reembolsable</label>
                                <textarea
                                    rows={2}
                                    value={cms.reserva.politica_reserva?.punto_inasistencia ?? ''}
                                    onChange={e =>
                                        setCms(p => ({
                                            ...p,
                                            reserva: {
                                                ...p.reserva,
                                                politica_reserva: {
                                                    ...p.reserva.politica_reserva,
                                                    punto_inasistencia: e.target.value
                                                }
                                            }
                                        }))
                                    }
                                    className={inputCls}
                                />
                            </div>

                            <div className="sm:col-span-2">
                                <label className={labelCls}>Nota de Cierre (Organización y Respeto)</label>
                                <textarea
                                    rows={2}
                                    value={cms.reserva.politica_reserva?.nota_cierre ?? ''}
                                    onChange={e =>
                                        setCms(p => ({
                                            ...p,
                                            reserva: {
                                                ...p.reserva,
                                                politica_reserva: {
                                                    ...p.reserva.politica_reserva,
                                                    nota_cierre: e.target.value
                                                }
                                            }
                                        }))
                                    }
                                    className={inputCls}
                                />
                            </div>

                            <div>
                                <label className={labelCls}>Firma / Agradecimiento</label>
                                <input
                                    type="text"
                                    value={cms.reserva.politica_reserva?.firma ?? ''}
                                    onChange={e =>
                                        setCms(p => ({
                                            ...p,
                                            reserva: {
                                                ...p.reserva,
                                                politica_reserva: {
                                                    ...p.reserva.politica_reserva,
                                                    firma: e.target.value
                                                }
                                            }
                                        }))
                                    }
                                    placeholder="¡Gracias por comprender y valorar mi trabajo! 💗 Pintaditas NAILS"
                                    className={inputCls}
                                />
                            </div>

                            <div>
                                <label className={labelCls}>Texto de la Casilla (Check Obligatorio)</label>
                                <input
                                    type="text"
                                    value={cms.reserva.politica_reserva?.texto_checkbox ?? ''}
                                    onChange={e =>
                                        setCms(p => ({
                                            ...p,
                                            reserva: {
                                                ...p.reserva,
                                                politica_reserva: {
                                                    ...p.reserva.politica_reserva,
                                                    texto_checkbox: e.target.value
                                                }
                                            }
                                        }))
                                    }
                                    placeholder="Leí y acepto la Política de Reserva de Turnos y Seña (50% no reembolsable en caso de inasistencia)."
                                    className={inputCls}
                                />
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* =========================================================================
                5. NAVEGACIÓN & PIE DE PÁGINA (FOOTER)
               ========================================================================= */}
            {subSeccion === 'nav_footer' && (
                <div className="space-y-6">
                    <div className="bg-white border border-stone-200/90 rounded-3xl p-6 sm:p-8 space-y-6 shadow-xs">
                        <div className="flex items-center justify-between pb-3 border-b border-stone-100">
                            <div>
                                <h4 className="text-sm font-black text-stone-900 uppercase tracking-wider">
                                    Barra Superior & Botón Flotante Móvil
                                </h4>
                                <p className="text-xs text-stone-500">
                                    Controlá los botones rápidos que acompañan a la clienta mientras navega.
                                </p>
                            </div>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() =>
                                        setCms(p => ({
                                            ...p,
                                            navbar: { ...p.navbar, visible: !p.navbar.visible }
                                        }))
                                    }
                                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                                        cms.navbar.visible
                                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                            : 'bg-rose-100 text-rose-800 border border-rose-300'
                                    }`}
                                >
                                    {cms.navbar.visible ? 'Barra Visible' : 'Barra Oculta'}
                                </button>
                                <button
                                    type="button"
                                    onClick={() =>
                                        setCms(p => ({
                                            ...p,
                                            navbar: {
                                                ...p.navbar,
                                                mostrar_floating_cta: !p.navbar.mostrar_floating_cta
                                            }
                                        }))
                                    }
                                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                                        cms.navbar.mostrar_floating_cta
                                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                            : 'bg-stone-200 text-stone-600'
                                    }`}
                                >
                                    {cms.navbar.mostrar_floating_cta
                                        ? 'Botón Flotante Activo'
                                        : 'Botón Flotante Desactivado'}
                                </button>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                                <label className={labelCls}>Texto Botón Barra Superior</label>
                                <input
                                    type="text"
                                    value={cms.navbar.texto_boton}
                                    onChange={e =>
                                        setCms(p => ({
                                            ...p,
                                            navbar: { ...p.navbar, texto_boton: e.target.value }
                                        }))
                                    }
                                    placeholder="Reservar Turno"
                                    className={inputCls}
                                />
                            </div>
                            <div>
                                <label className={labelCls}>
                                    Texto Botón Flotante (En celulares)
                                </label>
                                <input
                                    type="text"
                                    value={cms.navbar.texto_floating_cta}
                                    onChange={e =>
                                        setCms(p => ({
                                            ...p,
                                            navbar: {
                                                ...p.navbar,
                                                texto_floating_cta: e.target.value
                                            }
                                        }))
                                    }
                                    placeholder="Agendar Cita Rápida"
                                    className={inputCls}
                                />
                            </div>
                        </div>

                        <div className="pt-4 border-t border-stone-100 space-y-4">
                            <div className="flex items-center justify-between">
                                <h4 className="text-sm font-black text-stone-900 uppercase tracking-wider">
                                    Pie de Página (Footer)
                                </h4>
                                <button
                                    type="button"
                                    onClick={() =>
                                        setCms(p => ({
                                            ...p,
                                            footer: { ...p.footer, visible: !p.footer.visible }
                                        }))
                                    }
                                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                                        cms.footer.visible
                                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                            : 'bg-rose-100 text-rose-800 border border-rose-300'
                                    }`}
                                >
                                    {cms.footer.visible ? 'Footer Visible' : 'Footer Oculto'}
                                </button>
                            </div>

                            {/* VISTA PREVIA EN VIVO DEL PIE DE PÁGINA */}
                            <div className="p-5 rounded-2xl bg-gradient-to-b from-[#FAF6F2] to-[#F3E9E2] border border-rose-200/80 space-y-3">
                                <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-rose-800">
                                    <Eye className="w-3.5 h-3.5 text-rose-600" />
                                    Vista Previa en Vivo: Pie de Página
                                </span>

                                <div className="p-6 rounded-2xl bg-white/80 border border-rose-200/60 text-center space-y-3 shadow-xs">
                                    <div className="w-8 h-8 rounded-full bg-rose-100 border border-rose-200 flex items-center justify-center text-rose-600 mx-auto">
                                        <Sparkles className="w-3.5 h-3.5" />
                                    </div>
                                    {cms.footer.mostrar_marca !== false &&
                                        (cms.footer.marca_titulo?.trim() ||
                                            cms.footer.marca_subtitulo?.trim()) && (
                                            <p className="font-editorial text-xl font-bold tracking-wider text-[#231C19]">
                                                {cms.footer.marca_titulo}{' '}
                                                {cms.footer.marca_subtitulo && (
                                                    <span className="font-sans font-light italic text-sm text-rose-600/90 tracking-normal">
                                                        {cms.footer.marca_subtitulo}
                                                    </span>
                                                )}
                                            </p>
                                        )}
                                    <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-medium text-stone-600">
                                        {cms.footer.mostrar_ubicacion !== false &&
                                            cms.footer.ubicacion?.trim() && (
                                                <span className="inline-flex items-center gap-1.5 bg-white px-3 py-1.5 rounded-full border border-rose-200/80 shadow-xs">
                                                    <MapPin className="w-3.5 h-3.5 text-rose-500" />
                                                    {cms.footer.ubicacion}
                                                </span>
                                            )}
                                        {parsearBloquesHorarioFooter(
                                            cms.footer,
                                            bloquesHorariosAuto && bloquesHorariosAuto.length > 0
                                                ? bloquesHorariosAuto
                                                : resumenHorariosAuto
                                        ).map((bloque, idx) => (
                                            <span
                                                key={idx}
                                                className="inline-flex items-center gap-1.5 bg-white px-3 py-1.5 rounded-2xl sm:rounded-full border border-rose-200/80 shadow-xs"
                                            >
                                                <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                                <span>{bloque}</span>
                                            </span>
                                        ))}
                                    </div>
                                    {cms.footer.derechos?.trim() && (
                                        <p className="text-xs text-stone-500 font-medium">
                                            {cms.footer.derechos}
                                        </p>
                                    )}
                                    {cms.footer.copyright?.trim() && (
                                        <p className="text-[11px] text-stone-400 font-light tracking-wide">
                                            {cms.footer.copyright}
                                        </p>
                                    )}
                                </div>
                            </div>

                            {/* CONTROLADOR DE DÍAS Y HORARIOS EN EL FOOTER */}
                            <div className="p-4 sm:p-5 rounded-2xl bg-amber-50/50 border border-amber-200/80 space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                        <h5 className="text-xs font-black text-stone-900 uppercase tracking-wider flex items-center gap-1.5">
                                            <Clock className="w-3.5 h-3.5 text-amber-600" />
                                            Días y Horarios Mostrados en el Footer
                                        </h5>
                                        <p className="text-[11px] text-stone-500 mt-0.5">
                                            Elegí si mostrar el resumen automático de tu agenda (
                                            <strong className="text-stone-700">{resumenHorariosAuto}</strong>)
                                            o escribir un texto personalizado, o bien ocultarlo.
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setCms(p => ({
                                                ...p,
                                                footer: {
                                                    ...p.footer,
                                                    mostrar_horarios: !(p.footer.mostrar_horarios ?? true)
                                                }
                                            }))
                                        }
                                        className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                                            cms.footer.mostrar_horarios !== false
                                                ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                                : 'bg-stone-100 text-stone-600 border-stone-200'
                                        }`}
                                    >
                                        {cms.footer.mostrar_horarios !== false
                                            ? '✓ Horario Visible'
                                            : 'Horario Oculto'}
                                    </button>
                                </div>

                                {cms.footer.mostrar_horarios !== false && (
                                    <div className="space-y-2.5">
                                        <div className="flex flex-wrap gap-2">
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setCms(p => ({
                                                        ...p,
                                                        footer: {
                                                            ...p.footer,
                                                            horarios_modo: 'auto'
                                                        }
                                                    }))
                                                }
                                                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                                                    cms.footer.horarios_modo !== 'personalizado'
                                                        ? 'bg-stone-900 text-white border-stone-900'
                                                        : 'bg-white text-stone-700 border-stone-200 hover:border-stone-400'
                                                }`}
                                            >
                                                Automático ({resumenHorariosAuto})
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setCms(p => {
                                                        const existentes =
                                                            p.footer.horarios_bloques &&
                                                            p.footer.horarios_bloques.length > 0
                                                                ? p.footer.horarios_bloques
                                                                : parsearBloquesHorarioFooter(
                                                                      {
                                                                          ...p.footer,
                                                                          horarios_modo: 'personalizado'
                                                                      },
                                                                      resumenHorariosAuto
                                                                  )
                                                        return {
                                                            ...p,
                                                            footer: {
                                                                ...p.footer,
                                                                horarios_modo: 'personalizado',
                                                                horarios_bloques:
                                                                    existentes.length > 0
                                                                        ? existentes
                                                                        : [resumenHorariosAuto]
                                                            }
                                                        }
                                                    })
                                                }
                                                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                                                    cms.footer.horarios_modo === 'personalizado'
                                                        ? 'bg-rose-600 text-white border-rose-600'
                                                        : 'bg-white text-stone-700 border-stone-200 hover:border-rose-300'
                                                }`}
                                            >
                                                Bloques Personalizados (Uno a la vez)
                                            </button>
                                        </div>

                                        {cms.footer.horarios_modo === 'personalizado' &&
                                            (() => {
                                                const bloques =
                                                    cms.footer.horarios_bloques &&
                                                    cms.footer.horarios_bloques.length > 0
                                                        ? cms.footer.horarios_bloques
                                                        : parsearBloquesHorarioFooter(
                                                              cms.footer,
                                                              resumenHorariosAuto
                                                          )

                                                const setBloques = (next: string[]) =>
                                                    setCms(p => ({
                                                        ...p,
                                                        footer: {
                                                            ...p.footer,
                                                            horarios_bloques: next,
                                                            horarios_texto: next
                                                                .map(b => b.trim())
                                                                .filter(Boolean)
                                                                .join(' | ')
                                                        }
                                                    }))

                                                return (
                                                    <div className="space-y-2">
                                                        {bloques.map((bloque, idx) => (
                                                            <div
                                                                key={idx}
                                                                className="flex items-center gap-2"
                                                            >
                                                                <span className="text-[11px] font-black text-amber-700 w-5 text-center shrink-0">
                                                                    {idx + 1}.
                                                                </span>
                                                                <input
                                                                    type="text"
                                                                    value={bloque}
                                                                    onChange={e => {
                                                                        const copy = [...bloques]
                                                                        copy[idx] = e.target.value
                                                                        setBloques(copy)
                                                                    }}
                                                                    placeholder="Ej: Lunes a Viernes • 16:00 a 20:30 hs"
                                                                    className={`${inputCls} flex-1`}
                                                                />
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        setBloques(
                                                                            bloques.filter(
                                                                                (_, i) => i !== idx
                                                                            )
                                                                        )
                                                                    }
                                                                    title="Quitar este bloque"
                                                                    className="px-2.5 py-2.5 rounded-xl bg-white hover:bg-red-50 border border-stone-200 text-stone-500 hover:text-red-600 cursor-pointer"
                                                                >
                                                                    <X className="w-3.5 h-3.5" />
                                                                </button>
                                                            </div>
                                                        ))}
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setBloques([...bloques, ''])
                                                            }
                                                            className="px-3.5 py-2 rounded-xl bg-white hover:bg-amber-50 border border-amber-300 text-amber-800 text-xs font-extrabold transition cursor-pointer"
                                                        >
                                                            + Agregar bloque de día / horario
                                                        </button>
                                                    </div>
                                                )
                                            })()}
                                    </div>
                                )}
                            </div>

                            {/* CONTROLADOR DE MARCA / FIRMA PRINCIPAL */}
                            <div className="p-4 sm:p-5 rounded-2xl bg-stone-50/70 border border-stone-200/80 space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <h5 className="text-xs font-black text-stone-900 uppercase tracking-wider">
                                        Título / Marca Principal del Footer
                                    </h5>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setCms(p => ({
                                                ...p,
                                                footer: {
                                                    ...p.footer,
                                                    mostrar_marca: !(p.footer.mostrar_marca ?? true)
                                                }
                                            }))
                                        }
                                        className={`px-3 py-1 rounded-xl text-xs font-bold border transition cursor-pointer ${
                                            cms.footer.mostrar_marca !== false
                                                ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                                : 'bg-stone-100 text-stone-600 border-stone-200'
                                        }`}
                                    >
                                        {cms.footer.mostrar_marca !== false
                                            ? '✓ Marca Visible'
                                            : 'Marca Oculta'}
                                    </button>
                                </div>
                                {cms.footer.mostrar_marca !== false && (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div>
                                            <label className={labelCls}>Nombre Principal</label>
                                            <input
                                                type="text"
                                                value={cms.footer.marca_titulo || ''}
                                                onChange={e =>
                                                    setCms(p => ({
                                                        ...p,
                                                        footer: {
                                                            ...p.footer,
                                                            marca_titulo: e.target.value
                                                        }
                                                    }))
                                                }
                                                placeholder="PINTADITAS NAILS"
                                                className={inputCls}
                                            />
                                        </div>
                                        <div>
                                            <label className={labelCls}>Firma / By...</label>
                                            <input
                                                type="text"
                                                value={cms.footer.marca_subtitulo || ''}
                                                onChange={e =>
                                                    setCms(p => ({
                                                        ...p,
                                                        footer: {
                                                            ...p.footer,
                                                            marca_subtitulo: e.target.value
                                                        }
                                                    }))
                                                }
                                                placeholder="by Mili Tripolone"
                                                className={inputCls}
                                            />
                                        </div>
                                    </div>
                                )}
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                <div>
                                    <div className="flex items-center justify-between mb-1.5">
                                        <label className="text-[11px] font-bold text-stone-700 uppercase tracking-wider">
                                            Dirección / Ubicación
                                        </label>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setCms(p => ({
                                                    ...p,
                                                    footer: {
                                                        ...p.footer,
                                                        mostrar_ubicacion: !(
                                                            p.footer.mostrar_ubicacion ?? true
                                                        )
                                                    }
                                                }))
                                            }
                                            className="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                                        >
                                            {cms.footer.mostrar_ubicacion !== false
                                                ? 'Ocultar'
                                                : 'Mostrar'}
                                        </button>
                                    </div>
                                    <div className="flex gap-1.5">
                                        <input
                                            type="text"
                                            value={cms.footer.ubicacion}
                                            onChange={e =>
                                                setCms(p => ({
                                                    ...p,
                                                    footer: { ...p.footer, ubicacion: e.target.value }
                                                }))
                                            }
                                            placeholder="Dejar vacío para quitar"
                                            className={inputCls}
                                        />
                                        {cms.footer.ubicacion && (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setCms(p => ({
                                                        ...p,
                                                        footer: { ...p.footer, ubicacion: '' }
                                                    }))
                                                }
                                                title="Eliminar texto"
                                                className="px-2.5 rounded-xl border border-stone-200 bg-white hover:bg-red-50 text-stone-500 hover:text-red-600 cursor-pointer"
                                            >
                                                <X className="w-3.5 h-3.5" />
                                            </button>
                                        )}
                                    </div>
                                    <span className="text-[10px] text-stone-400 mt-1 block">
                                        Si lo vaciás u ocultás, no se muestra en la página.
                                    </span>
                                </div>
                                <div>
                                    <label className={labelCls}>
                                        Subtítulo / Especialidad del Salón
                                    </label>
                                    <div className="flex gap-1.5">
                                        <input
                                            type="text"
                                            value={cms.footer.derechos}
                                            onChange={e =>
                                                setCms(p => ({
                                                    ...p,
                                                    footer: { ...p.footer, derechos: e.target.value }
                                                }))
                                            }
                                            placeholder="Dejar vacío para quitar"
                                            className={inputCls}
                                        />
                                        {cms.footer.derechos && (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setCms(p => ({
                                                        ...p,
                                                        footer: { ...p.footer, derechos: '' }
                                                    }))
                                                }
                                                title="Eliminar texto"
                                                className="px-2.5 rounded-xl border border-stone-200 bg-white hover:bg-red-50 text-stone-500 hover:text-red-600 cursor-pointer"
                                            >
                                                <X className="w-3.5 h-3.5" />
                                            </button>
                                        )}
                                    </div>
                                    <span className="text-[10px] text-stone-400 mt-1 block">
                                        Dejar vacío para eliminar este texto del pie de página.
                                    </span>
                                </div>
                                <div>
                                    <label className={labelCls}>
                                        Copyright &amp; Derechos Reservados
                                    </label>
                                    <div className="flex gap-1.5">
                                        <input
                                            type="text"
                                            value={cms.footer.copyright || ''}
                                            onChange={e =>
                                                setCms(p => ({
                                                    ...p,
                                                    footer: { ...p.footer, copyright: e.target.value }
                                                }))
                                            }
                                            placeholder="Dejar vacío para quitar"
                                            className={inputCls}
                                        />
                                        {cms.footer.copyright && (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setCms(p => ({
                                                        ...p,
                                                        footer: { ...p.footer, copyright: '' }
                                                    }))
                                                }
                                                title="Eliminar texto"
                                                className="px-2.5 rounded-xl border border-stone-200 bg-white hover:bg-red-50 text-stone-500 hover:text-red-600 cursor-pointer"
                                            >
                                                <X className="w-3.5 h-3.5" />
                                            </button>
                                        )}
                                    </div>
                                    <span className="text-[10px] text-stone-400 mt-1 block">
                                        Dejar vacío para eliminar este texto del pie de página.
                                    </span>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Barra inferior de guardado y restauración */}
            <div className="bg-white/95 border border-stone-200/90 rounded-3xl p-4 sm:p-5 shadow-xs flex flex-wrap items-center justify-between gap-3">
                <button
                    type="button"
                    onClick={() => setConfirmRestaurarOpen(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold text-stone-600 hover:text-stone-900 bg-stone-50 hover:bg-stone-100 border border-stone-200 transition cursor-pointer"
                >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Restaurar textos por defecto de esta sección
                </button>
                <button
                    type="button"
                    disabled={guardandoCMS}
                    onClick={() => persistirCMS(cms)}
                    className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider text-white bg-gradient-to-r from-rose-500 via-pink-500 to-amber-500 hover:from-rose-600 hover:to-amber-600 shadow-md shadow-rose-500/20 transition-all hover:scale-[1.02] active:scale-[0.98] disabled:opacity-50 cursor-pointer"
                >
                    <Save className="w-4 h-4" />
                    {guardandoCMS ? 'Publicando en vivo...' : 'Guardar y Publicar en Vivo'}
                </button>
            </div>

            <ConfirmBottomSheetModal
                isOpen={confirmRestaurarOpen}
                onClose={() => setConfirmRestaurarOpen(false)}
                onConfirm={restaurarSubSeccion}
                title="¿Restaurar textos originales de esta sección?"
                description="Se reemplazarán los textos de la sub-pestaña actual por los valores predeterminados. Recordá tocar Guardar y Publicar en Vivo si deseás confirmar el cambio en la web."
                confirmLabel="Sí, Restaurar"
                cancelLabel="Cancelar"
                variant="warning"
            />
        </div>
    )
}
