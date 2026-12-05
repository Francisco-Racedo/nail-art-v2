import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

export async function createClient() {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    if (!supabaseUrl || !supabaseAnonKey) {
        throw new Error('Faltan variables de entorno públicas de Supabase.')
    }

    const cookieStore = await cookies()
    const isProd = process.env.NODE_ENV === 'production'

    return createServerClient(supabaseUrl, supabaseAnonKey, {
        cookies: {
            getAll() {
                return cookieStore.getAll()
            },
            setAll(cookiesToSet) {
                try {
                    cookiesToSet.forEach(({ name, value, options }) =>
                        cookieStore.set(name, value, {
                            ...options,
                            sameSite: options?.sameSite ?? 'lax',
                            secure: isProd ? true : options?.secure,
                            path: options?.path ?? '/'
                        })
                    )
                } catch {
                    // setAll llamado desde un Server Component. Proxy manejará actualización de sesión.
                }
            }
        }
    })
}
