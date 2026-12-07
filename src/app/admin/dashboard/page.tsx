import { redirect } from 'next/navigation'
import { createServiceClient } from '@/lib/supabase/service'
import { requireAdminUser } from '@/lib/auth-admin'
import AgendaCalendar from '@/components/AgendaCalendar'
import {
    getConfigCompleta,
    autoConfirmarPendientesVencidos,
    obtenerFichasCRM,
    obtenerPlanillasSalud,
    obtenerGiftCardsEmitidas
} from '@/lib/reservas-server'
import {
    formatearDuracionLegible,
    getAhoraArgentina,
    resumirDiasYHorarios
} from '@/lib/utils'

export const dynamic = 'force-dynamic'

export default async function AdminAgendaPage() {
    const { authorized } = await requireAdminUser()
    if (!authorized) {
        redirect('/admin/login')
    }

    const supabase = createServiceClient()
    const configData = await getConfigCompleta()

    // Ejecutar auto-confirmación de turnos pendientes que hayan superado la ventana máxima (10 min)
    await autoConfirmarPendientesVencidos(configData.minutos_autoconfirmacion)

    // Acotar ventana operativa SSR (últimos 90 días + futuros en hora Argentina)
    const corteDate = getAhoraArgentina()
    corteDate.setDate(corteDate.getDate() - 90)
    const fechaCorte90 = `${corteDate.getFullYear()}-${String(corteDate.getMonth() + 1).padStart(2, '0')}-${String(corteDate.getDate()).padStart(2, '0')}`

    const [reservasRes, fichasCRM, planillasSalud, giftCards] = await Promise.all([
        supabase
            .from('reservas')
            .select('*')
            .gte('fecha', fechaCorte90)
            .order('fecha', { ascending: true })
            .order('horario', { ascending: true }),
        obtenerFichasCRM(),
        obtenerPlanillasSalud(),
        obtenerGiftCardsEmitidas()
    ])

    if (reservasRes.error) {
        console.error('Error fetching reservas:', reservasRes.error)
    }

    const { horarioTexto } = resumirDiasYHorarios(
        configData.horario_semanal,
        configData.hora_inicio,
        configData.hora_fin
    )
    const duracionTexto = formatearDuracionLegible(configData.intervalo_minutos)

    return (
        <div className="w-full animate-in fade-in duration-500">
            <div className="mb-6 pt-2 pb-6 border-b border-stone-200">
                <p className="text-rose-500 font-bold text-xs uppercase tracking-widest mb-2">
                    Gestión Operativa
                </p>
                <h2 className="text-3xl font-black text-stone-900 mb-2">Agenda y Turnos</h2>
                <p className="text-stone-500 text-sm">
                    Turnos de {duracionTexto} ({horarioTexto}), confirmación en máx.{' '}
                    {configData.minutos_autoconfirmacion} min, reprogramaciones e imprevistos.
                </p>
            </div>

            <div className="mt-2">
                <AgendaCalendar
                    initialReservas={reservasRes.data || []}
                    config={configData}
                    fichasCRM={fichasCRM}
                    planillasSalud={planillasSalud}
                    giftCards={giftCards}
                />
            </div>
        </div>
    )
}
