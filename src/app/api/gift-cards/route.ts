import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createServiceClient } from '@/lib/supabase/service'
import { extractClientIp } from '@/lib/auth-admin'
import { checkMemoryRateLimit } from '@/lib/rate-limit'
import {
    GiftCardEmitida,
    obtenerGiftCardsEmitidas,
    guardarGiftCardsEmitidas
} from '@/lib/reservas-server'
import { notificarCambioServidor } from '@/lib/realtime-server'

const SolicitarGiftCardSchema = z.object({
    para_nombre: z.string().min(2).max(80),
    de_parte_de: z.string().min(2).max(80),
    celular_comprador: z.string().min(6).max(30),
    celular_destino: z.string().max(30).optional(),
    servicio: z.string().min(2).max(200)
})

export async function POST(request: Request) {
    try {
        const ip = extractClientIp(request)
        if (!checkMemoryRateLimit('gift-cards-post', ip, 8, 10 * 60_000)) {
            return NextResponse.json(
                { error: 'Demasiadas solicitudes. Esperá unos minutos antes de enviar otra Gift Card.' },
                { status: 429 }
            )
        }

        const body = await request.json()
        const parsed = SolicitarGiftCardSchema.safeParse(body)
        if (!parsed.success) {
            return NextResponse.json(
                { error: 'Completá tu nombre, WhatsApp y el nombre de la agasajada.' },
                { status: 400 }
            )
        }

        const d = parsed.data
        const supabase = createServiceClient()
        const { data: servicios } = await supabase
            .from('servicios')
            .select('nombre, precio')

        const servicioMatch = (servicios || []).find(
            s => s.nombre?.trim().toLowerCase() === d.servicio.trim().toLowerCase()
        )
        const montoReal = servicioMatch ? Number(servicioMatch.precio) || 0 : 0

        const ahoraArg = new Date(Date.now() - 3 * 3600 * 1000)
        ahoraArg.setDate(ahoraArg.getDate() + 45)
        const validoHasta = ahoraArg.toISOString().split('T')[0]

        const actuales = await obtenerGiftCardsEmitidas()
        let codigo = `GC-${Math.floor(1000 + Math.random() * 9000)}`
        while (actuales.some(c => c.codigo === codigo)) {
            codigo = `GC-${Math.floor(1000 + Math.random() * 9000)}`
        }

        const nueva: GiftCardEmitida = {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            codigo,
            para_nombre: d.para_nombre.trim(),
            de_parte_de: d.de_parte_de.trim(),
            celular_comprador: d.celular_comprador.replace(/\D/g, ''),
            celular_destino: d.celular_destino?.replace(/\D/g, '') || undefined,
            servicio: d.servicio.trim(),
            monto: Math.round(montoReal),
            metodo_pago: 'transferencia',
            valido_hasta: validoHasta,
            creado_en: new Date().toISOString(),
            pagado: false,
            estado: 'pendiente_pago',
            origen: 'web'
        }

        await guardarGiftCardsEmitidas([nueva, ...actuales].slice(0, 300))

        notificarCambioServidor('gift_card_nueva', {
            codigo: nueva.codigo,
            para_nombre: nueva.para_nombre,
            de_parte_de: nueva.de_parte_de,
            servicio: nueva.servicio,
            monto: nueva.monto
        }).catch(() => {})

        return NextResponse.json({ giftCard: nueva }, { status: 201 })
    } catch (e) {
        console.error('POST /api/gift-cards error:', e)
        return NextResponse.json(
            { error: 'No se pudo registrar la solicitud de Gift Card.' },
            { status: 500 }
        )
    }
}
