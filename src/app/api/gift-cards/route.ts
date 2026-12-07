import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createServiceClient } from '@/lib/supabase/service'
import { extractClientIp } from '@/lib/auth-admin'
import { checkRateLimit } from '@/lib/rate-limit'
import {
    GiftCardEmitida,
    obtenerGiftCardsEmitidas,
    guardarGiftCardsEmitidas
} from '@/lib/reservas-server'
import { notificarCambioServidor } from '@/lib/realtime-server'
import {
    ADICIONALES_CATALOGO,
    calcularTotalAdicionales,
    generarCodigoGiftCard,
    obtenerLabelsAdicionales
} from '@/lib/utils'

const SolicitarGiftCardSchema = z.object({
    para_nombre: z.string().min(2).max(80),
    de_parte_de: z.string().min(2).max(80),
    celular_comprador: z
        .string()
        .min(6)
        .max(30)
        .refine(v => v.replace(/\D/g, '').length >= 8, 'Ingresá un WhatsApp válido (mín. 8 dígitos).'),
    celular_destino: z.string().max(30).optional(),
    servicio: z.string().min(2).max(200),
    adicionales: z.array(z.string()).max(15).optional()
})

export async function POST(request: Request) {
    try {
        const ip = extractClientIp(request)
        if (!(await checkRateLimit('gift-cards-post', ip, 8, 10 * 60_000))) {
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

        const esServicioEleccion =
            d.servicio.trim().toLowerCase() === 'servicio de manicuría a elección'
        const servicioMatch = (servicios || []).find(
            s => s.nombre?.trim().toLowerCase() === d.servicio.trim().toLowerCase()
        )
        if (!servicioMatch && !esServicioEleccion) {
            return NextResponse.json(
                { error: 'El servicio seleccionado para la Gift Card no es válido.' },
                { status: 400 }
            )
        }
        const adicionalesValidos = Array.isArray(d.adicionales)
            ? Array.from(new Set(d.adicionales)).filter(id =>
                  ADICIONALES_CATALOGO.some(a => a.id === id)
              )
            : []
        const adicionalesLabels = obtenerLabelsAdicionales(adicionalesValidos)
        const montoAdicionales = calcularTotalAdicionales(adicionalesValidos)
        const montoBase = servicioMatch ? Number(servicioMatch.precio) || 0 : 0
        const montoReal = montoBase > 0 ? montoBase + montoAdicionales : montoAdicionales

        const ahoraArg = new Date(Date.now() - 3 * 3600 * 1000)
        ahoraArg.setDate(ahoraArg.getDate() + 45)
        const validoHasta = ahoraArg.toISOString().split('T')[0]

        const actuales = await obtenerGiftCardsEmitidas()
        let codigo = generarCodigoGiftCard()
        let intentos = 0
        while (actuales.some(c => c.codigo === codigo) && intentos < 10) {
            codigo = generarCodigoGiftCard()
            intentos++
        }

        const nueva: GiftCardEmitida = {
            id: `${Date.now()}-${generarCodigoGiftCard().slice(3)}`,
            codigo,
            para_nombre: d.para_nombre.trim(),
            de_parte_de: d.de_parte_de.trim(),
            celular_comprador: d.celular_comprador.replace(/\D/g, ''),
            celular_destino: d.celular_destino?.replace(/\D/g, '') || undefined,
            servicio: d.servicio.trim(),
            ...(adicionalesValidos.length > 0
                ? { adicionales: adicionalesValidos, adicionales_labels: adicionalesLabels }
                : {}),
            monto: Math.round(montoReal),
            metodo_pago: 'transferencia',
            valido_hasta: validoHasta,
            creado_en: new Date().toISOString(),
            pagado: false,
            estado: 'pendiente_pago',
            origen: 'web'
        }

        // Nunca truncar Gift Cards pagadas, activas o canjeadas: solo acotar solicitudes pendientes de pago
        const protegidas = actuales.filter(
            c => c.pagado === true || c.estado === 'activa' || c.estado === 'canjeada'
        )
        const pendientes = [
            nueva,
            ...actuales.filter(
                c => c.pagado !== true && c.estado === 'pendiente_pago'
            )
        ].slice(0, 100)

        await guardarGiftCardsEmitidas([...pendientes, ...protegidas])

        // No emitir PII ni código de Gift Card por el canal broadcast público
        await notificarCambioServidor('gift_card_actualizada')

        return NextResponse.json({ giftCard: nueva }, { status: 201 })
    } catch (e) {
        console.error('POST /api/gift-cards error:', e)
        return NextResponse.json(
            { error: 'No se pudo registrar la solicitud de Gift Card.' },
            { status: 500 }
        )
    }
}
