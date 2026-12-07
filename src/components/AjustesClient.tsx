'use client'

import React, { useRef, useState, useEffect } from 'react'
import {
    Settings,
    Sparkles,
    LayoutTemplate,
    Layers,
    CheckCircle2,
    AlertTriangle,
    ExternalLink,
    MessageCircle
} from 'lucide-react'
import { toast } from 'sonner'
import { useRouter } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import {
    updateConfig,
    addServicio,
    deleteServicio,
    editServicio,
    ajustarPreciosMasivoAction,
    guardarCMSContenido,
    guardarPlantillasWhatsAppAction
} from '@/app/admin/dashboard/ajustes/actions'
import { notificarCambioEnTiempoReal } from '@/app/providers'
import { optimizeImageIfNeeded } from '@/lib/video-processor'
import {
    CMSContenido,
    DEFAULT_CMS_CONTENIDO,
    mergeCMSContenido,
    SeccionPersonalizada
} from '@/lib/cms-types'
import {
    PlantillasWhatsAppMap,
    mergePlantillasWhatsApp
} from '@/lib/whatsapp-templates'
import { HorarioSemanal, mergeHorarioSemanal, resumirDiasYHorarios } from '@/lib/utils'

// Componentes modulares de Ajustes
import TabNegocio from '@/components/admin/ajustes/TabNegocio'
import TabServicios, { Servicio } from '@/components/admin/ajustes/TabServicios'
import TabCMSVisual from '@/components/admin/ajustes/TabCMSVisual'
import TabSeccionesCustom from '@/components/admin/ajustes/TabSeccionesCustom'
import TabMensajesWpp from '@/components/admin/ajustes/TabMensajesWpp'
import { ConfirmBottomSheetModal } from '@/components/ui/BottomSheetModal'

interface Config {
    intervalo_minutos: number
    hora_inicio: string
    hora_fin: string
    nombre_negocio?: string
    whatsapp_numero?: string
    pagos_habilitados?: boolean
    minutos_autoconfirmacion?: number
    meses_visibles_cliente?: number
    horario_semanal?: HorarioSemanal
    cms?: CMSContenido
    plantillas_whatsapp?: PlantillasWhatsAppMap
}

export default function AjustesClient({
    config,
    servicios
}: {
    config: Config
    servicios: Servicio[]
}) {
    const router = useRouter()
    const queryClient = useQueryClient()

    const [tabActiva, setTabActiva] = useState<
        'general' | 'servicios' | 'contenido' | 'secciones' | 'mensajes'
    >('general')

    // 1. Estado de Ajustes de Negocio
    const [nombreNegocio, setNombreNegocio] = useState(
        config?.nombre_negocio || 'Pintaditas Nails'
    )
    const [whatsappNumero, setWhatsappNumero] = useState(
        config?.whatsapp_numero || '5493813013850'
    )
    const [intervaloMinutos, setIntervaloMinutos] = useState<number>(
        Number(config?.intervalo_minutos) || 90
    )
    const [horaInicio, setHoraInicio] = useState(config?.hora_inicio || '08:30')
    const [horaFin, setHoraFin] = useState(config?.hora_fin || '20:00')
    const [mesesVisibles, setMesesVisibles] = useState<number>(
        Number(config?.meses_visibles_cliente) || 3
    )
    const [minutosAuto, setMinutosAuto] = useState<number>(
        config?.minutos_autoconfirmacion ?? 10
    )
    const [pagosHabilitados, setPagosHabilitados] = useState<boolean>(
        !!config?.pagos_habilitados
    )
    const [horarioSemanal, setHorarioSemanal] = useState<HorarioSemanal>(() =>
        mergeHorarioSemanal(config?.horario_semanal)
    )
    const [guardandoConfig, setGuardandoConfig] = useState(false)
    const [ultimoGuardado, setUltimoGuardado] = useState<string | null>(null)

    // 2. Estado de Catálogo de Servicios
    const [listaServicios, setListaServicios] = useState<Servicio[]>(servicios || [])
    const [isModalOpen, setIsModalOpen] = useState(false)
    const [editingService, setEditingService] = useState<Servicio | null>(null)
    const formRef = useRef<HTMLFormElement>(null)

    // 3. Estado de Personalización Visual CMS
    // IMPORTANTE: No sobrescribir `cms` ni los inputs del formulario en un useEffect([config])
    // ante refrescos en segundo plano del servidor, para que los textos que el administrador
    // está escribiendo nunca se borren ni se reinicien solos antes de guardar.
    const [cms, setCms] = useState<CMSContenido>(() =>
        mergeCMSContenido(config?.cms || DEFAULT_CMS_CONTENIDO)
    )
    const [guardandoCMS, setGuardandoCMS] = useState(false)
    const [subiendoArchivo, setSubiendoArchivo] = useState(false)
    const [seccionIdAEliminar, setSeccionIdAEliminar] = useState<string | null>(null)

    // 4. Estado de Plantillas WhatsApp
    const [plantillasWpp, setPlantillasWpp] = useState<PlantillasWhatsAppMap>(() =>
        mergePlantillasWhatsApp(config?.plantillas_whatsapp)
    )
    const [guardandoWpp, setGuardandoWpp] = useState(false)
    const [savedWppSnap, setSavedWppSnap] = useState(() =>
        JSON.stringify(mergePlantillasWhatsApp(config?.plantillas_whatsapp))
    )

    // Snapshots para detectar cambios sin guardar
    const [savedNegocioSnap, setSavedNegocioSnap] = useState(() =>
        JSON.stringify({
            nombreNegocio: config?.nombre_negocio || 'Pintaditas Nails',
            whatsappNumero: config?.whatsapp_numero || '5493813013850',
            intervaloMinutos: Number(config?.intervalo_minutos) || 90,
            horaInicio: config?.hora_inicio || '08:30',
            horaFin: config?.hora_fin || '20:00',
            mesesVisibles: Number(config?.meses_visibles_cliente) || 3,
            minutosAuto: config?.minutos_autoconfirmacion ?? 10,
            pagosHabilitados: !!config?.pagos_habilitados,
            horarioSemanal: mergeHorarioSemanal(config?.horario_semanal)
        })
    )
    const [savedCmsSnap, setSavedCmsSnap] = useState(() =>
        JSON.stringify(mergeCMSContenido(config?.cms || DEFAULT_CMS_CONTENIDO))
    )

    const currentNegocioSnap = JSON.stringify({
        nombreNegocio,
        whatsappNumero,
        intervaloMinutos,
        horaInicio,
        horaFin,
        mesesVisibles,
        minutosAuto,
        pagosHabilitados,
        horarioSemanal
    })
    const hayCambiosNegocio = currentNegocioSnap !== savedNegocioSnap
    const hayCambiosCms = JSON.stringify(cms) !== savedCmsSnap
    const hayCambiosWpp = JSON.stringify(plantillasWpp) !== savedWppSnap
    const hayCambiosSinGuardar = hayCambiosNegocio || hayCambiosCms || hayCambiosWpp

    // Advertir al usuario si intenta cerrar o recargar la página con cambios sin guardar
    useEffect(() => {
        if (!hayCambiosSinGuardar) return
        const handleBeforeUnload = (e: BeforeUnloadEvent) => {
            e.preventDefault()
            e.returnValue = ''
        }
        window.addEventListener('beforeunload', handleBeforeUnload)
        return () => window.removeEventListener('beforeunload', handleBeforeUnload)
    }, [hayCambiosSinGuardar])

    const handleGuardarPlantillasWpp = async (nuevas: PlantillasWhatsAppMap) => {
        setGuardandoWpp(true)
        const toastId = toast.loading('Guardando mensajes de WhatsApp...')
        try {
            const res = await guardarPlantillasWhatsAppAction(nuevas)
            if (res?.error) {
                toast.error(res.error, { id: toastId })
            } else {
                const finalMap = res.plantillas || nuevas
                setPlantillasWpp(finalMap)
                setSavedWppSnap(JSON.stringify(finalMap))
                await marcarSincronizado()
                toast.success('¡Mensajes de WhatsApp actualizados en todo el sistema! ✓', {
                    id: toastId
                })
            }
        } catch {
            toast.error('No se pudieron guardar las plantillas de WhatsApp', { id: toastId })
        } finally {
            setGuardandoWpp(false)
        }
    }

    useEffect(() => {
        if (Array.isArray(servicios)) {
            setListaServicios(servicios)
        }
    }, [servicios])

    const marcarSincronizado = async () => {
        const ahora = new Date().toLocaleTimeString('es-AR', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit'
        })
        setUltimoGuardado(ahora)
        await queryClient.invalidateQueries()
        notificarCambioEnTiempoReal('all')
        router.refresh()
    }

    const ejecutarGuardadoConfig = async () => {
        const wp = whatsappNumero.trim()
        if (!/^\d{10,15}$/.test(wp)) {
            toast.error('WhatsApp inválido. Ingresá entre 10 y 15 dígitos sin + ni espacios.')
            return
        }

        if (!nombreNegocio || nombreNegocio.trim().length < 2) {
            toast.error('El nombre del negocio debe tener al menos 2 caracteres.')
            return
        }

        if (horaInicio >= horaFin) {
            toast.error('La Hora de Fin debe ser posterior a la Hora de Inicio.')
            return
        }

        if (isNaN(intervaloMinutos) || intervaloMinutos < 15) {
            toast.error('El intervalo debe ser de al menos 15 minutos.')
            return
        }

        const fd = new FormData()
        fd.set('nombre_negocio', nombreNegocio.trim())
        fd.set('whatsapp_numero', wp)
        fd.set('intervalo_minutos', String(intervaloMinutos))
        fd.set('hora_inicio', horaInicio)
        fd.set('hora_fin', horaFin)
        fd.set('meses_visibles_cliente', String(mesesVisibles))
        fd.set('minutos_autoconfirmacion', String(minutosAuto))
        fd.set('horario_semanal', JSON.stringify(horarioSemanal))
        if (pagosHabilitados) {
            fd.set('pagos_habilitados', 'on')
        }

        setGuardandoConfig(true)
        const toastId = toast.loading('Guardando ajustes en tiempo real...')
        try {
            const res = await updateConfig(fd)
            if (res?.config) {
                setNombreNegocio(res.config.nombre_negocio)
                setWhatsappNumero(res.config.whatsapp_numero)
                setIntervaloMinutos(res.config.intervalo_minutos)
                setHoraInicio(res.config.hora_inicio)
                setHoraFin(res.config.hora_fin)
                setMesesVisibles(res.config.meses_visibles_cliente)
                setMinutosAuto(res.config.minutos_autoconfirmacion)
                setPagosHabilitados(res.config.pagos_habilitados)
                if (res.config.horario_semanal) {
                    setHorarioSemanal(mergeHorarioSemanal(res.config.horario_semanal))
                }
                setSavedNegocioSnap(
                    JSON.stringify({
                        nombreNegocio: res.config.nombre_negocio,
                        whatsappNumero: res.config.whatsapp_numero,
                        intervaloMinutos: res.config.intervalo_minutos,
                        horaInicio: res.config.hora_inicio,
                        horaFin: res.config.hora_fin,
                        mesesVisibles: res.config.meses_visibles_cliente,
                        minutosAuto: res.config.minutos_autoconfirmacion,
                        pagosHabilitados: res.config.pagos_habilitados,
                        horarioSemanal: mergeHorarioSemanal(res.config.horario_semanal)
                    })
                )
            }
            await marcarSincronizado()
            toast.success(
                `¡Ajustes guardados! Nombre activo: "${nombreNegocio.trim()}"`,
                { id: toastId }
            )
        } catch (err: any) {
            toast.error(err.message || 'Error al guardar los ajustes', { id: toastId })
        } finally {
            setGuardandoConfig(false)
        }
    }

    const handleSaveConfig = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault()
        await ejecutarGuardadoConfig()
    }

    const persistirCMS = async (
        nuevoCms: CMSContenido,
        mensajeExito = 'Página web actualizada en tiempo real'
    ) => {
        setCms(nuevoCms)
        setGuardandoCMS(true)
        const toastId = toast.loading('Publicando cambios en la página del cliente...')
        try {
            const res = await guardarCMSContenido(nuevoCms)
            if (res?.cms) {
                setCms(res.cms)
                setSavedCmsSnap(JSON.stringify(res.cms))
            } else {
                setSavedCmsSnap(JSON.stringify(nuevoCms))
            }
            await marcarSincronizado()
            toast.success(mensajeExito, { id: toastId })
        } catch (err: any) {
            toast.error(err.message || 'No se pudo guardar el contenido', { id: toastId })
        } finally {
            setGuardandoCMS(false)
        }
    }

    const subirArchivoMultimedia = async (
        file: File,
        onUrlReady: (url: string) => void
    ) => {
        if (subiendoArchivo) return
        if (file.size > 25 * 1024 * 1024) {
            toast.error('El archivo supera el tamaño máximo permitido (25 MB).')
            return
        }
        const okMime =
            file.type.startsWith('image/') ||
            file.type.startsWith('video/') ||
            /\.(jpg|jpeg|png|webp|gif|mp4|webm|mov)$/i.test(file.name)
        if (!okMime) {
            toast.error('Formato no permitido. Usá JPG, PNG, WebP, GIF, MP4, WebM o MOV.')
            return
        }
        setSubiendoArchivo(true)
        const toastId = toast.loading('Optimizando y subiendo archivo multimedia...')
        try {
            const archivoFinal = file.type.startsWith('image/')
                ? await optimizeImageIfNeeded(file, 1920, 0.86)
                : file

            const mimeClean = (archivoFinal.type || file.type || '')
                .split(';')[0]
                .toLowerCase()
                .trim()
            const DIRECT_THRESHOLD = 3.8 * 1024 * 1024

            if (archivoFinal.size > DIRECT_THRESHOLD) {
                const signRes = await fetch('/api/admin/upload/sign', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        fileName: archivoFinal.name,
                        contentType: mimeClean || 'video/mp4',
                        size: archivoFinal.size,
                        scope: 'cms'
                    })
                })
                const signData = await signRes.json().catch(() => ({}))
                if (!signRes.ok || !signData?.signedUrl || !signData?.publicUrl) {
                    throw new Error(
                        signData?.error || `No se pudo preparar la subida (HTTP ${signRes.status})`
                    )
                }

                const putRes = await fetch(signData.signedUrl, {
                    method: 'PUT',
                    headers: {
                        'Content-Type': signData.contentType || mimeClean || 'video/mp4',
                        'x-upsert': 'false'
                    },
                    body: archivoFinal
                })
                if (!putRes.ok) {
                    throw new Error(`Error al subir el archivo a Storage (HTTP ${putRes.status})`)
                }

                await fetch('/api/admin/upload/sign', { method: 'PUT' }).catch(() => {})
                onUrlReady(signData.publicUrl)
            } else {
                const fd = new FormData()
                fd.set('file', archivoFinal)
                fd.set('scope', 'cms')
                const res = await fetch('/api/admin/upload', {
                    method: 'POST',
                    body: fd
                })
                const data = await res.json().catch(() => ({}))
                if (!res.ok || !data?.url) {
                    throw new Error(data?.error || `Error al subir archivo (HTTP ${res.status})`)
                }
                onUrlReady(data.url)
            }

            toast.success('Archivo subido correctamente. Recordá tocar Guardar Cambios.', {
                id: toastId
            })
        } catch (err: any) {
            toast.error(err?.message || 'No se pudo subir el archivo', { id: toastId })
        } finally {
            setSubiendoArchivo(false)
        }
    }

    const handleSaveService = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault()
        const formData = new FormData(e.currentTarget)
        const nServicio = (formData.get('nombre') as string)?.trim()
        const precioServicio = Number(formData.get('precio'))
        const categoria = formData.get('categoria') as string

        if (!nServicio || nServicio.length < 3) {
            toast.error('Nombre inválido (mínimo 3 caracteres)')
            return
        }
        if (!categoria) {
            toast.error('Categoría requerida')
            return
        }
        if (isNaN(precioServicio) || precioServicio <= 0) {
            toast.error('El precio debe ser mayor a $0')
            return
        }

        const toastId = toast.loading(
            editingService ? 'Guardando cambios del servicio...' : 'Añadiendo nuevo servicio...'
        )
        try {
            if (editingService) {
                const res = await editServicio(editingService.id, formData)
                if (res?.servicio) {
                    setListaServicios(prev =>
                        prev.map(item =>
                            item.id === editingService.id ? (res.servicio as Servicio) : item
                        )
                    )
                }
                toast.success('Servicio actualizado con éxito', { id: toastId })
            } else {
                const res = await addServicio(formData)
                if (res?.servicio) {
                    setListaServicios(prev => [...prev, res.servicio as Servicio])
                }
                toast.success('Nuevo servicio agregado al catálogo', { id: toastId })
            }
            setIsModalOpen(false)
            setEditingService(null)
            formRef.current?.reset()
            await marcarSincronizado()
        } catch (err: any) {
            toast.error(err.message || 'Error guardando el servicio', { id: toastId })
        }
    }

    const handleDeleteService = async (id: number) => {
        const toastId = toast.loading('Eliminando servicio...')
        try {
            await deleteServicio(id)
            setListaServicios(prev => prev.filter(item => item.id !== id))
            await marcarSincronizado()
            toast.success('Servicio eliminado de la lista', { id: toastId })
        } catch {
            toast.error('No se pudo eliminar el servicio', { id: toastId })
        }
    }

    const handleBulkPriceUpdate = async (input: {
        porcentaje: number
        categoria: string
        redondeo: number
    }): Promise<boolean> => {
        const toastId = toast.loading('Aplicando ajuste masivo de tarifas...')
        try {
            const res = await ajustarPreciosMasivoAction(input)
            if (res.error) {
                toast.error(res.error, { id: toastId })
                return false
            }
            if (Array.isArray(res.servicios)) {
                setListaServicios(res.servicios as Servicio[])
            }
            await marcarSincronizado()
            toast.success(
                `¡Tarifas actualizadas! Se modificaron ${res.actualizados} servicio(s) ✓`,
                { id: toastId }
            )
            return true
        } catch {
            toast.error('Error al actualizar precios masivamente', { id: toastId })
            return false
        }
    }

    const agregarSeccionPersonalizada = () => {
        const nueva: SeccionPersonalizada = {
            id: `sec_${Date.now()}`,
            visible: true,
            posicion: 'antes_servicios',
            estilo_fondo: 'perla_editorial',
            animacion: 'fade_up',
            icono_animado: 'sparkles',
            badge: 'Novedad Exclusiva',
            titulo: 'Nueva Experiencia',
            titulo_resaltado: 'Especial para Vos',
            descripcion:
                'Describí acá tu promoción, lanzamiento, video demostrativo o aviso especial para tus clientas.',
            media_tipo: 'ninguno',
            media_url: '',
            boton_texto: 'Reservar Ahora',
            boton_link: '#reserva',
            items: [
                {
                    id: `it_${Date.now()}_1`,
                    icono: '💅',
                    titulo: 'Beneficio Destacado',
                    descripcion: 'Detalle del beneficio o característica.'
                }
            ]
        }
        setCms(prev => ({
            ...prev,
            secciones_personalizadas: [...prev.secciones_personalizadas, nueva]
        }))
        toast.info(
            'Nueva sección agregada en borrador. Editala y tocá "Guardar Cambios" para publicarla en vivo.'
        )
    }

    const actualizarSeccionPersonalizada = (
        id: string,
        cambios: Partial<SeccionPersonalizada>
    ) => {
        setCms(prev => ({
            ...prev,
            secciones_personalizadas: prev.secciones_personalizadas.map(s =>
                s.id === id ? { ...s, ...cambios } : s
            )
        }))
    }

    const eliminarSeccionPersonalizada = (id: string) => {
        setSeccionIdAEliminar(id)
    }

    const confirmarEliminarSeccion = () => {
        if (!seccionIdAEliminar) return
        const id = seccionIdAEliminar
        setSeccionIdAEliminar(null)
        const nuevoCms = {
            ...cms,
            secciones_personalizadas: cms.secciones_personalizadas.filter(s => s.id !== id)
        }
        persistirCMS(nuevoCms, 'Sección eliminada de la página')
    }

    return (
        <div className="w-full relative space-y-6">
            {/* Barra de Pestañas Principal de Ajustes */}
            <div className="bg-white/95 backdrop-blur-md rounded-3xl border border-stone-200/90 p-2 sm:p-2.5 flex flex-wrap items-center justify-between gap-3 shadow-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                    <button
                        type="button"
                        onClick={() => setTabActiva('general')}
                        className={`px-4 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all ${
                            tabActiva === 'general'
                                ? 'bg-gradient-to-r from-rose-500 via-pink-500 to-amber-500 text-white shadow-md shadow-rose-500/20'
                                : 'text-stone-600 hover:text-stone-900 hover:bg-stone-100/80'
                        }`}
                    >
                        <Settings className="w-4 h-4" />
                        1. Negocio & Horarios
                        {hayCambiosNegocio && (
                            <span
                                title="Hay cambios sin guardar en esta pestaña"
                                className="w-2 h-2 rounded-full bg-amber-400 ring-2 ring-white/80"
                            />
                        )}
                    </button>

                    <button
                        type="button"
                        onClick={() => setTabActiva('servicios')}
                        className={`px-4 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all ${
                            tabActiva === 'servicios'
                                ? 'bg-gradient-to-r from-rose-500 via-pink-500 to-amber-500 text-white shadow-md shadow-rose-500/20'
                                : 'text-stone-600 hover:text-stone-900 hover:bg-stone-100/80'
                        }`}
                    >
                        <Sparkles className="w-4 h-4" />
                        2. Servicios & Tarifas ({listaServicios.length})
                    </button>

                    <button
                        type="button"
                        onClick={() => setTabActiva('contenido')}
                        className={`px-4 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all ${
                            tabActiva === 'contenido'
                                ? 'bg-gradient-to-r from-rose-500 via-pink-500 to-amber-500 text-white shadow-md shadow-rose-500/20'
                                : 'text-stone-600 hover:text-stone-900 hover:bg-stone-100/80'
                        }`}
                    >
                        <LayoutTemplate className="w-4 h-4" />
                        3. Textos & Diseño Web
                        {hayCambiosCms && (
                            <span
                                title="Hay cambios sin guardar en el diseño o secciones"
                                className="w-2 h-2 rounded-full bg-amber-400 ring-2 ring-white/80"
                            />
                        )}
                    </button>

                    <button
                        type="button"
                        onClick={() => setTabActiva('secciones')}
                        className={`px-4 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer ${
                            tabActiva === 'secciones'
                                ? 'bg-gradient-to-r from-rose-500 via-pink-500 to-amber-500 text-white shadow-md shadow-rose-500/20'
                                : 'text-stone-600 hover:text-stone-900 hover:bg-stone-100/80'
                        }`}
                    >
                        <Layers className="w-4 h-4" />
                        4. Nuevas Secciones ({cms.secciones_personalizadas.length})
                    </button>

                    <button
                        type="button"
                        onClick={() => setTabActiva('mensajes')}
                        className={`px-4 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer ${
                            tabActiva === 'mensajes'
                                ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-md shadow-emerald-500/20'
                                : 'text-stone-600 hover:text-stone-900 hover:bg-stone-100/80'
                        }`}
                    >
                        <MessageCircle className="w-4 h-4" />
                        5. Mensajes WhatsApp
                        {hayCambiosWpp && (
                            <span
                                title="Hay cambios sin guardar en Mensajes WhatsApp"
                                className="w-2 h-2 rounded-full bg-amber-400 ring-2 ring-white/80"
                            />
                        )}
                    </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {hayCambiosSinGuardar ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-800 bg-amber-50 border border-amber-300 px-3 py-1.5 rounded-full animate-pulse">
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                            Cambios sin guardar
                        </span>
                    ) : ultimoGuardado ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-full">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Sincronizado ({ultimoGuardado})
                        </span>
                    ) : null}

                    <a
                        href="/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-700 bg-stone-50 hover:bg-stone-100 border border-stone-200 px-3 py-1.5 rounded-full transition"
                    >
                        <ExternalLink className="w-3.5 h-3.5 text-stone-500" />
                        Ver Web
                    </a>
                </div>
            </div>

            {/* PESTAÑA 1: Negocio y Horarios */}
            {tabActiva === 'general' && (
                <TabNegocio
                    nombreNegocio={nombreNegocio}
                    setNombreNegocio={setNombreNegocio}
                    whatsappNumero={whatsappNumero}
                    setWhatsappNumero={setWhatsappNumero}
                    intervaloMinutos={intervaloMinutos}
                    setIntervaloMinutos={setIntervaloMinutos}
                    horaInicio={horaInicio}
                    setHoraInicio={setHoraInicio}
                    horaFin={horaFin}
                    setHoraFin={setHoraFin}
                    mesesVisibles={mesesVisibles}
                    setMesesVisibles={setMesesVisibles}
                    minutosAuto={minutosAuto}
                    setMinutosAuto={setMinutosAuto}
                    pagosHabilitados={pagosHabilitados}
                    setPagosHabilitados={setPagosHabilitados}
                    horarioSemanal={horarioSemanal}
                    setHorarioSemanal={setHorarioSemanal}
                    guardandoConfig={guardandoConfig}
                    handleSaveConfig={handleSaveConfig}
                    onConfirmSaveConfig={ejecutarGuardadoConfig}
                />
            )}

            {/* PESTAÑA 2: Servicios y Tarifas */}
            {tabActiva === 'servicios' && (
                <TabServicios
                    servicios={listaServicios}
                    onSaveService={handleSaveService}
                    onDeleteService={handleDeleteService}
                    onBulkPriceUpdate={handleBulkPriceUpdate}
                    editingService={editingService}
                    setEditingService={setEditingService}
                    isModalOpen={isModalOpen}
                    setIsModalOpen={setIsModalOpen}
                    formRef={formRef}
                />
            )}

            {/* PESTAÑA 3: Personalización Visual CMS */}
            {tabActiva === 'contenido' && (() => {
                const { diasTexto, horarioTexto, bloques } = resumirDiasYHorarios(
                    horarioSemanal,
                    horaInicio,
                    horaFin
                )
                return (
                    <TabCMSVisual
                        cms={cms}
                        setCms={setCms}
                        subirArchivoMultimedia={subirArchivoMultimedia}
                        subiendoArchivo={subiendoArchivo}
                        guardandoCMS={guardandoCMS}
                        persistirCMS={persistirCMS}
                        nombreNegocio={nombreNegocio}
                        resumenHorariosAuto={
                            bloques.length > 1 ? bloques.join(' | ') : `${diasTexto} • ${horarioTexto}`
                        }
                        bloquesHorariosAuto={bloques}
                    />
                )
            })()}

            {/* PESTAÑA 4: Secciones Personalizadas */}
            {tabActiva === 'secciones' && (
                <TabSeccionesCustom
                    cms={cms}
                    setCms={setCms}
                    subirArchivoMultimedia={subirArchivoMultimedia}
                    subiendoArchivo={subiendoArchivo}
                    guardandoCMS={guardandoCMS}
                    persistirCMS={persistirCMS}
                    agregarSeccionPersonalizada={agregarSeccionPersonalizada}
                    actualizarSeccionPersonalizada={actualizarSeccionPersonalizada}
                    eliminarSeccionPersonalizada={eliminarSeccionPersonalizada}
                />
            )}

            {/* PESTAÑA 5: Centro de Mensajes WhatsApp */}
            {tabActiva === 'mensajes' && (
                <TabMensajesWpp
                    plantillas={plantillasWpp}
                    setPlantillas={setPlantillasWpp}
                    guardando={guardandoWpp}
                    onGuardar={handleGuardarPlantillasWpp}
                    nombreNegocio={nombreNegocio}
                    whatsappNumero={whatsappNumero}
                />
            )}

            <ConfirmBottomSheetModal
                isOpen={!!seccionIdAEliminar}
                onClose={() => setSeccionIdAEliminar(null)}
                onConfirm={confirmarEliminarSeccion}
                title="¿Eliminar esta sección de la web?"
                description="La sección personalizada se quitará inmediatamente de la página pública del salón."
                confirmLabel="Sí, Eliminar Sección"
                cancelLabel="Cancelar"
                variant="danger"
            />
        </div>
    )
}
