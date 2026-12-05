/**
 * Cliente de Supabase con Service Role Key.
 * SOLO usar en contextos de servidor sin sesión de usuario:
 * - Webhooks externos (MercadoPago, Stripe, etc.)
 * - Cron Jobs
 * - Server Actions / Route Handlers de servidor tras validar autorización
 *
 * NUNCA exponer este cliente al frontend ni usarlo en componentes cliente.
 */
import { createClient } from '@supabase/supabase-js'

export function createServiceClient() {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (!supabaseUrl || !serviceKey) {
        throw new Error('Faltan variables de entorno de servidor de Supabase.')
    }
    return createClient(supabaseUrl, serviceKey)
}
