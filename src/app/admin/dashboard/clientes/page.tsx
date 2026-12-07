import { redirect } from 'next/navigation'
import { createServiceClient } from '@/lib/supabase/service'
import { requireAdminUser } from '@/lib/auth-admin'
import {
    autoConfirmarPendientesVencidos,
    construirFichasClientes,
    getConfigCompleta,
    obtenerFichasCRM,
    obtenerGiftCardsEmitidas,
    obtenerPlanillasSalud
} from '@/lib/reservas-server'
import { generarHorariosDisponibles } from '@/lib/utils'
import ClientesPanel from '@/components/admin/ClientesPanel'

export const dynamic = 'force-dynamic'

export default async function AdminClientesPage() {
    const { authorized } = await requireAdminUser()
    if (!authorized) {
        redirect('/admin/login')
    }

    const supabase = createServiceClient()
    const cfg = await getConfigCompleta()
    await autoConfirmarPendientesVencidos(cfg.minutos_autoconfirmacion)

    const PAGE_SIZE = 1000
    const todasLasReservas: any[] = []
    const cargarTodasReservas = async () => {
        let from = 0
        while (true) {
            const { data, error } = await supabase
                .from('reservas')
                .select('*')
                .order('fecha', { ascending: false })
                .order('horario', { ascending: false })
                .range(from, from + PAGE_SIZE - 1)
            if (error) {
                console.error('Error cargando reservas en Clientes:', error)
                break
            }
            if (!data || data.length === 0) break
            todasLasReservas.push(...data)
            if (data.length < PAGE_SIZE) break
            from += PAGE_SIZE
            if (from >= 25000) break
        }
    }

    const [, fichasCRM, planillasSalud, serviciosRes, giftCards] = await Promise.all([
        cargarTodasReservas(),
        obtenerFichasCRM(),
        obtenerPlanillasSalud(),
        supabase.from('servicios').select('*').order('id', { ascending: true }),
        obtenerGiftCardsEmitidas()
    ])

    const fichasMap = construirFichasClientes(
        todasLasReservas,
        fichasCRM,
        planillasSalud,
        giftCards
    )
    const clientes = Array.from(fichasMap.values()).sort((a, b) => {
        const novA = a.resumenSalud?.novedadesNoLeidas || 0
        const novB = b.resumenSalud?.novedadesNoLeidas || 0
        if (novA !== novB) return novB - novA
        if (a.esCumpleHoy !== b.esCumpleHoy) return a.esCumpleHoy ? -1 : 1
        if (a.esCumpleSemana !== b.esCumpleSemana) return a.esCumpleSemana ? -1 : 1
        if (a.necesitaService !== b.necesitaService) return a.necesitaService ? -1 : 1
        return b.completados - a.completados
    })

    const horariosBase = generarHorariosDisponibles(
        cfg.hora_inicio,
        cfg.hora_fin,
        cfg.intervalo_minutos
    )

    return (
        <div className="w-full animate-in fade-in duration-500">
            <div className="mb-6 pt-2 pb-6 border-b border-stone-200">
                <p className="text-rose-500 font-bold text-xs uppercase tracking-widest mb-2">
                    CRM de Manicuría • Fidelización y Cumpleaños
                </p>
                <h2 className="text-3xl font-black text-stone-900 mb-2">
                    Cartera y Ficha de Clientas
                </h2>
                <p className="text-stone-500 text-sm">
                    Historial de servicios, ficha técnica de uñas, alertas de service (+18 días),
                    cumpleaños y asignación rápida de turnos.
                </p>
            </div>

            <ClientesPanel
                clientes={clientes}
                nombreNegocio={cfg.nombre_negocio}
                horariosBase={horariosBase}
                servicios={serviciosRes.data || []}
                config={cfg}
            />
        </div>
    )
}
