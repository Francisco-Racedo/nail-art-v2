import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { createServiceClient } from '@/lib/supabase/service'
import { requireAdminUser } from '@/lib/auth-admin'
import { notificarCambioServidor } from '@/lib/realtime-server'

const ALLOWED_MIME_TYPES: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'video/quicktime': 'mov'
}

const MAX_FILE_SIZE = 25 * 1024 * 1024

/**
 * POST /api/admin/upload/sign
 * Genera una Signed Upload URL directa a Supabase Storage para subir videos/fotos
 * de hasta 25 MB sin chocar con el límite de 4.5 MB de Vercel Serverless.
 */
export async function POST(request: Request) {
    try {
        const { authorized } = await requireAdminUser()
        if (!authorized) {
            return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
        }

        const body = await request.json()
        const rawType = String(body?.contentType || '')
            .split(';')[0]
            .toLowerCase()
            .trim()
        const size = Number(body?.size || 0)
        const customName = String(body?.fileName || '').trim()
        const scope = String(body?.scope || '').trim()

        const allowedExt = ALLOWED_MIME_TYPES[rawType]
        if (!allowedExt) {
            return NextResponse.json(
                {
                    error: 'Tipo de archivo no permitido. Solo imágenes (JPG, PNG, WebP, GIF) o videos (MP4, WebM, MOV).'
                },
                { status: 400 }
            )
        }

        if (!size || size > MAX_FILE_SIZE) {
            return NextResponse.json(
                { error: 'El archivo supera el tamaño máximo permitido (25 MB).' },
                { status: 400 }
            )
        }

        const safeCustom = customName
            ? customName.replace(/[^a-zA-Z0-9.\-_]/g, '').replace(/\.{2,}/g, '.')
            : ''
        const safeBase = safeCustom.replace(/\.[^.]+$/, '').replace(/^\.+/, '')

        const randBytes = new Uint8Array(4)
        globalThis.crypto.getRandomValues(randBytes)
        const randHex = Array.from(randBytes, b => b.toString(16).padStart(2, '0')).join('')

        const fileName =
            scope === 'cms'
                ? `cms-${Date.now()}-${randHex}.${allowedExt}`
                : safeBase && !safeBase.toLowerCase().startsWith('cms-')
                  ? `${safeBase}.${allowedExt}`
                  : `galeria-${Date.now()}-${randHex}.${allowedExt}`

        const supabaseAdmin = createServiceClient()
        const { data, error } = await supabaseAdmin.storage
            .from('carousel')
            .createSignedUploadUrl(fileName)

        if (error || !data?.signedUrl) {
            console.error('Error createSignedUploadUrl:', error)
            return NextResponse.json(
                { error: 'No se pudo generar la URL de subida directa.' },
                { status: 500 }
            )
        }

        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
        const publicUrl = `${supabaseUrl}/storage/v1/object/public/carousel/${fileName}`

        return NextResponse.json({
            success: true,
            signedUrl: data.signedUrl,
            token: data.token,
            fileName,
            publicUrl,
            contentType: rawType
        })
    } catch (e) {
        console.error('POST /api/admin/upload/sign error:', e)
        return NextResponse.json({ error: 'Error al preparar la subida directa' }, { status: 500 })
    }
}

/**
 * PUT /api/admin/upload/sign
 * Confirma la finalización de una subida directa para revalidar caché y emitir Realtime.
 */
export async function PUT() {
    try {
        const { authorized } = await requireAdminUser()
        if (!authorized) {
            return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
        }

        revalidatePath('/')
        revalidatePath('/admin/dashboard/carrusel')
        await notificarCambioServidor('media_actualizado')
        return NextResponse.json({ success: true })
    } catch (e) {
        console.error('PUT /api/admin/upload/sign error:', e)
        return NextResponse.json({ error: 'Error al confirmar subida' }, { status: 500 })
    }
}
