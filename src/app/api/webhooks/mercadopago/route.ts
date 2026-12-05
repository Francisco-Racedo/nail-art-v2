/**
 * WEBHOOK IPN – MercadoPago
 *
 * Seguridad aplicada:
 *  1. Validación estricta de formato para paymentId, preferenceId y external_reference.
 *  2. Verificación HMAC SHA-256 (x-signature) cuando MP_WEBHOOK_SECRET está configurado.
 *  3. Revalidación autoritativa del pago contra la API oficial de MercadoPago.
 *  4. Rate-limiting por IP e idempotencia ante reintentos.
 */

import crypto from 'node:crypto'
import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { createServiceClient } from '@/lib/supabase/service'
import { extractClientIp } from '@/lib/auth-admin'
import { checkRateLimit } from '@/lib/rate-limit'
import { notificarCambioServidor } from '@/lib/realtime-server'

function verificarFirmaMercadoPago(
    request: Request,
    dataId: string,
    secret: string
): boolean {
    const xSignature = request.headers.get('x-signature') || ''
    const xRequestId = request.headers.get('x-request-id') || ''
    if (!xSignature || !xRequestId) return false

    const parts = xSignature.split(',')
    let ts = ''
    let v1 = ''
    for (const part of parts) {
        const [k, v] = part.split('=').map(s => s.trim())
        if (k === 'ts') ts = v || ''
        if (k === 'v1') v1 = v || ''
    }
    if (!ts || !v1 || !/^[a-f0-9]{64}$/i.test(v1)) return false

    // Ventana anti-replay estricta: rechazar firmas con más de 5 minutos de antigüedad/desfase
    const tsNum = Number(ts)
    const tsSec = tsNum > 1e12 ? Math.floor(tsNum / 1000) : tsNum
    const nowSec = Math.floor(Date.now() / 1000)
    if (!Number.isFinite(tsSec) || Math.abs(nowSec - tsSec) > 300) {
        return false
    }

    const manifest = `id:${dataId};request-id:${xRequestId};ts:${ts};`
    const expected = crypto.createHmac('sha256', secret).update(manifest).digest('hex')

    const a = Buffer.from(expected, 'hex')
    const b = Buffer.from(v1.toLowerCase(), 'hex')
    return a.length === b.length && crypto.timingSafeEqual(a, b)
}

export async function POST(request: Request) {
    try {
        const ip = extractClientIp(request)
        if (!(await checkRateLimit('mp-webhook', ip, 60, 60_000))) {
            return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 })
        }

        const body = await request.json()

        // MP puede enviar diferentes tipos de notificaciones; solo nos interesan los pagos
        if (body?.type !== 'payment') {
            return NextResponse.json({ received: true }, { status: 200 })
        }

        const paymentId = String(body?.data?.id ?? '').trim()
        if (!/^\d{5,25}$/.test(paymentId)) {
            return NextResponse.json({ error: 'ID de pago inválido' }, { status: 400 })
        }

        const webhookSecret = (process.env.MP_WEBHOOK_SECRET || '').trim()
        if (!webhookSecret) {
            console.error('[Webhook MP] MP_WEBHOOK_SECRET no configurado. Rechazando por seguridad (Fail-Closed).')
            return NextResponse.json({ error: 'Webhook secret no configurado' }, { status: 500 })
        }
        if (!verificarFirmaMercadoPago(request, paymentId, webhookSecret)) {
            return NextResponse.json({ error: 'Firma de webhook inválida' }, { status: 401 })
        }

        const token = process.env.MP_ACCESS_TOKEN
        if (!token) {
            console.error('[Webhook MP] MP_ACCESS_TOKEN no configurado.')
            return NextResponse.json({ error: 'Config incompleta' }, { status: 500 })
        }

        // Verificar estado del pago en la API oficial de MercadoPago
        const mpRes = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
            headers: { Authorization: `Bearer ${token}` },
            cache: 'no-store'
        })

        if (!mpRes.ok) {
            return NextResponse.json({ error: 'No se pudo verificar el pago en MP' }, { status: 502 })
        }

        const payment = await mpRes.json()

        if (payment.status !== 'approved') {
            return NextResponse.json({ received: true, status: payment.status }, { status: 200 })
        }

        const preferenceIdRaw = String(payment.preference_id ?? '').trim()
        const extRefRaw = String(payment.external_reference ?? '').trim()

        const preferenceId = /^[A-Za-z0-9\-_]{6,90}$/.test(preferenceIdRaw)
            ? preferenceIdRaw
            : ''
        const extRef = /^[A-Za-z0-9\-_]{2,28}$/.test(extRefRaw) ? extRefRaw : ''

        if (!preferenceId && !extRef) {
            return NextResponse.json(
                { error: 'Identificadores de reserva ausentes o inválidos' },
                { status: 422 }
            )
        }

        const supabase = createServiceClient()

        // 1. Búsqueda indexada O(log n) por mp_preference_id_raw / codigo_seguimiento
        let reserva: { id: number; estado: string; estado_pago: string; monto_sena: number } | undefined

        if (preferenceId) {
            const { data } = await supabase
                .from('reservas')
                .select('id, estado, estado_pago, monto_sena')
                .eq('mp_preference_id_raw', preferenceId)
                .limit(1)
                .maybeSingle()
            if (data) reserva = data
        }
        if (!reserva && extRef) {
            const { data } = await supabase
                .from('reservas')
                .select('id, estado, estado_pago, monto_sena')
                .eq('codigo_seguimiento', extRef)
                .limit(1)
                .maybeSingle()
            if (data) reserva = data
        }

        // 2. Fallback para registros históricos previos al backfill
        if (!reserva) {
            let query = supabase.from('reservas').select('id, estado, estado_pago, monto_sena')

            if (preferenceId && extRef) {
                query = query.or(
                    `mp_preference_id.eq.${preferenceId},mp_preference_id.ilike.%"mpPreferenceId":"${preferenceId}"%,mp_preference_id.ilike.%"codigo":"${extRef}"%`
                )
            } else if (preferenceId) {
                query = query.or(
                    `mp_preference_id.eq.${preferenceId},mp_preference_id.ilike.%"mpPreferenceId":"${preferenceId}"%`
                )
            } else {
                query = query.ilike('mp_preference_id', `%"codigo":"${extRef}"%`)
            }

            const { data: reservasEncontradas } = await query.limit(1)
            reserva = reservasEncontradas?.[0]
        }

        if (!reserva) {
            return NextResponse.json({ received: true, note: 'Reserva no encontrada' }, { status: 200 })
        }

        if (reserva.estado_pago === 'pagado_sena' || reserva.estado_pago === 'pagado_total') {
            return NextResponse.json({ received: true, note: 'Ya procesado' }, { status: 200 })
        }

        const montoPagado = Number(payment.transaction_amount)
        const montoEsperado = Number(reserva.monto_sena || 0)
        if (
            !Number.isFinite(montoPagado) ||
            montoPagado <= 0 ||
            (montoEsperado > 0 && montoPagado + 1 < montoEsperado)
        ) {
            console.error('[Webhook MP] Monto pagado insuficiente:', {
                reservaId: reserva.id,
                montoPagado,
                montoEsperado
            })
            return NextResponse.json(
                { error: 'Monto pagado no coincide con la seña requerida' },
                { status: 400 }
            )
        }

        const updateFields: Record<string, unknown> = {
            estado_pago: 'pagado_sena',
            metodo_pago: 'Mercado Pago',
            monto_sena: Math.round(montoPagado)
        }
        if (reserva.estado === 'pendiente') {
            updateFields.estado = 'confirmado'
        }

        const { error: updateError } = await supabase
            .from('reservas')
            .update(updateFields)
            .eq('id', reserva.id)

        if (updateError) {
            console.error('[Webhook MP] Error al actualizar reserva:', updateError.message)
            return NextResponse.json({ error: 'Error al actualizar reserva' }, { status: 500 })
        }

        await notificarCambioServidor('reservas')
        revalidatePath('/admin/dashboard')
        revalidatePath('/admin/dashboard/rendimiento')

        return NextResponse.json({ received: true, reserva_id: reserva.id }, { status: 200 })
    } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : 'Error inesperado'
        console.error('[Webhook MP] Excepción:', msg)
        return NextResponse.json({ error: 'Error interno al procesar notificación' }, { status: 500 })
    }
}

export async function GET() {
    return NextResponse.json({ status: 'Webhook MP activo' }, { status: 200 })
}
