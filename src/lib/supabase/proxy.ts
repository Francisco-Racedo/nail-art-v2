import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { esUsuarioAdminAutorizado } from '@/lib/auth-admin'

export async function updateSession(request: NextRequest) {
    let supabaseResponse = NextResponse.next({
        request
    })

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    if (!supabaseUrl || !supabaseAnonKey) {
        throw new Error('Faltan variables de entorno públicas de Supabase.')
    }
    const isProd = process.env.NODE_ENV === 'production'

    const supabase = createServerClient(
        supabaseUrl,
        supabaseAnonKey,
        {
            cookies: {
                getAll() {
                    return request.cookies.getAll()
                },
                setAll(cookiesToSet) {
                    cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
                    supabaseResponse = NextResponse.next({
                        request
                    })
                    cookiesToSet.forEach(({ name, value, options }) =>
                        supabaseResponse.cookies.set(name, value, {
                            ...options,
                            sameSite: options?.sameSite ?? 'lax',
                            secure: isProd ? true : options?.secure,
                            path: options?.path ?? '/'
                        })
                    )
                }
            }
        }
    )

    const {
        data: { user }
    } = await supabase.auth.getUser()

    const pathname = request.nextUrl.pathname
    const isApiAdmin = pathname.startsWith('/api/admin')
    const isLogin = pathname.startsWith('/admin/login')

    let isAuthorizedAdmin = false
    if (user) {
        const { autorizado } = await esUsuarioAdminAutorizado(user)
        isAuthorizedAdmin = autorizado
    }

    // Bloquear llamadas directas (cURL/Postman) a /api/admin/* sin sesión de administrador autorizado
    if (isApiAdmin && !isAuthorizedAdmin) {
        return NextResponse.json(
            { error: 'Acceso denegado: Se requiere sesión de administrador autorizado.' },
            { status: 401 }
        )
    }

    // Si no está autenticado como admin autorizado y quiere acceder a vistas /admin (excepto login), redirigir
    if (!isAuthorizedAdmin && pathname.startsWith('/admin') && !isLogin) {
        if (user) {
            await supabase.auth.signOut()
        }
        const url = request.nextUrl.clone()
        url.pathname = '/admin/login'
        return NextResponse.redirect(url)
    }

    // Si ya está autenticado como admin autorizado e intenta ir al login, redirigir al dashboard
    if (isAuthorizedAdmin && pathname === '/admin/login') {
        const url = request.nextUrl.clone()
        url.pathname = '/admin/dashboard'
        return NextResponse.redirect(url)
    }

    return supabaseResponse
}
