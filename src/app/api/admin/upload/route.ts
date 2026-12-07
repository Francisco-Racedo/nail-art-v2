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

// Límite alineado con bucket Storage (25 MB) y protección de memoria
const MAX_FILE_SIZE = 25 * 1024 * 1024

/**
 * Verifica la firma real (magic bytes) del archivo para impedir falsificación de Content-Type.
 */
function validarMagicBytes(buffer: Buffer, mime: string): boolean {
    if (buffer.length < 12) return false
    switch (mime) {
        case 'image/jpeg':
            return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
        case 'image/png':
            return (
                buffer[0] === 0x89 &&
                buffer[1] === 0x50 &&
                buffer[2] === 0x4e &&
                buffer[3] === 0x47
            )
        case 'image/gif':
            return (
                buffer[0] === 0x47 &&
                buffer[1] === 0x49 &&
                buffer[2] === 0x46 &&
                buffer[3] === 0x38
            )
        case 'image/webp':
            return (
                buffer.toString('ascii', 0, 4) === 'RIFF' &&
                buffer.toString('ascii', 8, 12) === 'WEBP'
            )
        case 'video/mp4':
        case 'video/quicktime':
            return buffer.toString('ascii', 4, 8) === 'ftyp'
        case 'video/webm':
            return (
                buffer[0] === 0x1a &&
                buffer[1] === 0x45 &&
                buffer[2] === 0xdf &&
                buffer[3] === 0xa3
            )
        default:
            return false
    }
}

export async function POST(request: Request) {
    try {
        const { authorized } = await requireAdminUser()

        if (!authorized) {
            return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
        }

        const formData = await request.formData()
        const file = formData.get('file') as File | null
        const customName = (formData.get('fileName') as string | null)?.trim()
        const scope = (formData.get('scope') as string | null)?.trim()

        if (!file) {
            return NextResponse.json({ error: 'Archivo requerido' }, { status: 400 })
        }

        if (file.size > MAX_FILE_SIZE) {
            return NextResponse.json(
                { error: 'El archivo supera el tamaño máximo permitido (25 MB)' },
                { status: 400 }
            )
        }

        const rawType = (file.type || '').split(';')[0].toLowerCase().trim()
        const allowedExt = ALLOWED_MIME_TYPES[rawType]

        if (!allowedExt) {
            return NextResponse.json(
                {
                    error:
                        'Tipo de archivo no permitido. Solo se aceptan imágenes (JPG, PNG, WebP, GIF) o videos (MP4, WebM, MOV).'
                },
                { status: 400 }
            )
        }

        const arrayBuffer = await file.arrayBuffer()
        const buffer = Buffer.from(arrayBuffer)

        if (!validarMagicBytes(buffer, rawType)) {
            return NextResponse.json(
                {
                    error: 'El contenido del archivo no coincide con el formato de imagen o video declarado.'
                },
                { status: 400 }
            )
        }

        const safeCustom = customName
            ? customName.replace(/[^a-zA-Z0-9.\-_]/g, '').replace(/\.{2,}/g, '.')
            : null
        const randBytes = new Uint8Array(4)
        globalThis.crypto.getRandomValues(randBytes)
        const randHex = Array.from(randBytes, b => b.toString(16).padStart(2, '0')).join('')

        const safeBase = safeCustom
            ? safeCustom.replace(/\.[^.]+$/, '').replace(/^\.+/, '')
            : ''
        const fileName =
            scope === 'cms'
                ? `cms-${Date.now()}-${randHex}.${allowedExt}`
                : safeBase && !safeBase.toLowerCase().startsWith('cms-')
                  ? `${safeBase}.${allowedExt}`
                  : `galeria-${Date.now()}-${randHex}.${allowedExt}`

        const supabaseAdmin = createServiceClient()
        const { error } = await supabaseAdmin.storage
            .from('carousel')
            .upload(fileName, buffer, {
                cacheControl: '3600',
                contentType: rawType,
                upsert: false
            })

        if (error) {
            console.error('Upload error:', error)
            return NextResponse.json({ error: 'No se pudo subir el archivo' }, { status: 500 })
        }

        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
        const publicUrl = `${supabaseUrl}/storage/v1/object/public/carousel/${fileName}`

        revalidatePath('/')
        revalidatePath('/admin/dashboard/carrusel')
        await notificarCambioServidor('media_actualizado')
        return NextResponse.json({ success: true, url: publicUrl, fileName })
    } catch (e) {
        console.error('POST /api/admin/upload error:', e)
        return NextResponse.json({ error: 'Error al procesar archivo' }, { status: 500 })
    }
}

export async function DELETE(request: Request) {
    try {
        const { authorized } = await requireAdminUser()
        if (!authorized) {
            return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
        }

        const body = await request.json()
        const rawList: string[] = Array.isArray(body?.fileNames)
            ? body.fileNames.map((n: unknown) => String(n || '').trim()).filter(Boolean)
            : body?.fileName
              ? [String(body.fileName).trim()]
              : []

        if (rawList.length === 0 || rawList.length > 100) {
            return NextResponse.json(
                { error: 'Lista de archivos inválida' },
                { status: 400 }
            )
        }

        for (const fn of rawList) {
            if (!fn || fn.includes('..') || fn.includes('/') || fn.includes('\\')) {
                return NextResponse.json(
                    { error: `Nombre de archivo inválido: ${fn}` },
                    { status: 400 }
                )
            }
        }

        const supabaseAdmin = createServiceClient()
        const { error } = await supabaseAdmin.storage
            .from('carousel')
            .remove(rawList)

        if (error) {
            console.error('Delete storage error:', error)
            return NextResponse.json(
                { error: 'No se pudo eliminar el archivo' },
                { status: 500 }
            )
        }

        revalidatePath('/')
        revalidatePath('/admin/dashboard/carrusel')
        await notificarCambioServidor('media_actualizado')
        return NextResponse.json({
            success: true,
            deleted: rawList.length === 1 ? rawList[0] : rawList,
            deletedCount: rawList.length
        })
    } catch (e) {
        console.error('DELETE /api/admin/upload error:', e)
        return NextResponse.json(
            { error: 'Error al eliminar el archivo' },
            { status: 500 }
        )
    }
}
