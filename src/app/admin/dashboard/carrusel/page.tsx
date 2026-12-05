import Link from 'next/link'
import { createServiceClient } from '@/lib/supabase/service'
import { redirect } from 'next/navigation'
import { requireAdminUser } from '@/lib/auth-admin'
import { getConfigCompleta } from '@/lib/reservas-server'
import { mergeCMSContenido } from '@/lib/cms-types'
import CMSGalleryClient from '@/components/CMSGalleryClient'

export const dynamic = 'force-dynamic'

export default async function CMSCarouselPage() {
    const { authorized } = await requireAdminUser()
    if (!authorized) redirect('/admin/login')

    const supabase = createServiceClient()

    const [{ data, error }, cfg] = await Promise.all([
        supabase.storage.from('carousel').list('', {
            limit: 100,
            offset: 0,
            sortBy: { column: 'created_at', order: 'desc' }
        }),
        getConfigCompleta()
    ])

    if (error) {
        console.error('Error fetching CMS files:', error)
    }

    const cms = mergeCMSContenido(cfg.cms)
    const galeriaVisible = cms.galeria.visible !== false
    const reelsVisible = cms.reels.visible !== false

    const { data: publicUrls } = supabase.storage.from('carousel').getPublicUrl('')
    const baseUrl = publicUrls.publicUrl

    const validItems = (data || [])
        .filter(f => f.name !== '.emptyFolderPlaceholder')
        .filter(f => !f.name.startsWith('cms-'))
        .filter(f => /\.(jpg|jpeg|png|webp|gif|mp4|webm|mov|m4v|ogg)$/i.test(f.name))
        .sort((a, b) => {
            const isVideoA = /\.(mp4|webm|mov|m4v|ogg)$/i.test(a.name)
            const isVideoB = /\.(mp4|webm|mov|m4v|ogg)$/i.test(b.name)
            if (isVideoA && isVideoB) {
                const tsA =
                    parseInt(a.name.split('_')[0], 10) ||
                    (a.created_at ? new Date(a.created_at).getTime() : 0)
                const tsB =
                    parseInt(b.name.split('_')[0], 10) ||
                    (b.created_at ? new Date(b.created_at).getTime() : 0)
                return tsA - tsB
            }
            return 0
        })
        .map(f => {
            const isVideo = /\.(mp4|webm|mov|m4v|ogg)$/i.test(f.name)
            return {
                name: f.name,
                url: baseUrl + '/' + f.name,
                isVideo,
                created_at: f.created_at || '',
                size: Number(f.metadata?.size || 0)
            }
        })

    const totalPhotos = validItems.filter(i => !i.isVideo).length
    const totalVideos = validItems.filter(i => i.isVideo).length
    const totalBytes = validItems.reduce((acc, i) => acc + (i.size || 0), 0)
    const totalMb = (totalBytes / (1024 * 1024)).toFixed(1)

    return (
        <div className="w-full animate-in fade-in duration-500 pb-16">
            {/* Header editorial */}
            <div className="mb-6">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-100/90 border border-rose-200 text-rose-700 text-xs font-bold uppercase tracking-widest shadow-sm">
                        ✨ Galería &amp; Reels en Movimiento
                    </div>
                    <div className="flex items-center gap-2">
                        <a
                            href="/#galeria"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs font-bold text-stone-700 bg-white hover:bg-stone-50 border border-stone-200 px-3 py-1.5 rounded-xl transition shadow-2xs"
                        >
                            🌐 Ver Galería en la web
                        </a>
                        <Link
                            href="/admin/dashboard/ajustes"
                            className="text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 px-3 py-1.5 rounded-xl transition shadow-2xs"
                        >
                            ⚙️ Ajustes CMS
                        </Link>
                    </div>
                </div>

                <h2 className="text-3xl font-black text-stone-900 tracking-tight">
                    Módulo de Galería y Videos
                </h2>
                <p className="text-stone-600 text-sm mt-1 max-w-2xl font-normal">
                    Gestioná las fotos que rotan en el carrusel de la página de inicio y los videos
                    tipo Reel para lucir tus trabajos en movimiento.
                </p>

                {/* Badges de conteo, almacenamiento y visibilidad en web */}
                <div className="flex flex-wrap gap-2 mt-3">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-700 bg-white border border-stone-200 px-3 py-1 rounded-full shadow-2xs">
                        📸 <strong>{totalPhotos}</strong> fotos
                        <span
                            className={`ml-1 text-[10px] font-bold px-1.5 py-0.2 rounded-full ${
                                galeriaVisible
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-amber-100 text-amber-800'
                            }`}
                        >
                            {galeriaVisible ? 'Visible' : 'Oculta'}
                        </span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-purple-800 bg-purple-50/80 border border-purple-200 px-3 py-1 rounded-full shadow-2xs">
                        🎬 <strong>{totalVideos}</strong> reels
                        <span
                            className={`ml-1 text-[10px] font-bold px-1.5 py-0.2 rounded-full ${
                                reelsVisible
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-amber-100 text-amber-800'
                            }`}
                        >
                            {reelsVisible ? 'Visible' : 'Oculta'}
                        </span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-600 bg-stone-50 border border-stone-200 px-3 py-1 rounded-full">
                        💾 <strong>{totalMb} MB</strong> en almacenamiento
                    </span>
                </div>

                {(!galeriaVisible || !reelsVisible) && (
                    <div className="mt-3 rounded-2xl bg-amber-50 border border-amber-300 px-4 py-3 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
                        <span>
                            ⚠️{' '}
                            <strong>
                                {!galeriaVisible && !reelsVisible
                                    ? 'Las secciones de Galería y Reels están ocultas'
                                    : !galeriaVisible
                                      ? 'La sección Galería de Fotos está oculta'
                                      : 'La sección Reels está oculta'}
                            </strong>{' '}
                            en la página pública desde <strong>Ajustes → CMS Visual</strong>.
                        </span>
                        <Link
                            href="/admin/dashboard/ajustes"
                            className="px-3 py-1 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold transition"
                        >
                            Activar en Ajustes →
                        </Link>
                    </div>
                )}
            </div>

            <CMSGalleryClient initialItems={validItems} />
        </div>
    )
}
