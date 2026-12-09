import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createServiceClient } from '@/lib/supabase/service'
import { requireAdminUser } from '@/lib/auth-admin'
import {
    GiftCardEmitida,
    obtenerGiftCardsEmitidas,
    guardarGiftCardsEmitidas
} from '@/lib/reservas-server'
import { notificarCambioServidor } from '@/lib/realtime-server'
import {
    ADICIONALES_CATALOGO,
    calcularDesgloseReserva,
    generarCodigoGiftCard,
    obtenerLabelsAdicionales,
    parseReservaMeta,
    serializeReservaMeta
} from '@/lib/utils'

const CreateGiftCardSchema = z.object({
    codigo: z.string().min(3).max(20).optional(),
    para_nombre: z.string().min(1).max(80),
    de_parte_de: z.string().max(80).optional(),
    celular_comprador: z.string().max(30).optional(),
    celular_destino: z.string().max(30).optional(),
    servicio: z.string().min(2).max(200),
    adicionales: z.array(z.string()).max(15).optional(),
    monto: z.number().min(0).max(5000000),
    metodo_pago: z.enum(['local', 'transferencia', 'mp']).default('local'),
    valido_hasta: z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
})

const UpdateGiftCardSchema = z.object({
    id: z.string().min(1),
    estado: z.enum(['pendiente_pago', 'activa', 'canjeada']),
    servicio: z.string().min(2).max(200).optional(),
    adicionales: z.array(z.string()).max(15).optional(),
    metodo_pago: z.enum(['local', 'transferencia', 'mp']).optional(),
    monto: z.number().min(0).max(5000000).optional(),
    celular_destino: z.string().max(30).optional(),
    pagado: z.boolean().optional(),
    cobro_pendiente_eleccion: z.boolean().optional(),
    regalo_enviado: z.boolean().optional(),
    info_comprador_enviada: z.boolean().optional()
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
        const codigo = d.codigo?.trim().toUpperCase() || generarCodigoGiftCard()

        const existente = actuales.find(c => c.codigo === codigo)
        if (existente) {
            return NextResponse.json({ giftCard: existente, yaExistia: true })
        }

        const nowIso = new Date().toISOString()
        const adicionalesValidos = Array.isArray(d.adicionales)
            ? Array.from(new Set(d.adicionales)).filter(id =>
                  ADICIONALES_CATALOGO.some(a => a.id === id)
              )
            : []
        const adicionalesLabels = obtenerLabelsAdicionales(adicionalesValidos)
        const nueva: GiftCardEmitida = {
            id: `${Date.now()}-${generarCodigoGiftCard().slice(3)}`,
            codigo,
            para_nombre: d.para_nombre.trim(),
            de_parte_de: d.de_parte_de?.trim() || undefined,
            celular_comprador: d.celular_comprador?.replace(/\D/g, '') || undefined,
            celular_destino: d.celular_destino?.replace(/\D/g, '') || undefined,
            servicio: d.servicio.trim(),
            ...(adicionalesValidos.length > 0
                ? { adicionales: adicionalesValidos, adicionales_labels: adicionalesLabels }
                : {}),
            monto: Math.round(d.monto),
            metodo_pago: d.metodo_pago,
            valido_hasta: d.valido_hasta,
            creado_en: nowIso,
            cobrado_en: nowIso,
            pagado: true,
            estado: 'activa',
            origen: 'admin'
        }

        await guardarGiftCardsEmitidas([nueva, ...actuales])
        revalidatePath('/admin/dashboard/rendimiento')
        revalidatePath('/admin/dashboard/clientes')
        revalidatePath('/admin/dashboard')
        await notificarCambioServidor('gift_card_actualizada')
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

        const {
            id,
            estado,
            servicio,
            adicionales,
            metodo_pago,
            monto,
            celular_destino,
            pagado,
            cobro_pendiente_eleccion,
            regalo_enviado,
            info_comprador_enviada
        } = parsed.data
        const actuales = await obtenerGiftCardsEmitidas()
        const existente = actuales.find(c => c.id === id)
        if (!existente) {
            return NextResponse.json({ error: 'Gift Card no encontrada' }, { status: 404 })
        }

        if (existente.estado === 'canjeada' && estado !== 'canjeada') {
            return NextResponse.json(
                { error: 'Una Gift Card canjeada no puede volver a activarse.' },
                { status: 400 }
            )
        }

        const adicionalesValidos =
            adicionales !== undefined
                ? Array.from(new Set(adicionales)).filter(aId =>
                      ADICIONALES_CATALOGO.some(a => a.id === aId)
                  )
                : undefined

        // Si ya se envió la información de servicio e importe al comprador, bloquear modificaciones posteriores
        if (existente.info_comprador_enviada === true) {
            const cambiaServicio =
                servicio !== undefined &&
                servicio.trim().toLowerCase() !== (existente.servicio || '').trim().toLowerCase()
            const cambiaMonto =
                monto !== undefined && Math.round(monto) !== Number(existente.monto || 0)
            const cambiaAdicionales =
                adicionalesValidos !== undefined &&
                [...adicionalesValidos].sort().join(',') !==
                    [...(existente.adicionales || [])].sort().join(',')
            if (cambiaServicio || cambiaMonto || cambiaAdicionales) {
                return NextResponse.json(
                    {
                        error: 'El servicio, los adicionales y el importe ya fueron informados al comprador y no pueden modificarse.'
                    },
                    { status: 400 }
                )
            }
        }

        const nowIso = new Date().toISOString()
        const updated = actuales.map(c =>
            c.id === id
                ? {
                      ...c,
                      estado,
                      ...(servicio ? { servicio: servicio.trim() } : {}),
                      ...(adicionalesValidos !== undefined
                          ? {
                                adicionales: adicionalesValidos.length > 0 ? adicionalesValidos : undefined,
                                adicionales_labels:
                                    adicionalesValidos.length > 0
                                        ? obtenerLabelsAdicionales(adicionalesValidos)
                                        : undefined
                            }
                          : {}),
                      ...(metodo_pago ? { metodo_pago } : {}),
                      ...(monto !== undefined ? { monto: Math.round(monto) } : {}),
                      ...(celular_destino !== undefined
                          ? { celular_destino: celular_destino.replace(/\D/g, '') || undefined }
                          : {}),
                      ...(pagado !== undefined ? { pagado } : {}),
                      ...(cobro_pendiente_eleccion !== undefined
                          ? { cobro_pendiente_eleccion }
                          : {}),
                      ...(regalo_enviado !== undefined
                          ? {
                                regalo_enviado,
                                regalo_enviado_en: regalo_enviado
                                    ? c.regalo_enviado_en || nowIso
                                    : undefined
                            }
                          : {}),
                      ...(info_comprador_enviada !== undefined
                          ? {
                                info_comprador_enviada,
                                info_comprador_enviada_en: info_comprador_enviada
                                    ? c.info_comprador_enviada_en || nowIso
                                    : undefined
                            }
                          : {}),
                      cobrado_en:
                          pagado === true
                              ? c.cobrado_en || nowIso
                              : estado === 'activa' && !cobro_pendiente_eleccion
                                ? c.cobrado_en || nowIso
                                : c.cobrado_en,
                      canjeada_en:
                          estado === 'canjeada'
                              ? c.canjeada_en || nowIso
                              : undefined
                  }
                : c
        )
        await guardarGiftCardsEmitidas(updated)

        // Si la Gift Card tiene un turno vinculado y acaba de quedar cobrada, sincronizar el estado de pago del turno
        // respetando cualquier adicional extra fuera de la Gift Card que deba abonar la agasajada en el salón.
        const actualizada = updated.find(c => c.id === id)
        if (
            actualizada?.reserva_id &&
            actualizada.pagado === true &&
            !actualizada.cobro_pendiente_eleccion
        ) {
            try {
                const supabase = createServiceClient()
                const { data: resv } = await supabase
                    .from('reservas')
                    .select('id, servicio, descuento_aplicado, estado_pago, metodo_pago, monto_sena, mp_preference_id')
                    .eq('id', actualizada.reserva_id)
                    .maybeSingle()

                if (resv && resv.estado_pago !== 'pagado_total') {
                    const metaResv = parseReservaMeta(resv.mp_preference_id, resv.id)
                    const montoExtras = Number(metaResv.montoExtrasFueraGc || 0)
                    if (montoExtras > 0) {
                        const desglose = calcularDesgloseReserva(resv)
                        const cubiertoGc = Math.max(0, desglose.totalFinal - montoExtras)
                        const metaUpd = serializeReservaMeta({
                            ...metaResv,
                            pagoSena: {
                                monto: cubiertoGc,
                                metodo: 'voucher',
                                fecha: nowIso
                            }
                        })
                        await supabase
                            .from('reservas')
                            .update({
                                estado_pago: 'pagado_sena',
                                monto_sena: cubiertoGc,
                                mp_preference_id: metaUpd
                            })
                            .eq('id', actualizada.reserva_id)
                    } else {
                        await supabase
                            .from('reservas')
                            .update({ estado_pago: 'pagado_total' })
                            .eq('id', actualizada.reserva_id)
                    }
                    await notificarCambioServidor('reserva_actualizada')
                }
            } catch (syncErr) {
                console.error('Error sincronizando estado_pago de reserva desde Gift Card:', syncErr)
            }
        }

        revalidatePath('/admin/dashboard/rendimiento')
        revalidatePath('/admin/dashboard/clientes')
        revalidatePath('/admin/dashboard')
        await notificarCambioServidor('gift_card_actualizada')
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
    const target = actuales.find(c => c.id === id)
    if (!target) {
        return NextResponse.json({ error: 'Gift Card no encontrada' }, { status: 404 })
    }
    if (target.pagado === true || target.estado === 'canjeada' || target.reserva_id) {
        return NextResponse.json(
            {
                error: target.reserva_id
                    ? 'No se puede eliminar una Gift Card que tiene un turno agendado vinculado.'
                    : 'No se puede eliminar una Gift Card cobrada o canjeada para preservar el registro contable.'
            },
            { status: 400 }
        )
    }

    await guardarGiftCardsEmitidas(actuales.filter(c => c.id !== id))
    revalidatePath('/admin/dashboard/rendimiento')
    revalidatePath('/admin/dashboard/clientes')
    revalidatePath('/admin/dashboard')
    await notificarCambioServidor('gift_card_actualizada')
    return NextResponse.json({ success: true })
}
