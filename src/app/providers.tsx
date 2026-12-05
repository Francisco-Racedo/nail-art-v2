'use client'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState, useEffect } from 'react'
import { emitirCambioRealtime, suscribirCambiosRealtime } from '@/lib/realtime'

export function notificarCambioEnTiempoReal(tipo = 'all', detalle?: unknown) {
    emitirCambioRealtime(tipo, detalle).catch(() => {})
}

export default function Providers({ children }: { children: React.ReactNode }) {
    const [queryClient] = useState(
        () =>
            new QueryClient({
                defaultOptions: {
                    queries: {
                        staleTime: 10_000,
                        refetchOnWindowFocus: true,
                        retry: 1
                    }
                }
            })
    )

    useEffect(() => {
        // Invalidación selectiva por tipo de evento (evita tormentas de refetch global)
        const desuscribir = suscribirCambiosRealtime((evento) => {
            const tipo = evento?.tipo || ''
            if (
                tipo === 'reservas' ||
                tipo === 'reserva_nueva' ||
                tipo === 'reserva_actualizada' ||
                tipo === 'reserva_eliminada'
            ) {
                queryClient.invalidateQueries({ queryKey: ['disponibilidad-rango'] })
                queryClient.invalidateQueries({ queryKey: ['ocupados'] })
            } else if (tipo === 'config') {
                queryClient.invalidateQueries({ queryKey: ['config'] })
                queryClient.invalidateQueries({ queryKey: ['servicios'] })
                queryClient.invalidateQueries({ queryKey: ['disponibilidad-rango'] })
            } else if (tipo === 'servicios') {
                queryClient.invalidateQueries({ queryKey: ['servicios'] })
            } else if (tipo === 'media_actualizado') {
                queryClient.invalidateQueries({ queryKey: ['carousel'] })
                queryClient.invalidateQueries({ queryKey: ['reels'] })
            } else if (tipo === 'all') {
                queryClient.invalidateQueries({ queryKey: ['config'] })
                queryClient.invalidateQueries({ queryKey: ['servicios'] })
                queryClient.invalidateQueries({ queryKey: ['disponibilidad-rango'] })
                queryClient.invalidateQueries({ queryKey: ['ocupados'] })
            }
        })

        return () => {
            desuscribir()
        }
    }, [queryClient])

    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}
