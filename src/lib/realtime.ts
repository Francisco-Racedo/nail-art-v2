import { createClient } from '@/lib/supabase/client'

export type RealtimeSyncEvent = {
    tipo: 'reservas' | 'config' | 'reserva_nueva' | 'reserva_actualizada' | 'media_actualizado' | 'gift_card_actualizada' | 'all' | string
    detalle?: unknown
    ts: number
}

const REALTIME_CHANNEL_NAME = 'nail_art_live'
const LOCAL_BC_NAME = 'nail_art_sync'

const subscribers = new Set<(evento: RealtimeSyncEvent) => void>()
let sharedChannel: ReturnType<ReturnType<typeof createClient>['channel']> | null = null
let sharedBc: BroadcastChannel | null = null
let isConnected = false

function notifySubscribers(evento: RealtimeSyncEvent) {
    subscribers.forEach(cb => {
        try {
            cb(evento)
        } catch (err) {
            console.error('Error en callback de sincronización:', err)
        }
    })
}

function initSharedConnection() {
    if (typeof window === 'undefined' || isConnected) return
    isConnected = true

    // 1. Canal local BroadcastChannel para pestañas del mismo navegador
    try {
        if ('BroadcastChannel' in window && !sharedBc) {
            sharedBc = new BroadcastChannel(LOCAL_BC_NAME)
            sharedBc.onmessage = (event) => {
                if (event.data) {
                    notifySubscribers(event.data)
                }
            }
        }
    } catch {}

    // 2. Canal Supabase Realtime (SOLO LECTURA desde el navegador; solo el servidor publica broadcasts)
    try {
        const supabase = createClient()
        sharedChannel = supabase.channel(REALTIME_CHANNEL_NAME)

        sharedChannel
            .on('broadcast', { event: 'cambio_datos' }, ({ payload }) => {
                if (payload) {
                    notifySubscribers(payload as RealtimeSyncEvent)
                }
            })
            .subscribe()
    } catch (err) {
        console.warn('Error inicializando canal Realtime compartido:', err)
    }
}

/**
 * Emite un evento de sincronización ÚNICAMENTE entre pestañas locales del mismo navegador.
 * Los broadcasts remotos hacia otros dispositivos se emiten exclusivamente desde el servidor
 * (realtime-server.ts) para evitar spoofing o tormentas de invalidación desde clientes anónimos.
 */
export async function emitirCambioRealtime(tipo: string = 'reservas', detalle?: unknown) {
    if (typeof window === 'undefined') return

    const payload: RealtimeSyncEvent = {
        tipo,
        detalle,
        ts: Date.now()
    }

    try {
        if ('BroadcastChannel' in window) {
            const bc = new BroadcastChannel(LOCAL_BC_NAME)
            bc.postMessage(payload)
            bc.close()
        }
    } catch {}
}

/**
 * Suscribe un callback a cambios en tiempo real.
 */
export function suscribirCambiosRealtime(callback: (evento: RealtimeSyncEvent) => void) {
    if (typeof window === 'undefined') return () => {}

    subscribers.add(callback)
    initSharedConnection()

    return () => {
        subscribers.delete(callback)
    }
}
