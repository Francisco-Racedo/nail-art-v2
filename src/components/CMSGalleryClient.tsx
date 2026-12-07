'use client'

import React, { useState, useEffect, useMemo } from 'react'
import {
    UploadCloud,
    Trash2,
    Play,
    Volume2,
    VolumeX,
    Eye,
    Sparkles,
    Film,
    Image as ImageIcon,
    Scissors,
    Copy,
    Check,
    CheckSquare,
    Square,
    ChevronLeft,
    ChevronRight,
    ChevronsLeft,
    ChevronsRight,
    ExternalLink
} from 'lucide-react'
import { toast } from 'sonner'
import { useRouter } from 'next/navigation'
import { optimizeImageIfNeeded, processVideoForUpload } from '@/lib/video-processor'
import { suscribirCambiosRealtime } from '@/lib/realtime'
import { formatearFechaHoraArg } from '@/lib/utils'
import BottomSheetModal, { ConfirmBottomSheetModal } from './ui/BottomSheetModal'

export interface MediaItem {
    name: string
    url: string
    isVideo: boolean
    created_at?: string
    size?: number
}

interface CMSGalleryClientProps {
    initialItems?: MediaItem[]
    initialPhotos?: { name: string; url: string }[]
}

const MAX_BYTES = 25 * 1024 * 1024 // 25 MB alineado con bucket Storage

function formatearPeso(bytes?: number): string {
    if (!bytes || bytes <= 0) return '—'
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export default function CMSGalleryClient({
    initialItems,
    initialPhotos
}: CMSGalleryClientProps) {
    const router = useRouter()
    const [uploading, setUploading] = useState(false)
    const [isDragging, setIsDragging] = useState(false)
    const [progressStatus, setProgressStatus] = useState<string>('')
    const [filter, setFilter] = useState<'todos' | 'fotos' | 'videos'>('todos')
    const [previewMedia, setPreviewMedia] = useState<MediaItem | null>(null)
    const [previewMuted, setPreviewMuted] = useState(false)
    const [copiedUrl, setCopiedUrl] = useState(false)

    // Eliminación individual y en lote
    const [fileToDelete, setFileToDelete] = useState<string | null>(null)
    const [deletingFile, setDeletingFile] = useState(false)
    const [modoSeleccion, setModoSeleccion] = useState(false)
    const [seleccionados, setSeleccionados] = useState<string[]>([])
    const [confirmBulkDelete, setConfirmBulkDelete] = useState(false)

    // Paginación
    const [paginaActual, setPaginaActual] = useState(1)
    const [porPagina, setPorPagina] = useState(20)

    // Suscripción en tiempo real ante cambios desde otro dispositivo/pestaña (con debounce)
    useEffect(() => {
        let timer: ReturnType<typeof setTimeout> | null = null
        const unsub = suscribirCambiosRealtime(evento => {
            if (evento.tipo === 'media_actualizado' || evento.tipo === 'all') {
                if (timer) clearTimeout(timer)
                timer = setTimeout(() => {
                    router.refresh()
                }, 400)
            }
        })
        return () => {
            if (timer) clearTimeout(timer)
            unsub()
        }
    }, [router])

    useEffect(() => {
        setPaginaActual(1)
    }, [filter, porPagina])

    // Normalizar items
    const items: MediaItem[] = useMemo(
        () =>
            initialItems ||
            (initialPhotos || []).map(p => ({
                name: p.name,
                url: p.url,
                isVideo: /\.(mp4|webm|mov|m4v|ogg)$/i.test(p.name)
            })),
        [initialItems, initialPhotos]
    )

    const photos = useMemo(() => items.filter(i => !i.isVideo), [items])
    const videos = useMemo(() => items.filter(i => i.isVideo), [items])

    const filteredItems = useMemo(
        () => (filter === 'fotos' ? photos : filter === 'videos' ? videos : items),
        [filter, photos, videos, items]
    )

    const totalPaginas = Math.max(1, Math.ceil(filteredItems.length / porPagina))
    const paginaSegura = Math.min(Math.max(1, paginaActual), totalPaginas)
    const indiceInicio = (paginaSegura - 1) * porPagina
    const indiceFin = Math.min(indiceInicio + porPagina, filteredItems.length)
    const visibleItems = useMemo(
        () => filteredItems.slice(indiceInicio, indiceFin),
        [filteredItems, indiceInicio, indiceFin]
    )

    const procesarArchivosSubida = async (files: File[]) => {
        if (!files || files.length === 0) return

        setUploading(true)
        const toastId = toast.loading(`Iniciando subida de ${files.length} archivo(s)...`)

        try {
            let successCount = 0

            for (let i = 0; i < files.length; i++) {
                const originalFile = files[i]
                const isVideo =
                    originalFile.type.startsWith('video/') ||
                    /\.(mp4|webm|mov)$/i.test(originalFile.name)
                const isImage =
                    originalFile.type.startsWith('image/') ||
                    /\.(jpg|jpeg|png|webp|gif)$/i.test(originalFile.name)

                if (!isVideo && !isImage) {
                    toast.error(
                        `Formato no soportado (${originalFile.name}). Usá JPG, PNG, WebP, GIF, MP4, WebM o MOV.`
                    )
                    continue
                }

                if (!isVideo && originalFile.size > MAX_BYTES) {
                    toast.error(
                        `La imagen "${originalFile.name}" supera los 25 MB permitidos.`
                    )
                    continue
                }

                setProgressStatus(
                    `Procesando ${i + 1}/${files.length}: ${originalFile.name}...`
                )

                let fileToUpload: File | Blob = originalFile
                let fileName = `${Date.now()}_${originalFile.name.replace(/[^a-zA-Z0-9.\-_]/g, '')}`

                if (isImage) {
                    setProgressStatus(`Optimizando imagen ${originalFile.name}...`)
                    const optimized = await optimizeImageIfNeeded(originalFile)
                    fileToUpload = optimized
                    fileName = `${Date.now()}_${optimized.name.replace(/[^a-zA-Z0-9.\-_]/g, '')}`
                } else if (isVideo) {
                    setProgressStatus(`Analizando video ${originalFile.name}...`)
                    const result = await processVideoForUpload(
                        originalFile,
                        msg => setProgressStatus(msg),
                        12
                    )
                    fileToUpload = result.file
                    fileName = `${Date.now()}_${result.fileName.replace(/[^a-zA-Z0-9.\-_]/g, '')}`

                    if (result.wasTrimmed) {
                        toast.info(
                            `El video "${originalFile.name}" superaba el límite y fue recortado automáticamente a ${result.finalDuration}s.`,
                            { duration: 5000 }
                        )
                    }
                }

                if (fileToUpload.size > MAX_BYTES) {
                    toast.error(
                        `El archivo "${originalFile.name}" supera los 25 MB incluso tras optimizarlo.`
                    )
                    continue
                }

                setProgressStatus(`Subiendo archivo ${i + 1} de ${files.length}...`)

                const mimeFinal = (
                    fileToUpload instanceof File
                        ? fileToUpload.type || originalFile.type
                        : fileToUpload.type ||
                          (fileName.toLowerCase().endsWith('.webm')
                              ? 'video/webm'
                              : originalFile.type || 'video/mp4')
                )
                    .split(';')[0]
                    .toLowerCase()
                    .trim()

                const blobAsFile =
                    fileToUpload instanceof File
                        ? fileToUpload
                        : new File([fileToUpload], fileName, { type: mimeFinal })

                // Archivos > 3.8 MB suben directo a Supabase vía Signed URL (evita límite 4.5 MB de Vercel)
                const DIRECT_UPLOAD_THRESHOLD = 3.8 * 1024 * 1024
                if (blobAsFile.size > DIRECT_UPLOAD_THRESHOLD) {
                    const signRes = await fetch('/api/admin/upload/sign', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            fileName,
                            contentType: mimeFinal,
                            size: blobAsFile.size
                        })
                    })
                    const signData = await signRes.json().catch(() => ({}))
                    if (!signRes.ok || !signData?.signedUrl) {
                        toast.error(
                            `Error al preparar subida de ${originalFile.name}: ${signData?.error || `HTTP ${signRes.status}`}`
                        )
                        continue
                    }

                    const putRes = await fetch(signData.signedUrl, {
                        method: 'PUT',
                        headers: {
                            'Content-Type': signData.contentType || mimeFinal,
                            'x-upsert': 'false'
                        },
                        body: blobAsFile
                    })
                    if (!putRes.ok) {
                        toast.error(
                            `Error al subir ${originalFile.name} a Storage (HTTP ${putRes.status}).`
                        )
                        continue
                    }

                    await fetch('/api/admin/upload/sign', { method: 'PUT' }).catch(() => {})
                    successCount++
                } else {
                    const fd = new FormData()
                    fd.set('file', blobAsFile)
                    fd.set('fileName', fileName)

                    const res = await fetch('/api/admin/upload', {
                        method: 'POST',
                        body: fd
                    })
                    const data = await res.json().catch(() => ({}))

                    if (!res.ok) {
                        console.error('Error subiendo archivo:', res.status, data.error)
                        toast.error(
                            `Error al subir ${originalFile.name}: ${data.error || `HTTP ${res.status}`}`
                        )
                    } else {
                        successCount++
                    }
                }
            }

            if (successCount > 0) {
                toast.success(`¡${successCount} archivo(s) publicado(s) con éxito!`, {
                    id: toastId
                })
                router.refresh()
            } else {
                toast.dismiss(toastId)
            }
        } catch (err: any) {
            toast.error(err?.message || 'Error general en la subida', { id: toastId })
        } finally {
            setUploading(false)
            setProgressStatus('')
        }
    }

    const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const fileList = e.target.files
        if (!fileList || fileList.length === 0) return
        const files = Array.from(fileList)
        e.target.value = ''
        await procesarArchivosSubida(files)
    }

    const handleDragOver = (e: React.DragEvent) => {
        e.preventDefault()
        e.stopPropagation()
        if (!uploading) setIsDragging(true)
    }

    const handleDragLeave = (e: React.DragEvent) => {
        e.preventDefault()
        e.stopPropagation()
        if (e.currentTarget.contains(e.relatedTarget as Node)) return
        setIsDragging(false)
    }

    const handleDrop = async (e: React.DragEvent) => {
        e.preventDefault()
        e.stopPropagation()
        setIsDragging(false)
        if (uploading) return
        const dropped = Array.from(e.dataTransfer.files || [])
        if (dropped.length > 0) {
            await procesarArchivosSubida(dropped)
        }
    }

    const toggleSeleccion = (fileName: string) => {
        setSeleccionados(prev =>
            prev.includes(fileName) ? prev.filter(n => n !== fileName) : [...prev, fileName]
        )
    }

    const executeDelete = async () => {
        if (!fileToDelete) return
        const fileName = fileToDelete
        setDeletingFile(true)
        const toastId = toast.loading('Eliminando archivo...')
        try {
            const res = await fetch('/api/admin/upload', {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ fileName })
            })
            const data = await res.json().catch(() => ({}))
            if (!res.ok) {
                throw new Error(data.error || 'No se pudo eliminar el archivo')
            }

            toast.success('Eliminado correctamente ✓', { id: toastId })
            if (previewMedia?.name === fileName) setPreviewMedia(null)
            setSeleccionados(prev => prev.filter(n => n !== fileName))
            router.refresh()
        } catch (err: any) {
            toast.error('No se pudo borrar: ' + (err?.message || 'Error desconocido'), {
                id: toastId
            })
        } finally {
            setDeletingFile(false)
            setFileToDelete(null)
        }
    }

    const executeBulkDelete = async () => {
        if (seleccionados.length === 0) return
        setDeletingFile(true)
        const toastId = toast.loading(`Eliminando ${seleccionados.length} archivo(s)...`)
        try {
            const res = await fetch('/api/admin/upload', {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ fileNames: seleccionados })
            })
            const data = await res.json().catch(() => ({}))
            if (!res.ok) {
                throw new Error(data?.error || 'No se pudieron eliminar los archivos')
            }
            toast.success(
                `Se eliminaron ${data.deletedCount || seleccionados.length} archivo(s) ✓`,
                { id: toastId }
            )
            if (previewMedia && seleccionados.includes(previewMedia.name)) {
                setPreviewMedia(null)
            }
            setSeleccionados([])
            setModoSeleccion(false)
            router.refresh()
        } catch (err: any) {
            toast.error(err?.message || 'Error al eliminar archivos', { id: toastId })
        } finally {
            setDeletingFile(false)
            setConfirmBulkDelete(false)
        }
    }

    const copiarEnlaceMedia = async (url: string) => {
        try {
            await navigator.clipboard.writeText(url)
            setCopiedUrl(true)
            toast.success('Enlace copiado al portapapeles ✓')
            setTimeout(() => setCopiedUrl(false), 2000)
        } catch {
            toast.error('No se pudo copiar el enlace')
        }
    }

    return (
        <div className="w-full">
            {/* Zona de Subida con Drag & Drop real */}
            <div className="bg-white/95 backdrop-blur-md rounded-[2.5rem] border border-rose-200/80 shadow-[0_15px_40px_-15px_rgba(244,63,94,0.12)] p-6 md:p-8 mb-8 transition-all">
                <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
                    <div>
                        <h3 className="font-bold text-stone-900 text-lg flex items-center gap-2">
                            <Sparkles className="w-5 h-5 text-rose-500" />
                            Subir Nuevos Trabajos al Sitio
                        </h3>
                        <p className="text-stone-500 text-xs sm:text-sm">
                            Podés subir fotos para el carrusel o videos estilo Reel en formato
                            vertical (máx. 25 MB por archivo).
                        </p>
                    </div>
                    <span className="text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-3 py-1 rounded-full">
                        ✨ Soporta Fotos y Videos
                    </span>
                </div>

                <label
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                    className={`cursor-pointer group relative flex flex-col items-center justify-center p-8 sm:p-10 border-2 border-dashed rounded-[2rem] transition-all duration-300 shadow-inner ${
                        isDragging
                            ? 'border-rose-500 bg-rose-50/90 scale-[1.01]'
                            : 'border-rose-300 hover:border-rose-500 bg-gradient-to-b from-rose-50/40 via-white to-amber-50/30 hover:from-rose-50/80 hover:to-rose-100/50'
                    }`}
                >
                    <div
                        className={`w-16 h-16 rounded-full shadow-md border border-rose-100 flex items-center justify-center mb-3 transition duration-300 ${
                            isDragging
                                ? 'bg-rose-500 text-white scale-110'
                                : 'bg-white text-rose-500 group-hover:scale-110 group-hover:bg-rose-500 group-hover:text-white'
                        }`}
                    >
                        <UploadCloud className="w-8 h-8" />
                    </div>

                    <span className="font-extrabold text-stone-800 text-base sm:text-lg text-center group-hover:text-rose-600 transition">
                        {uploading
                            ? 'Procesando y Subiendo...'
                            : isDragging
                              ? '¡Soltá aquí para subir los archivos!'
                              : 'Tocá o arrastrá para subir fotos o videos'}
                    </span>

                    <span className="text-xs text-stone-500 mt-1.5 font-medium text-center max-w-md">
                        {uploading ? (
                            <span className="text-rose-600 font-semibold animate-pulse">
                                {progressStatus || 'Optimizando archivo para la web...'}
                            </span>
                        ) : (
                            'JPG, PNG, WEBP, GIF (Carrusel) • MP4, WEBM, MOV (Reels). Si un video excede el límite permitido, el sistema lo recorta automáticamente a 12s.'
                        )}
                    </span>

                    <div className="mt-4 flex items-center gap-2 text-[11px] font-semibold text-rose-800 bg-rose-100/80 border border-rose-200 px-3.5 py-1 rounded-full shadow-sm">
                        <Scissors className="w-3.5 h-3.5 text-rose-600" />
                        <span>Ajuste y recorte inteligente automático incluido</span>
                    </div>

                    <input
                        id="media_upload_input"
                        name="media_upload_input"
                        type="file"
                        className="hidden"
                        accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime"
                        multiple
                        onChange={handleUpload}
                        disabled={uploading}
                    />
                </label>
            </div>

            {/* Barra de Filtros, Selección en Lote y Paginación */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6 px-1">
                <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1.5 bg-stone-100/80 p-1.5 rounded-2xl border border-stone-200/80 w-fit">
                        <button
                            type="button"
                            onClick={() => setFilter('todos')}
                            className={`px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                                filter === 'todos'
                                    ? 'bg-white text-stone-900 shadow-sm'
                                    : 'text-stone-500 hover:text-stone-800'
                            }`}
                        >
                            Todos ({items.length})
                        </button>
                        <button
                            type="button"
                            onClick={() => setFilter('fotos')}
                            className={`px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                                filter === 'fotos'
                                    ? 'bg-white text-stone-900 shadow-sm'
                                    : 'text-stone-500 hover:text-stone-800'
                            }`}
                        >
                            <ImageIcon className="w-3.5 h-3.5 text-amber-500" />
                            Fotos ({photos.length})
                        </button>
                        <button
                            type="button"
                            onClick={() => setFilter('videos')}
                            className={`px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                                filter === 'videos'
                                    ? 'bg-white text-purple-700 shadow-sm'
                                    : 'text-stone-500 hover:text-stone-800'
                            }`}
                        >
                            <Film className="w-3.5 h-3.5 text-purple-600" />
                            Reels ({videos.length})
                        </button>
                    </div>

                    {filteredItems.length > 0 && (
                        <button
                            type="button"
                            onClick={() => {
                                setModoSeleccion(prev => !prev)
                                setSeleccionados([])
                            }}
                            className={`px-3 py-2 rounded-xl text-xs font-bold border transition flex items-center gap-1.5 cursor-pointer ${
                                modoSeleccion
                                    ? 'bg-stone-900 text-white border-stone-900'
                                    : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50'
                            }`}
                        >
                            <CheckSquare className="w-3.5 h-3.5" />
                            <span>{modoSeleccion ? 'Cancelar selección' : 'Seleccionar'}</span>
                        </button>
                    )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {modoSeleccion && (
                        <>
                            <button
                                type="button"
                                onClick={() => {
                                    const todosPaginaMarcados =
                                        visibleItems.length > 0 &&
                                        visibleItems.every(i => seleccionados.includes(i.name))
                                    if (todosPaginaMarcados) {
                                        const visibleSet = new Set(visibleItems.map(i => i.name))
                                        setSeleccionados(prev =>
                                            prev.filter(n => !visibleSet.has(n))
                                        )
                                    } else {
                                        setSeleccionados(prev =>
                                            Array.from(
                                                new Set([
                                                    ...prev,
                                                    ...visibleItems.map(i => i.name)
                                                ])
                                            )
                                        )
                                    }
                                }}
                                className="px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold cursor-pointer"
                            >
                                {visibleItems.length > 0 &&
                                visibleItems.every(i => seleccionados.includes(i.name))
                                    ? 'Desmarcar página'
                                    : 'Marcar página'}
                            </button>
                            {seleccionados.length > 0 && (
                                <button
                                    type="button"
                                    onClick={() => setConfirmBulkDelete(true)}
                                    className="px-3.5 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
                                >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    Eliminar ({seleccionados.length})
                                </button>
                            )}
                        </>
                    )}

                    <select
                        value={porPagina}
                        onChange={e => setPorPagina(Number(e.target.value))}
                        className="bg-white border border-stone-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-stone-700 cursor-pointer"
                    >
                        <option value={10}>10 por pág.</option>
                        <option value={20}>20 por pág.</option>
                        <option value={30}>30 por pág.</option>
                        <option value={50}>50 por pág.</option>
                    </select>
                </div>
            </div>

            {/* Grilla de Medios Activos */}
            {filteredItems.length === 0 ? (
                <div className="bg-white/80 rounded-[2rem] border border-rose-100 p-12 text-center shadow-sm">
                    <div className="w-14 h-14 rounded-full bg-rose-50 text-rose-400 mx-auto flex items-center justify-center mb-3">
                        <ImageIcon className="w-7 h-7" />
                    </div>
                    <p className="text-stone-700 font-bold text-base">
                        No hay archivos en esta categoría.
                    </p>
                    <p className="text-stone-400 text-xs mt-1">
                        Subí fotos o videos desde el recuadro superior para lucirlos en tu página
                        web.
                    </p>
                </div>
            ) : (
                <>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                        {visibleItems.map((item, idx) => {
                            const isSelected = seleccionados.includes(item.name)

                            return (
                                <div
                                    key={item.name || idx}
                                    onClick={() => {
                                        if (modoSeleccion) toggleSeleccion(item.name)
                                    }}
                                    className={`group relative rounded-[1.75rem] overflow-hidden bg-white border shadow-md hover:shadow-xl transition-all duration-300 flex flex-col ${
                                        isSelected
                                            ? 'border-rose-500 ring-2 ring-rose-400/50'
                                            : 'border-rose-100'
                                    } ${modoSeleccion ? 'cursor-pointer' : ''}`}
                                    style={{ aspectRatio: item.isVideo ? '9/14' : '1/1' }}
                                >
                                    {item.isVideo ? (
                                        <div className="relative w-full h-full bg-black">
                                            <video
                                                src={item.url}
                                                className="w-full h-full object-cover"
                                                playsInline
                                                muted
                                                loop
                                                preload="metadata"
                                            />
                                            <div className="absolute top-2.5 left-2.5 z-10 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-purple-900/80 backdrop-blur-md text-white text-[10px] font-extrabold uppercase tracking-wider border border-purple-400/40 shadow-sm">
                                                <Film className="w-3 h-3 text-purple-300" /> REEL
                                            </div>

                                            {!modoSeleccion && (
                                                <button
                                                    type="button"
                                                    onClick={() => setPreviewMedia(item)}
                                                    className="absolute inset-0 m-auto w-12 h-12 rounded-full bg-white/90 hover:bg-white text-stone-900 shadow-xl flex items-center justify-center transform group-hover:scale-110 transition duration-300 cursor-pointer"
                                                    title="Reproducir Reel"
                                                >
                                                    <Play className="w-5 h-5 ml-0.5 fill-current text-rose-600" />
                                                </button>
                                            )}
                                        </div>
                                    ) : (
                                        <div
                                            className="relative w-full h-full bg-stone-100 cursor-pointer overflow-hidden"
                                            onClick={() => {
                                                if (!modoSeleccion) setPreviewMedia(item)
                                            }}
                                        >
                                            <img
                                                src={item.url}
                                                alt="Nail Art"
                                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                                                loading="lazy"
                                            />
                                            <div className="absolute top-2.5 left-2.5 z-10 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-stone-900/60 backdrop-blur-md text-white text-[10px] font-bold">
                                                <ImageIcon className="w-2.5 h-2.5 text-amber-300" />{' '}
                                                Foto
                                            </div>
                                            {!modoSeleccion && (
                                                <div className="absolute inset-0 bg-stone-900/20 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                                    <span className="p-2 rounded-full bg-white/90 text-stone-800 shadow-md">
                                                        <Eye className="w-4 h-4" />
                                                    </span>
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    {/* Peso en la esquina inferior izquierda */}
                                    {item.size ? (
                                        <span className="absolute bottom-2 left-2.5 z-10 px-2 py-0.5 rounded-full bg-black/55 backdrop-blur-sm text-white text-[10px] font-bold">
                                            {formatearPeso(item.size)}
                                        </span>
                                    ) : null}

                                    {/* Checkbox en modo selección o botón Eliminar */}
                                    {modoSeleccion ? (
                                        <button
                                            type="button"
                                            onClick={e => {
                                                e.stopPropagation()
                                                toggleSeleccion(item.name)
                                            }}
                                            className={`absolute top-2.5 right-2.5 z-20 w-8 h-8 rounded-full flex items-center justify-center shadow-lg transition cursor-pointer ${
                                                isSelected
                                                    ? 'bg-rose-600 text-white'
                                                    : 'bg-white/90 text-stone-700'
                                            }`}
                                        >
                                            {isSelected ? (
                                                <CheckSquare className="w-4 h-4" />
                                            ) : (
                                                <Square className="w-4 h-4" />
                                            )}
                                        </button>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={e => {
                                                e.stopPropagation()
                                                setFileToDelete(item.name)
                                            }}
                                            className="absolute top-2.5 right-2.5 z-20 w-8 h-8 rounded-full bg-red-600/90 hover:bg-red-700 text-white flex items-center justify-center shadow-lg transition-transform transform scale-95 hover:scale-105 active:scale-90 cursor-pointer"
                                            title="Eliminar archivo"
                                        >
                                            <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                    )}
                                </div>
                            )
                        })}
                    </div>

                    {/* Paginación */}
                    {totalPaginas > 1 && (
                        <div className="mt-6 flex flex-col sm:flex-row items-center justify-between gap-3 bg-white/95 rounded-2xl p-3.5 border border-stone-200/80 shadow-2xs">
                            <p className="text-xs text-stone-500 font-medium">
                                Mostrando{' '}
                                <span className="font-bold text-stone-800">{indiceInicio + 1}</span>
                                –<span className="font-bold text-stone-800">{indiceFin}</span> de{' '}
                                <span className="font-bold text-stone-800">
                                    {filteredItems.length}
                                </span>{' '}
                                archivos
                            </p>
                            <div className="flex items-center gap-1">
                                <button
                                    type="button"
                                    onClick={() => setPaginaActual(1)}
                                    disabled={paginaSegura === 1}
                                    className="p-2 rounded-xl border border-stone-200 text-stone-700 disabled:opacity-35 hover:bg-stone-100 cursor-pointer"
                                    title="Primera página"
                                >
                                    <ChevronsLeft className="w-4 h-4" />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setPaginaActual(p => Math.max(1, p - 1))}
                                    disabled={paginaSegura === 1}
                                    className="p-2 rounded-xl border border-stone-200 text-stone-700 disabled:opacity-35 hover:bg-stone-100 cursor-pointer"
                                    title="Anterior"
                                >
                                    <ChevronLeft className="w-4 h-4" />
                                </button>
                                <span className="px-3 text-xs font-bold text-stone-700">
                                    {paginaSegura} / {totalPaginas}
                                </span>
                                <button
                                    type="button"
                                    onClick={() =>
                                        setPaginaActual(p => Math.min(totalPaginas, p + 1))
                                    }
                                    disabled={paginaSegura === totalPaginas}
                                    className="p-2 rounded-xl border border-stone-200 text-stone-700 disabled:opacity-35 hover:bg-stone-100 cursor-pointer"
                                    title="Siguiente"
                                >
                                    <ChevronRight className="w-4 h-4" />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setPaginaActual(totalPaginas)}
                                    disabled={paginaSegura === totalPaginas}
                                    className="p-2 rounded-xl border border-stone-200 text-stone-700 disabled:opacity-35 hover:bg-stone-100 cursor-pointer"
                                    title="Última página"
                                >
                                    <ChevronsRight className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                    )}
                </>
            )}

            {/* Modal de Vista Previa / Reproductor */}
            <BottomSheetModal
                isOpen={!!previewMedia}
                onClose={() => setPreviewMedia(null)}
                maxWidthClass="max-w-md"
                headerClassName="bg-gradient-to-r from-rose-50/70 via-purple-50/40 to-white"
                bodyClassName="p-0 bg-stone-950"
                icon={
                    <div className="w-10 h-10 rounded-2xl bg-rose-100 text-rose-600 border border-rose-200 flex items-center justify-center">
                        {previewMedia?.isVideo ? (
                            <Film className="w-5 h-5" />
                        ) : (
                            <ImageIcon className="w-5 h-5" />
                        )}
                    </div>
                }
                badge={
                    <span className="text-rose-500">
                        {previewMedia?.isVideo ? '🎬 Reel en Movimiento' : '📸 Foto de Galería'}
                    </span>
                }
                title={
                    <span className="block truncate max-w-[230px]">
                        {previewMedia?.name || 'Vista Previa'}
                    </span>
                }
                subtitle={
                    previewMedia
                        ? `${formatearPeso(previewMedia.size)}${previewMedia.created_at ? ` · Subido: ${formatearFechaHoraArg(previewMedia.created_at)} hs` : ''}`
                        : ''
                }
                footer={
                    <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                        {previewMedia?.isVideo && (
                            <button
                                type="button"
                                onClick={() => setPreviewMuted(!previewMuted)}
                                className="px-3 py-2.5 rounded-xl border border-stone-300 bg-white hover:bg-stone-100 text-stone-700 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                            >
                                {previewMuted ? (
                                    <>
                                        <VolumeX className="w-4 h-4 text-stone-500" /> Sonido
                                    </>
                                ) : (
                                    <>
                                        <Volume2 className="w-4 h-4 text-rose-500" /> Silenciar
                                    </>
                                )}
                            </button>
                        )}
                        {previewMedia && (
                            <button
                                type="button"
                                onClick={() => copiarEnlaceMedia(previewMedia.url)}
                                className="px-3 py-2.5 rounded-xl border border-stone-300 bg-white hover:bg-stone-100 text-stone-700 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                            >
                                {copiedUrl ? (
                                    <Check className="w-4 h-4 text-emerald-600" />
                                ) : (
                                    <Copy className="w-4 h-4" />
                                )}
                                {copiedUrl ? 'Copiado' : 'Copiar URL'}
                            </button>
                        )}
                        <a
                            href={previewMedia?.isVideo ? '/#reels' : '/#galeria'}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3 py-2.5 rounded-xl border border-stone-300 bg-white hover:bg-stone-100 text-stone-700 text-xs font-bold flex items-center gap-1 transition"
                        >
                            <ExternalLink className="w-3.5 h-3.5" /> Web
                        </a>
                        {previewMedia && (
                            <button
                                type="button"
                                onClick={() => setFileToDelete(previewMedia.name)}
                                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition shadow-md shadow-red-200 cursor-pointer ml-auto"
                            >
                                <Trash2 className="w-4 h-4" /> Eliminar
                            </button>
                        )}
                    </div>
                }
            >
                {previewMedia && (
                    <div className="w-full flex items-center justify-center bg-black min-h-[340px] max-h-[65dvh]">
                        {previewMedia.isVideo ? (
                            <video
                                src={previewMedia.url}
                                className="w-full h-full max-h-[65dvh] object-contain"
                                controls
                                autoPlay
                                playsInline
                                loop
                                muted={previewMuted}
                            />
                        ) : (
                            <img
                                src={previewMedia.url}
                                alt="Vista Previa"
                                className="w-full h-full max-h-[65dvh] object-contain"
                            />
                        )}
                    </div>
                )}
            </BottomSheetModal>

            {/* Confirmación eliminación individual */}
            <ConfirmBottomSheetModal
                isOpen={!!fileToDelete}
                onClose={() => !deletingFile && setFileToDelete(null)}
                onConfirm={executeDelete}
                loading={deletingFile}
                title="¿Eliminar este archivo de la galería?"
                description="Esta foto o video estilo Reel se quitará de forma permanente de la página pública del salón."
                confirmLabel="Sí, Eliminar Archivo"
                cancelLabel="Cancelar"
                variant="danger"
            />

            {/* Confirmación eliminación en lote */}
            <ConfirmBottomSheetModal
                isOpen={confirmBulkDelete}
                onClose={() => !deletingFile && setConfirmBulkDelete(false)}
                onConfirm={executeBulkDelete}
                loading={deletingFile}
                title={`¿Eliminar ${seleccionados.length} archivo(s) seleccionados?`}
                description="Se quitarán de forma permanente de la galería pública del salón. Esta acción no se puede deshacer."
                confirmLabel={`Sí, Eliminar (${seleccionados.length})`}
                cancelLabel="Cancelar"
                variant="danger"
            />
        </div>
    )
}
