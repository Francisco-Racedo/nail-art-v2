import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requireAdminUser } from '@/lib/auth-admin'
import {
    GiftCardEmitida,
    obtenerGiftCardsEmitidas,
    guardarGiftCardsEmitidas
} from '@/lib/reservas-server'

const CreateGiftCardSchema = z.object({
    codigo: z.string().min(3).max(20).optional(),
    para_nombre: z.string().min(1).max(80),
    de_parte_de: z.string().max(80).optional(),
    celular_destino: z.string().max(30).optional(),
    servicio: z.string().min(2).max(200),
    monto: z.number().min(0).max(5000000),
    metodo_pago: z.enum(['local', 'transferencia', 'mp']).default('local'),
    valido_hasta: z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
})

const UpdateGiftCardSchema = z.object({
    id: z.string().min(1),
    estado: z.enum(['activa', 'canjeada'])
})

export async function GET() {
    const { authorized } = await requireAdminUser()
    if (!authorized) {
        return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }
    const giftCards = await obtenerGiftCardsEmitidas()
    return NextResponse.json({ giftCards })
}

export async function POST(request: Request) {
    const { authorized } = await requireAdminUser()
    if (!authorized) {
        return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    try {
        const body = await request.json()
        const parsed = CreateGiftCardSchema.safeParse(body)
        if (!parsed.success) {
            return NextResponse.json(
                { error: 'Datos de Gift Card inválidos' },
                { status: 400 }
            )
        }

        const d = parsed.data
        const actuales = await obtenerGiftCardsEmitidas()
        const codigo =
            d.codigo?.trim().toUpperCase() ||
            `GC-${Math.floor(1000 + Math.random() * 9000)}`

        const existente = actuales.find(c => c.codigo === codigo)
        if (existente) {
            return NextResponse.json({ giftCard: existente, yaExistia: true })
        }

        const nueva: GiftCardEmitida = {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            codigo,
            para_nombre: d.para_nombre.trim(),
            de_parte_de: d.de_parte_de?.trim() || undefined,
            celular_destino: d.celular_destino?.trim() || undefined,
            servicio: d.servicio.trim(),
            monto: Math.round(d.monto),
            metodo_pago: d.metodo_pago,
            valido_hasta: d.valido_hasta,
            creado_en: new Date().toISOString(),
            estado: 'activa'
        }

        await guardarGiftCardsEmitidas([nueva, ...actuales].slice(0, 300))
        return NextResponse.json({ giftCard: nueva }, { status: 201 })
    } catch (e) {
        console.error('POST /api/admin/gift-cards error:', e)
        return NextResponse.json(
            { error: 'No se pudo guardar la Gift Card' },
            { status: 500 }
        )
    }
}

export async function PATCH(request: Request) {
    const { authorized } = await requireAdminUser()
    if (!authorized) {
        return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    try {
        const body = await request.json()
        const parsed = UpdateGiftCardSchema.safeParse(body)
        if (!parsed.success) {
            return NextResponse.json({ error: 'Datos inválidos' }, { status: 400 })
        }

        const { id, estado } = parsed.data
        const actuales = await obtenerGiftCardsEmitidas()
        const updated = actuales.map(c =>
            c.id === id
                ? {
                      ...c,
                      estado,
                      canjeada_en:
                          estado === 'canjeada' ? new Date().toISOString() : undefined
                  }
                : c
        )
        await guardarGiftCardsEmitidas(updated)
        return NextResponse.json({ success: true })
    } catch {
        return NextResponse.json(
            { error: 'Error al actualizar Gift Card' },
            { status: 500 }
        )
    }
}

export async function DELETE(request: Request) {
    const { authorized } = await requireAdminUser()
    if (!authorized) {
        return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    const { searchParams } = new URL(request.url)
    const id = searchParams.get('id')
    if (!id) {
        return NextResponse.json({ error: 'Falta id' }, { status: 400 })
    }

    const actuales = await obtenerGiftCardsEmitidas()
    await guardarGiftCardsEmitidas(actuales.filter(c => c.id !== id))
    return NextResponse.json({ success: true })
}
