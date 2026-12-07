import { createServiceClient } from '@/lib/supabase/service'

export async function notificarCambioServidor(tipo: string = 'reservas', _detalle?: unknown) {
    const supabaseAdmin = createServiceClient()
    const channel = supabaseAdmin.channel('nail_art_live')
    try {
        // Solo enviar tipo y timestamp (nunca PII, IDs internos ni códigos por canal broadcast)
        await channel.send({
            type: 'broadcast',
            event: 'cambio_datos',
            payload: {
                tipo,
                ts: Date.now()
            }
        })
    } catch (e) {
        console.error('[Realtime] Error enviando broadcast:', e)
    } finally {
        await supabaseAdmin.removeChannel(channel).catch(err => {
            console.error('[Realtime] Error cerrando canal:', err)
        })
    }
}
