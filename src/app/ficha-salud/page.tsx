import Link from 'next/link'
import { getConfigCompleta } from '@/lib/reservas-server'
import PlanillaSaludForm from '@/components/PlanillaSaludForm'

export const dynamic = 'force-dynamic'

export default async function FichaSaludPage({
    searchParams
}: {
    searchParams: Promise<{ codigo?: string; tel?: string; nombre?: string; editar?: string }>
}) {
    const sp = await searchParams
    const cfg = await getConfigCompleta()

    return (
        <main className="min-h-screen bg-[#FAF7F5] text-stone-900 py-8 px-4 sm:py-12">
            <div className="max-w-2xl mx-auto space-y-6">
                <div className="flex items-center justify-between gap-3">
                    <Link
                        href={sp.codigo ? `/mi-turno/${sp.codigo}` : '/'}
                        className="text-xs font-bold text-stone-500 hover:text-stone-800 transition"
                    >
                        ← {sp.codigo ? 'Volver a mi turno' : 'Volver al inicio'}
                    </Link>
                    <span className="text-[11px] font-bold uppercase tracking-widest text-rose-600">
                        {cfg.nombre_negocio}
                    </span>
                </div>

                <div className="text-center space-y-2">
                    <p className="text-xs font-extrabold uppercase tracking-widest text-rose-600">
                        Cuidado y Bioseguridad
                    </p>
                    <h1 className="text-2xl sm:text-3xl font-black text-stone-900">
                        Planilla Pre-Turno
                    </h1>
                    <p className="text-xs sm:text-sm text-stone-600 max-w-lg mx-auto leading-relaxed">
                        Completá tus antecedentes y el estado actual de tus manos y uñas. Esta ficha
                        es obligatoria para proteger tu salud y personalizar cada servicio de forma
                        segura.
                    </p>
                </div>

                <PlanillaSaludForm
                    codigoInicial={sp.codigo || ''}
                    telefonoInicial={sp.tel || ''}
                    nombreInicial={sp.nombre || ''}
                    forzarEdicion={sp.editar === '1'}
                    nombreNegocio={cfg.nombre_negocio}
                />
            </div>
        </main>
    )
}
