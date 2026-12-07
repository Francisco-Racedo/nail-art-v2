import { redirect } from 'next/navigation'
import { createServiceClient } from '@/lib/supabase/service'
import { requireAdminUser } from '@/lib/auth-admin'
import RendimientoClient from '@/components/RendimientoClient'
import {
    getConfigCompleta,
    autoConfirmarPendientesVencidos,
    obtenerGiftCardsEmitidas
} from '@/lib/reservas-server'

export const dynamic = 'force-dynamic'

export default async function AdminRendimientoPage() {
    const { authorized } = await requireAdminUser()
    if (!authorized) {
        redirect('/admin/login')
    }

    const supabase = createServiceClient()
    const configData = await getConfigCompleta()

    await autoConfirmarPendientesVencidos(configData.minutos_autoconfirmacion)

    const PAGE_SIZE = 1000
    const todasLasReservas: any[] = []

    const cargarTodasReservas = async () => {
        let from = 0
        while (true) {
            const { data, error } = await supabase
                .from('reservas')
                .select(
                    'id, fecha, horario, nombre, celular, servicio, estado, estado_pago, metodo_pago, monto_sena, descuento_aplicado, mp_preference_id'
                )
                .order('fecha', { ascending: true })
                .order('horario', { ascending: true })
                .range(from, from + PAGE_SIZE - 1)

            if (error) {
                console.error('Error fetching reservas en Rendimiento:', error)
                break
            }
            if (!data || data.length === 0) break
            todasLasReservas.push(...data)
            if (data.length < PAGE_SIZE) break
            from += PAGE_SIZE
            // Tope de seguridad contra bucles infinitos (hasta 25.000 reservas)
            if (from >= 25000) break
        }
    }

    const [, giftCards] = await Promise.all([cargarTodasReservas(), obtenerGiftCardsEmitidas()])

    return (
        <div className="w-full">
            <RendimientoClient
                reservas={todasLasReservas}
                giftCards={giftCards}
                nombreNegocio={configData.nombre_negocio}
                plantillasWhatsapp={configData.plantillas_whatsapp}
            />
        </div>
    )
}
