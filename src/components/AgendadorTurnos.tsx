'use client'

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import { z } from 'zod'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { toast, Toaster } from 'sonner'
import Link from 'next/link'
import { Sparkles, Calendar, User, Cake, Phone, CheckCircle2, X } from 'lucide-react'
import CalendarioReserva from './CalendarioReserva'
import WhatsAppActionPrompt, { abrirWhatsAppSeguro } from './ui/WhatsAppActionPrompt'
import PlanillaSaludWidget from './PlanillaSaludWidget'
import ScrollReveal from './ui/ScrollReveal'
import { construirUrlWhatsApp, renderizarPlantillaWhatsApp } from '@/lib/whatsapp-templates'
import {
    getHorariosDelDia,
    formatearDuracionLegible,
    getHoyArgentina,
    getFinMesesSiguientesArgentina,
    ADICIONALES_CATALOGO,
    parsePrecioServicioBase,
    calcularTotalAdicionales,
    obtenerLabelsAdicionales,
    esServicioPrincipal,
    formatearOpcionServicio,
    formatearMilesARS,
    esFechaCalendarioValida
} from '../lib/utils'
import { CMSContenido, DEFAULT_CMS_CONTENIDO, mergeCMSContenido } from '../lib/cms-types'
import type { DisponibilidadDia } from '../lib/reservas-server'
import { suscribirCambiosRealtime } from '@/lib/realtime'

const FormVisitanteSchema = z.object({
    nombre: z
        .string()
        .min(3, 'Debe tener al menos 3 caracteres')
        .max(50, 'Máximo 50 caracteres')
        .regex(
            /^[a-zA-ZáéíóúÁÉÍÓÚüÜñÑ\s'-]+$/,
            'Solo se permiten letras, espacios, apóstrofe o guion'
        ),
    celular: z.string().min(8, 'El número de WhatsApp es muy corto'),
    fechaNacimiento: z
        .string()
        .refine(
            v => esFechaCalendarioValida(v),
            'Completá una fecha de nacimiento válida (día, mes y año)'
        ),
    servicio: z.string().min(1, 'El servicio es requerido'),
    metodoPago: z.enum(['mp', 'transferencia', 'local']).optional()
})

type FormData = z.infer<typeof FormVisitanteSchema>

interface Config {
    hora_inicio: string
    hora_fin: string
    intervalo_minutos: number | string
    nombre_negocio?: string
    whatsapp_numero?: string
    pagos_habilitados?: boolean
    minutos_autoconfirmacion?: number
    meses_visibles_cliente?: number
    cms?: any
}

interface Servicio {
    id: number
    nombre: string
    precio: number
    categoria: string
}

const DEFAULT_CONFIG: Config = {
    hora_inicio: '08:30',
    hora_fin: '20:00',
    intervalo_minutos: 90,
    nombre_negocio: 'Pintaditas Nails',
    whatsapp_numero: '5493813013850',
    pagos_habilitados: false,
    minutos_autoconfirmacion: 10,
    meses_visibles_cliente: 3
}

async function fetchConfig(): Promise<Config> {
    const res = await fetch('/api/config', { cache: 'no-store' })
    if (!res.ok) return DEFAULT_CONFIG
    return res.json()
}

async function fetchServicios(): Promise<Servicio[]> {
    const res = await fetch('/api/servicios', { cache: 'no-store' })
    if (!res.ok) throw new Error('Error al cargar servicios')
    return res.json()
}

const MESES_CORTO = [
    { val: '01', label: 'Enero' },
    { val: '02', label: 'Febrero' },
    { val: '03', label: 'Marzo' },
    { val: '04', label: 'Abril' },
    { val: '05', label: 'Mayo' },
    { val: '06', label: 'Junio' },
    { val: '07', label: 'Julio' },
    { val: '08', label: 'Agosto' },
    { val: '09', label: 'Septiembre' },
    { val: '10', label: 'Octubre' },
    { val: '11', label: 'Noviembre' },
    { val: '12', label: 'Diciembre' }
]

export default function AgendadorTurnos({ initialCms }: { initialCms?: CMSContenido }) {
    const queryClient = useQueryClient()
    const { data: config = DEFAULT_CONFIG } = useQuery({
        queryKey: ['config'],
        queryFn: fetchConfig,
        staleTime: 60_000
    })
    const { data: servicios = [] } = useQuery<Servicio[]>({
        queryKey: ['servicios'],
        queryFn: fetchServicios,
        staleTime: 60_000
    })

    const mesesVisibles = Number(config.meses_visibles_cliente) || 3
    const [hoy, setHoy] = useState(() => getHoyArgentina())
    const maxFecha = getFinMesesSiguientesArgentina(mesesVisibles)
    const [fecha, setFecha] = useState('')
    const [horario, setHorario] = useState<string | null>(null)
    const [adicionalesCliente, setAdicionalesCliente] = useState<string[]>([])
    const [loading, setLoading] = useState(false)
    const [submitted, setSubmitted] = useState(false)
    const [wppEstado, setWppEstado] = useState<'idle' | 'verificando' | 'enviado'>('idle')
    const [wppBloqueado, setWppBloqueado] = useState(false)
    const [montoAbonar, setMontoAbonar] = useState(0)
    const [reservaId, setReservaId] = useState<number | null>(null)
    const [codigoTurno, setCodigoTurno] = useState<string | null>(null)
    const [ultimoCodigoGuardado, setUltimoCodigoGuardado] = useState<string | null>(null)
    const [tieneVoucher, setTieneVoucher] = useState(false)
    const [detalleVoucher, setDetalleVoucher] = useState('')
    const [codigoGiftCard, setCodigoGiftCard] = useState('')
    const [validandoGc, setValidandoGc] = useState(false)
    const [gcError, setGcError] = useState<string | null>(null)
    const [gcTurnoExistente, setGcTurnoExistente] = useState<{
        reserva_codigo?: string
        fecha_turno?: string
        horario_turno?: string
    } | null>(null)
    const [gcValidada, setGcValidada] = useState<{
        id: string
        codigo: string
        para_nombre: string
        servicio: string
        es_a_eleccion: boolean
        adicionales: string[]
        adicionales_labels: string[]
        valido_hasta: string
        pagado: boolean
        cobro_pendiente_eleccion: boolean
    } | null>(null)
    const [aceptoPolitica, setAceptoPolitica] = useState(false)

    // Selectores de fecha de nacimiento compatibles 100% con iOS y Android (sin showPicker)
    const [nacDia, setNacDia] = useState('')
    const [nacMes, setNacMes] = useState('')
    const [nacAnio, setNacAnio] = useState('')

    const {
        register,
        handleSubmit,
        formState: { errors },
        watch,
        setValue,
        reset
    } = useForm<FormData>({
        resolver: zodResolver(FormVisitanteSchema),
        defaultValues: {
            nombre: '',
            celular: '',
            fechaNacimiento: '',
            servicio: '',
            metodoPago: 'local'
        }
    })

    const watchNombre = watch('nombre')
    const watchCelular = watch('celular')
    const watchServicio = watch('servicio')
    const watchMetodoPago = watch('metodoPago')

    const validarCodigoGiftCard = async (codigoRaw: string, silencioso = false) => {
        const cod = codigoRaw.trim().toUpperCase()
        if (!cod) {
            setGcValidada(null)
            setGcError(null)
            setGcTurnoExistente(null)
            return
        }
        setValidandoGc(true)
        setGcError(null)
        setGcTurnoExistente(null)
        try {
            const res = await fetch(
                `/api/gift-cards/validar?codigo=${encodeURIComponent(cod)}`,
                { cache: 'no-store' }
            )
            const data = await res.json()
            if (data.valida && data.giftCard) {
                const gc = data.giftCard
                setGcValidada(gc)
                setCodigoGiftCard(gc.codigo)
                setTieneVoucher(true)
                if (!watch('nombre')?.trim() && gc.para_nombre) {
                    setValue('nombre', gc.para_nombre, { shouldValidate: true })
                }
                if (!gc.es_a_eleccion && gc.servicio) {
                    const matchSrv = servicios.find(
                        (s: { nombre: string; precio: number }) =>
                            s.nombre.trim().toLowerCase() ===
                            gc.servicio.trim().toLowerCase()
                    )
                    if (matchSrv) {
                        setValue(
                            'servicio',
                            formatearOpcionServicio(matchSrv.nombre, matchSrv.precio),
                            { shouldValidate: true }
                        )
                    }
                }
                if (Array.isArray(gc.adicionales) && gc.adicionales.length > 0) {
                    setAdicionalesCliente(prev =>
                        Array.from(new Set([...prev, ...gc.adicionales]))
                    )
                }
                if (gc.valido_hasta && fecha && fecha > gc.valido_hasta) {
                    setFecha('')
                    setHorario(null)
                }
                if (!silencioso) {
                    toast.success(`Gift Card ${gc.codigo} validada correctamente 🎁`)
                }
            } else {
                setGcValidada(null)
                setGcError(data.motivo || 'No se pudo validar el código de Gift Card.')
                if (data.ya_tiene_turno && data.giftCard) {
                    setGcTurnoExistente({
                        reserva_codigo: data.giftCard.reserva_codigo,
                        fecha_turno: data.giftCard.fecha_turno,
                        horario_turno: data.giftCard.horario_turno
                    })
                }
                if (!silencioso) {
                    toast.error(data.motivo || 'Código de Gift Card inválido')
                }
            }
        } catch {
            setGcValidada(null)
            setGcError('Error de conexión al validar la Gift Card.')
        } finally {
            setValidandoGc(false)
        }
    }

    useEffect(() => {
        setHoy(getHoyArgentina())
        try {
            const saved = localStorage.getItem('ultimo_turno_codigo')
            if (saved) setUltimoCodigoGuardado(saved)
        } catch {}
        try {
            const params = new URLSearchParams(window.location.search)
            const gcParam = (params.get('giftcard') || params.get('voucher') || '').trim().toUpperCase()
            if (gcParam && /^GC-[A-Z0-9]{4,12}$/.test(gcParam)) {
                window.location.replace(`/canjear/${encodeURIComponent(gcParam)}`)
                return
            }
        } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    useEffect(() => {
        if (nacDia && nacMes && nacAnio) {
            setValue('fechaNacimiento', `${nacAnio}-${nacMes}-${nacDia}`, {
                shouldValidate: true
            })
        } else {
            setValue('fechaNacimiento', '', { shouldValidate: false })
        }
    }, [nacDia, nacMes, nacAnio, setValue])

    // Disponibilidad de los 2 meses (mes actual + mes siguiente) en una sola consulta
    const { data: rangoData, isFetching: loadingCalendario } = useQuery<{
        dias: Record<string, DisponibilidadDia>
    }>({
        queryKey: ['disponibilidad-rango', hoy, maxFecha],
        queryFn: async () => {
            const res = await fetch(
                `/api/disponibilidad?desde=${hoy}&hasta=${maxFecha}`,
                { cache: 'no-store' }
            )
            if (!res.ok) return { dias: {} }
            return res.json()
        },
        enabled: !!hoy && !!maxFecha,
        staleTime: 20_000,
        refetchOnWindowFocus: true
    })

    const disponibilidadPorDia = rangoData?.dias || {}
    const infoDiaSeleccionado = fecha ? disponibilidadPorDia[fecha] : undefined

    // Escuchar cambios en tiempo real desde el servidor (turnos, bloqueos, cancelaciones)
    useEffect(() => {
        const unsub = suscribirCambiosRealtime(evento => {
            if (
                [
                    'reservas',
                    'reserva_nueva',
                    'reserva_actualizada',
                    'reserva_eliminada',
                    'all'
                ].includes(evento.tipo)
            ) {
                queryClient.invalidateQueries({ queryKey: ['disponibilidad-rango'] })
                queryClient.invalidateQueries({ queryKey: ['ocupados'] })
            }
            if (evento.tipo === 'config' || evento.tipo === 'all') {
                queryClient.invalidateQueries({ queryKey: ['config'] })
                queryClient.invalidateQueries({ queryKey: ['disponibilidad-rango'] })
            }
        })
        return () => unsub()
    }, [queryClient])

    // Consulta puntual del día elegido para garantizar frescura inmediata
    const { data: diaPuntual } = useQuery({
        queryKey: ['ocupados', fecha],
        queryFn: async () => {
            if (!fecha) return null
            const res = await fetch(`/api/reservas/${fecha}?t=${Date.now()}`, {
                cache: 'no-store'
            })
            if (!res.ok) return null
            return res.json()
        },
        enabled: !!fecha,
        refetchOnWindowFocus: true
    })

    const horariosBase: string[] =
        diaPuntual?.horariosBase ||
        infoDiaSeleccionado?.horariosBase ||
        getHorariosDelDia(fecha, config as any).horarios

    const ocupados: { horario: string; estado: string }[] =
        diaPuntual?.ocupados || infoDiaSeleccionado?.ocupados || []

    const handleFechaChange = (val: string) => {
        setFecha(val)
        setHorario(null)
    }

    const handleLimpiarFormulario = () => {
        setFecha('')
        setHorario(null)
        setAdicionalesCliente([])
        setNacDia('')
        setNacMes('')
        setNacAnio('')
        setWppEstado('idle')
        setWppBloqueado(false)
        setAceptoPolitica(false)
        setTieneVoucher(false)
        setDetalleVoucher('')
        setReservaId(null)
        setCodigoTurno(null)
        reset()
    }

    const precioBaseElegido = parsePrecioServicioBase(watchServicio)
    const montoAdicionalesElegidos = calcularTotalAdicionales(adicionalesCliente)
    const totalEstimadoCliente = precioBaseElegido + montoAdicionalesElegidos
    const labelsAdicionalesElegidos = obtenerLabelsAdicionales(adicionalesCliente)

    async function onSubmit(data: FormData) {
        if (!fecha || !horario) {
            toast.error('Por favor seleccioná un día en el calendario y un horario disponible.')
            return
        }

        const politicaActiva = cms.reserva.politica_reserva
        if (
            politicaActiva?.visible !== false &&
            politicaActiva?.requerir_aceptacion !== false &&
            !aceptoPolitica
        ) {
            toast.error(
                'Por favor marcá la casilla confirmando que leíste y aceptás la Política de Reserva de Turnos y Seña.'
            )
            return
        }

        setLoading(true)
        try {
            const res = await fetch('/api/reservas', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    nombre: data.nombre,
                    servicio: data.servicio,
                    adicionales: adicionalesCliente,
                    fecha,
                    horario,
                    celular: data.celular,
                    fecha_nacimiento: data.fechaNacimiento,
                    metodo_pago: config.pagos_habilitados ? data.metodoPago || 'mp' : 'local',
                    acepto_politica: aceptoPolitica,
                    tiene_voucher: tieneVoucher || Boolean(gcValidada),
                    gift_card_codigo:
                        gcValidada?.codigo ||
                        (tieneVoucher && /^GC-[A-Z0-9]{4,12}$/i.test(codigoGiftCard.trim())
                            ? codigoGiftCard.trim().toUpperCase()
                            : undefined),
                    detalle_voucher: tieneVoucher ? detalleVoucher.trim().slice(0, 200) : undefined
                })
            })
            const result = await res.json()
            setLoading(false)

            if (res.ok) {
                if (config.pagos_habilitados && result.initPoint) {
                    try {
                        const mpUrl = new URL(result.initPoint)
                        if (
                            mpUrl.protocol === 'https:' &&
                            (mpUrl.hostname.endsWith('.mercadopago.com.ar') ||
                                mpUrl.hostname.endsWith('.mercadopago.com'))
                        ) {
                            window.location.href = mpUrl.toString()
                            return
                        }
                    } catch {
                        // URL de pago inválida
                    }
                }
                setSubmitted(true)
                setReservaId(result.id ?? null)
                setCodigoTurno(result.codigo ?? null)
                if (result.codigo) {
                    try {
                        localStorage.setItem('ultimo_turno_codigo', result.codigo)
                        setUltimoCodigoGuardado(result.codigo)
                    } catch {}
                }
                if (result.montoSena) setMontoAbonar(result.montoSena)
                queryClient.invalidateQueries({ queryKey: ['disponibilidad-rango'] })
                queryClient.invalidateQueries({ queryKey: ['ocupados', fecha] })
                toast.success('¡Solicitud de turno registrada!')
            } else {
                if (result.codigoExistente) {
                    setUltimoCodigoGuardado(result.codigoExistente)
                }
                toast.error(result.error || 'No se pudo registrar la reserva')
            }
        } catch {
            setLoading(false)
            toast.error('Error de conexión. Intentá nuevamente.')
        }
    }

    function getWhatsappPayload(): { url: string; texto: string } {
        const negocio = config.nombre_negocio || DEFAULT_CONFIG.nombre_negocio
        const numero = config.whatsapp_numero || DEFAULT_CONFIG.whatsapp_numero || ''
        const fechaLatam = fecha.split('-').reverse().join('/')
        const origin = typeof window !== 'undefined' ? window.location.origin : ''
        const linkSeguimiento = codigoTurno
            ? `\n📲 *Seguimiento:* ${origin}/mi-turno/${codigoTurno}`
            : ''
        const lineaAdicionales =
            labelsAdicionalesElegidos.length > 0
                ? `\n• ✨ *Adicionales:* ${labelsAdicionalesElegidos.join(', ')} (+$${montoAdicionalesElegidos.toLocaleString('es-AR')})`
                : ''
        const esConGiftCard = Boolean(gcValidada || tieneVoucher)
        const lineaTotal =
            !esConGiftCard && totalEstimadoCliente > 0
                ? `\n• 💰 *Total estimado:* $${totalEstimadoCliente.toLocaleString('es-AR')}`
                : ''
        const lineaVoucher = esConGiftCard
            ? `\n• 🎁 *Modalidad:* Gift Card ${gcValidada?.codigo || codigoGiftCard || 'Voucher de Regalo'} (Cubierto por regalo${detalleVoucher ? ` · ${detalleVoucher}` : ''})`
            : ''

        const msg =
            config.pagos_habilitados && watchMetodoPago === 'transferencia'
                ? `*NUEVO TURNO - COMPROBANTE*\n\nHola! Hice una reserva para ${watchServicio} a nombre de ${watchNombre}.${lineaAdicionales}${lineaTotal}${lineaVoucher}\nAdjunto comprobante por $${montoAbonar.toLocaleString('es-AR')}.\n\nDía: ${fechaLatam} a las ${horario} hs.${linkSeguimiento}\n¿Me envían confirmación? 💅`
                : renderizarPlantillaWhatsApp(
                      'solicitud_web_turno',
                      {
                          nombre: watchNombre,
                          negocio: negocio || 'Pintaditas Nails',
                          servicio: watchServicio,
                          adicionales: lineaAdicionales,
                          total: `${lineaTotal}${lineaVoucher}`,
                          fecha: fechaLatam,
                          horario: horario || '',
                          link: linkSeguimiento
                      },
                      (config as any)?.plantillas_whatsapp
                  )
        return {
            url: construirUrlWhatsApp(numero, msg),
            texto: msg
        }
    }

    function getWhatsapp() {
        return getWhatsappPayload().url
    }

    function getCalendar() {
        const [y, mo, d] = fecha.split('-')
        const [h, mi] = (horario ?? '10:00').split(':')
        const intervalo = Number(config.intervalo_minutos) || 90
        const negocio = config.nombre_negocio || DEFAULT_CONFIG.nombre_negocio
        const ubicacion = cms.footer?.ubicacion || 'Lules, Tucumán'
        const start = new Date(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi))
        const end = new Date(start.getTime() + intervalo * 60000)
        const fmt = (dt: Date) => {
            const yr = dt.getFullYear()
            const m = String(dt.getMonth() + 1).padStart(2, '0')
            const dStr = String(dt.getDate()).padStart(2, '0')
            const hr = String(dt.getHours()).padStart(2, '0')
            const min = String(dt.getMinutes()).padStart(2, '0')
            const s = String(dt.getSeconds()).padStart(2, '0')
            return `${yr}${m}${dStr}T${hr}${min}${s}`
        }
        return `https://calendar.google.com/calendar/r/eventedit?text=Turno+${encodeURIComponent(negocio!)}&dates=${fmt(start)}/${fmt(end)}&ctz=America/Argentina/Buenos_Aires&details=${encodeURIComponent('Turno para ' + watchServicio)}&location=${encodeURIComponent(ubicacion)}`
    }

    const grupos: Record<string, Servicio[]> = {}
    servicios
        .filter((s: Servicio) => esServicioPrincipal(s))
        .forEach((s: Servicio) => {
            if (!grupos[s.categoria]) grupos[s.categoria] = []
            grupos[s.categoria].push(s)
        })

    const aniosDisponibles: number[] = []
    const anioActual = new Date().getFullYear()
    for (let y = anioActual - 12; y >= 1940; y--) {
        aniosDisponibles.push(y)
    }

    const cmsRaw = config?.cms || initialCms
    const cms = cmsRaw ? mergeCMSContenido(cmsRaw) : DEFAULT_CMS_CONTENIDO
    if (!cms.reserva.visible) return null

    return (
        <section
            id="reserva"
            className="py-20 md:py-24 bg-gradient-to-b from-[#F7ECE6] via-[#FAF2EE] to-[#FAF6F2] relative overflow-hidden border-t border-rose-200/40"
        >
            <Toaster position="top-center" richColors />

            {/* Orbes decorativos optimizados para rendimiento móvil */}
            <div className="hidden md:block absolute -top-20 -left-10 w-[500px] h-[500px] bg-rose-200/40 rounded-full blur-[90px] pointer-events-none z-0" />
            <div className="hidden md:block absolute -bottom-20 -right-10 w-[500px] h-[500px] bg-amber-200/35 rounded-full blur-[90px] pointer-events-none z-0" />

            <div className="container mx-auto px-4 sm:px-6 max-w-5xl relative z-10">
                <ScrollReveal variant="texto" className="text-center mb-10 md:mb-14">
                    {cms.reserva.badge && (
                        <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-rose-100/80 border border-rose-200 text-rose-700 text-[10px] font-bold uppercase tracking-[0.25em] mb-3">
                            <Sparkles className="w-3 h-3" /> {cms.reserva.badge}
                        </div>
                    )}
                    <h2
                        className="font-editorial text-4xl sm:text-5xl md:text-6xl font-semibold mb-4 text-[#231C19] tracking-tight"
                    >
                        {cms.reserva.titulo || 'Agenda tu Turno'}
                    </h2>
                    <p className="text-stone-600 max-w-lg mx-auto font-normal tracking-wide text-sm sm:text-base">
                        {cms.reserva.subtitulo}
                    </p>
                    {ultimoCodigoGuardado && !submitted && !tieneVoucher && !gcValidada && (
                        <div className="mt-4 inline-flex items-center gap-2 bg-white/95 border border-rose-200 px-4 py-2 rounded-full shadow-sm text-xs sm:text-sm text-stone-700">
                            <span>💅 ¿Ya reservaste un turno?</span>
                            <Link
                                href={`/mi-turno/${ultimoCodigoGuardado}`}
                                className="font-bold text-rose-600 underline hover:text-rose-700"
                            >
                                Ver estado o reprogramar →
                            </Link>
                        </div>
                    )}
                </ScrollReveal>

                {/* Tarjeta Destacada: Política de Reserva de Turnos y Seña */}
                {cms.reserva.politica_reserva?.visible !== false && !submitted && (
                    <ScrollReveal
                        variant="tarjeta"
                        className="mb-8 md:mb-10 bg-white/95 backdrop-blur-md rounded-3xl border border-rose-200/90 shadow-lg shadow-rose-900/5 p-5 sm:p-7"
                    >
                        <div className="text-center mb-5">
                            <h3 className="font-editorial text-lg sm:text-2xl font-bold text-[#231C19] tracking-wide">
                                💕 {cms.reserva.politica_reserva.titulo} 💕
                            </h3>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 mb-5">
                            <div className="bg-rose-50/70 border border-rose-200/80 rounded-2xl p-4 flex items-start gap-3">
                                <span className="text-xl shrink-0 leading-none mt-0.5">💳</span>
                                <p className="text-xs sm:text-[13px] text-stone-700 leading-relaxed font-medium">
                                    {cms.reserva.politica_reserva.punto_sena}
                                </p>
                            </div>
                            <div className="bg-amber-50/60 border border-amber-200/80 rounded-2xl p-4 flex items-start gap-3">
                                <span className="text-xl shrink-0 leading-none mt-0.5">✨</span>
                                <p className="text-xs sm:text-[13px] text-stone-700 leading-relaxed font-medium">
                                    {cms.reserva.politica_reserva.punto_reprogramacion}
                                </p>
                            </div>
                            <div className="bg-red-50/60 border border-red-200/80 rounded-2xl p-4 flex items-start gap-3">
                                <span className="text-xl shrink-0 leading-none mt-0.5">⚠️</span>
                                <p className="text-xs sm:text-[13px] text-stone-700 leading-relaxed font-medium">
                                    {cms.reserva.politica_reserva.punto_inasistencia}
                                </p>
                            </div>
                        </div>

                        <div className="bg-gradient-to-r from-rose-50/90 via-pink-50/70 to-amber-50/70 border border-rose-200/70 rounded-2xl px-4 py-3 text-center">
                            <p className="text-xs sm:text-[13px] text-stone-700 leading-relaxed">
                                {cms.reserva.politica_reserva.nota_cierre}
                            </p>
                            {cms.reserva.politica_reserva.firma && (
                                <p className="font-editorial italic text-sm font-bold text-rose-700 mt-1">
                                    — {cms.reserva.politica_reserva.firma}
                                </p>
                            )}
                        </div>
                    </ScrollReveal>
                )}

                <div className="grid grid-cols-1 md:grid-cols-5 gap-6 md:gap-8">
                    {/* Panel 1: Calendario y Grilla de Horarios */}
                    {!submitted && (
                        <motion.div
                            initial={{ opacity: 0, y: 18 }}
                            whileInView={{ opacity: 1, y: 0 }}
                            viewport={{ once: false, amount: 'some' }}
                            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                            className="glass-editorial relative z-10 rounded-[2rem] p-5 sm:p-7 md:col-span-2 flex flex-col"
                        >
                            <h3
                                className="font-editorial text-2xl font-bold tracking-wide mb-4 text-[#231C19] flex items-center gap-2.5 border-b border-rose-200/60 pb-3"
                            >
                                <span className="w-7 h-7 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center text-xs font-sans font-bold">
                                    01
                                </span>
                                <Calendar className="w-4 h-4 text-rose-500" />
                                Fecha y Horario
                            </h3>

                            <CalendarioReserva
                                fechaSeleccionada={fecha}
                                onSelectFecha={handleFechaChange}
                                disponibilidadPorDia={disponibilidadPorDia}
                                hoy={hoy}
                                maxFecha={
                                    gcValidada?.valido_hasta && gcValidada.valido_hasta < maxFecha
                                        ? gcValidada.valido_hasta
                                        : maxFecha
                                }
                                mesesVisibles={mesesVisibles}
                                loading={loadingCalendario}
                            />

                            <h3 className="block text-[#2C2421]/85 text-sm mb-2.5 font-semibold mt-5">
                                Horarios Disponibles (turnos de {formatearDuracionLegible(config.intervalo_minutos)})
                            </h3>

                            {fecha ? (
                                <>
                                    <div className="mb-2.5 text-xs font-semibold text-stone-700 bg-white/70 px-3 py-1.5 rounded-lg inline-flex items-center justify-between">
                                        <span>
                                            📅 Día seleccionado:{' '}
                                            <strong>{fecha.split('-').reverse().join('/')}</strong>
                                        </span>
                                        {infoDiaSeleccionado?.motivo && (
                                            <span className="text-amber-700">
                                                • {infoDiaSeleccionado.motivo}
                                            </span>
                                        )}
                                    </div>
                                    <div className="grid grid-cols-3 gap-2.5">
                                        {horariosBase.map(h => {
                                            const ocupadoInfo = ocupados.find(
                                                (o: { horario: string; estado: string }) =>
                                                    o.horario.substring(0, 5) === h
                                            )
                                            const isSelected = horario === h
                                            const estado = ocupadoInfo
                                                ? ocupadoInfo.estado || 'pendiente'
                                                : 'disponible'

                                            const ESTILOS_HORARIO: Record<string, string> = {
                                                selected:
                                                    'bg-gradient-to-r from-fuchsia-600 to-orange-500 text-white font-bold shadow-md border-transparent scale-[1.03]',
                                                disponible:
                                                    'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100 shadow-sm',
                                                pendiente:
                                                    'bg-orange-100 text-orange-800 border-orange-300 opacity-85 cursor-not-allowed',
                                                confirmado:
                                                    'bg-stone-200 text-stone-500 border-stone-300 cursor-not-allowed line-through',
                                                completado:
                                                    'bg-stone-200 text-stone-500 border-stone-300 cursor-not-allowed line-through'
                                            }

                                            const btnClasses = isSelected
                                                ? ESTILOS_HORARIO.selected
                                                : ESTILOS_HORARIO[estado] || ESTILOS_HORARIO.pendiente

                                            return (
                                                <button
                                                    key={h}
                                                    type="button"
                                                    disabled={!!ocupadoInfo}
                                                    onClick={() => setHorario(h)}
                                                    className={`min-h-[46px] py-2.5 px-2 flex items-center justify-center gap-1 text-sm rounded-xl transition-all duration-200 border font-semibold ${btnClasses}`}
                                                >
                                                    {h}
                                                    {(estado === 'confirmado' ||
                                                        estado === 'completado') && <span>🔒</span>}
                                                </button>
                                            )
                                        })}
                                    </div>
                                    <div className="flex flex-wrap gap-3 text-xs justify-center mt-4 text-stone-600 font-medium">
                                        <div className="flex items-center gap-1.5">
                                            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />{' '}
                                            Disponible
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                            <span className="w-2.5 h-2.5 rounded-full bg-orange-300" />{' '}
                                            Pendiente
                                        </div>
                                        <div className="flex items-center gap-1.5">🔒 Confirmado</div>
                                    </div>
                                </>
                            ) : (
                                <div className="bg-white/60 border border-pink-100 text-[#2C2421]/60 text-sm p-4 rounded-xl text-center font-medium mt-1 flex-grow flex items-center justify-center min-h-[96px]">
                                    Tocá un día disponible en el calendario para elegir tu horario
                                </div>
                            )}
                        </motion.div>
                    )}

                    {/* Panel 2: Formulario de Datos del Cliente */}
                    <motion.div
                        initial={{ opacity: 0, y: 18 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: false, amount: 'some' }}
                        transition={{ duration: 0.55, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
                        className={`glass-editorial relative z-10 rounded-[2rem] p-6 sm:p-8 md:p-10 transition-all duration-300 ${
                            submitted ? 'md:col-span-5 max-w-2xl mx-auto w-full' : 'md:col-span-3'
                        }`}
                    >
                        <h3
                            className="font-editorial text-2xl font-bold tracking-wide mb-6 text-[#231C19] flex items-center gap-2.5 border-b border-rose-200/60 pb-3"
                        >
                            <span className="w-7 h-7 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center text-xs font-sans font-bold">
                                02
                            </span>
                            <User className="w-4 h-4 text-rose-500" />
                            Tus Datos de Reserva
                        </h3>

                        {submitted ? (
                            <div className="bg-white/95 rounded-2xl p-6 sm:p-8 text-center shadow-lg border border-pink-200">
                                <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-100 border border-amber-300 text-amber-800 text-xs font-bold uppercase tracking-wider mb-4">
                                    ⏳ Estado: Pendiente de Confirmación
                                </div>

                                <div
                                    className="font-bold mb-2 text-2xl sm:text-3xl bg-gradient-to-r from-pink-600 to-orange-500 bg-clip-text text-transparent"
                                    style={{ fontFamily: 'serif' }}
                                >
                                    ¡Solicitud de Turno Registrada!
                                </div>

                                <p className="text-sm text-stone-600 max-w-md mx-auto mb-4 leading-relaxed">
                                    Tu horario del{' '}
                                    <strong>{fecha.split('-').reverse().join('/')}</strong> a las{' '}
                                    <strong>{horario} hs</strong> ya quedó reservado para vos. Recibirás
                                    la confirmación en un máximo de{' '}
                                    <strong>{config.minutos_autoconfirmacion || 10} minutos</strong>.
                                </p>

                                {totalEstimadoCliente > 0 && (
                                    <div className="bg-stone-50 border border-stone-200 rounded-2xl p-4 mb-5 max-w-md mx-auto text-left">
                                        <p className="text-xs font-bold text-stone-800">
                                            💅 {watchServicio}
                                        </p>
                                        {labelsAdicionalesElegidos.length > 0 && (
                                            <p className="text-xs text-rose-700 font-semibold mt-1">
                                                ✨ Adicionales: {labelsAdicionalesElegidos.join(', ')} (+$
                                                {montoAdicionalesElegidos.toLocaleString('es-AR')})
                                            </p>
                                        )}
                                        <p className="text-sm font-black text-stone-900 mt-2 pt-2 border-t border-stone-200 flex items-center justify-between">
                                            <span>Total estimado del turno:</span>
                                            <span className="text-rose-600 text-base">
                                                ${totalEstimadoCliente.toLocaleString('es-AR')}
                                            </span>
                                        </p>
                                    </div>
                                )}

                                {codigoTurno && (
                                    <div className="bg-rose-50/80 border border-pink-200 rounded-2xl p-4 mb-6 text-left max-w-md mx-auto">
                                        <p className="text-xs font-bold uppercase tracking-wider text-pink-600 mb-1">
                                            🔗 Seguimiento en vivo y autogestión
                                        </p>
                                        <p className="text-xs text-stone-600 mb-3">
                                            Desde tu enlace personal podés ver la cuenta regresiva de
                                            confirmación en tiempo real o reprogramar tu turno si tenés
                                            un imprevisto:
                                        </p>
                                        <Link
                                            href={`/mi-turno/${codigoTurno}`}
                                            className="w-full inline-flex items-center justify-center gap-2 bg-white border border-pink-300 hover:bg-pink-50 text-pink-700 font-bold py-2.5 px-4 rounded-xl text-sm shadow-sm transition"
                                        >
                                            Ver estado de mi turno en vivo →
                                        </Link>
                                    </div>
                                )}

                                <PlanillaSaludWidget
                                    celular={watchCelular}
                                    nombre={watchNombre}
                                    codigoTurno={codigoTurno || undefined}
                                    className="mb-6 max-w-md mx-auto"
                                />

                                <div className="flex flex-col sm:flex-row gap-3 justify-center">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            const { url } = getWhatsappPayload()
                                            const { bloqueado } = abrirWhatsAppSeguro(url)
                                            setWppBloqueado(bloqueado)
                                            setWppEstado('verificando')
                                        }}
                                        className={`py-3.5 px-7 rounded-full font-bold transition-all shadow-md hover:shadow-lg min-h-[48px] flex items-center justify-center cursor-pointer ${
                                            wppEstado === 'enviado'
                                                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                                : 'bg-gradient-to-r from-pink-500 to-orange-500 text-white'
                                        }`}
                                    >
                                        {wppEstado === 'enviado'
                                            ? '✓ Aviso enviado por WhatsApp (Volver a abrir)'
                                            : 'Enviar aviso por WhatsApp'}
                                    </button>
                                    <a
                                        href={getCalendar()}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="bg-white border border-stone-200 hover:bg-stone-50 text-stone-700 py-3.5 px-7 rounded-full font-semibold transition-all shadow-sm min-h-[48px] flex items-center justify-center"
                                    >
                                        Agendar en Google Calendar
                                    </a>
                                </div>

                                {wppEstado === 'verificando' && (
                                    <div className="max-w-lg mx-auto mt-2">
                                        <WhatsAppActionPrompt
                                            isOpen={true}
                                            titulo="Aviso de Turno"
                                            destinatario={
                                                config.nombre_negocio || DEFAULT_CONFIG.nombre_negocio
                                            }
                                            wppUrl={getWhatsappPayload().url}
                                            mensajeTexto={getWhatsappPayload().texto}
                                            popupBloqueado={wppBloqueado}
                                            confirmLabel="✓ Ya lo envié"
                                            cancelLabel="✕ No se envió"
                                            onConfirm={() => setWppEstado('enviado')}
                                            onCancel={() => setWppEstado('idle')}
                                        />
                                    </div>
                                )}

                                <button
                                    type="button"
                                    onClick={() => {
                                        setSubmitted(false)
                                        handleLimpiarFormulario()
                                        setMontoAbonar(0)
                                    }}
                                    className="mt-7 text-stone-500 text-sm hover:text-pink-600 transition font-medium underline underline-offset-4"
                                >
                                    Solicitar otro turno
                                </button>
                                {reservaId && (
                                    <p className="text-xs text-stone-400 mt-3">
                                        Solicitud Nº {reservaId}
                                    </p>
                                )}
                            </div>
                        ) : (
                            <form onSubmit={handleSubmit(onSubmit)} className="grid grid-cols-1 gap-4">
                                <div>
                                    <label htmlFor="nombre" className="flex items-center gap-1.5 text-[#231C19] text-xs uppercase tracking-wider mb-1.5 font-bold">
                                        <User className="w-3.5 h-3.5 text-rose-500" /> Nombre y Apellido
                                    </label>
                                    <input
                                        id="nombre"
                                        type="text"
                                        autoComplete="name"
                                        {...register('nombre')}
                                        placeholder="Ej: María Gómez"
                                        className="w-full p-3.5 text-base bg-white/95 text-stone-800 border border-rose-200/80 rounded-xl placeholder-stone-400 focus:bg-white focus:outline-none focus:border-rose-500 focus:ring-4 focus:ring-rose-200/40 transition-all shadow-sm"
                                    />
                                    {errors.nombre && (
                                        <p className="text-red-600 font-bold text-xs mt-1">
                                            {errors.nombre.message}
                                        </p>
                                    )}
                                </div>

                                {/* Fecha de nacimiento compatible con Android e iPhone */}
                                <div>
                                    <label htmlFor="nacDia" className="flex items-center gap-1.5 text-[#231C19] text-xs uppercase tracking-wider mb-1.5 font-bold">
                                        <Cake className="w-3.5 h-3.5 text-rose-500" /> Fecha de Nacimiento{' '}
                                        <span className="text-rose-600 text-[11px] font-normal normal-case">
                                            (🎂 para promos de cumpleaños)
                                        </span>
                                    </label>
                                    <input type="hidden" id="fechaNacimiento" {...register('fechaNacimiento')} />
                                    <div className="grid grid-cols-3 gap-2">
                                        <select
                                            id="nacDia"
                                            name="nacDia"
                                            autoComplete="bday-day"
                                            aria-label="Día de nacimiento"
                                            value={nacDia}
                                            onChange={e => setNacDia(e.target.value)}
                                            className="w-full p-3.5 text-base bg-white/95 text-stone-800 border border-pink-200 rounded-xl focus:outline-none focus:border-pink-500 shadow-sm min-h-[48px]"
                                        >
                                            <option value="">Día</option>
                                            {Array.from({ length: 31 }, (_, i) => {
                                                const v = String(i + 1).padStart(2, '0')
                                                return (
                                                    <option key={v} value={v}>
                                                        {i + 1}
                                                    </option>
                                                )
                                            })}
                                        </select>
                                        <select
                                            id="nacMes"
                                            name="nacMes"
                                            autoComplete="bday-month"
                                            aria-label="Mes de nacimiento"
                                            value={nacMes}
                                            onChange={e => setNacMes(e.target.value)}
                                            className="w-full p-3.5 text-base bg-white/95 text-stone-800 border border-pink-200 rounded-xl focus:outline-none focus:border-pink-500 shadow-sm min-h-[48px]"
                                        >
                                            <option value="">Mes</option>
                                            {MESES_CORTO.map(m => (
                                                <option key={m.val} value={m.val}>
                                                    {m.label}
                                                </option>
                                            ))}
                                        </select>
                                        <select
                                            id="nacAnio"
                                            name="nacAnio"
                                            autoComplete="bday-year"
                                            aria-label="Año de nacimiento"
                                            value={nacAnio}
                                            onChange={e => setNacAnio(e.target.value)}
                                            className="w-full p-3.5 text-base bg-white/95 text-stone-800 border border-pink-200 rounded-xl focus:outline-none focus:border-pink-500 shadow-sm min-h-[48px]"
                                        >
                                            <option value="">Año</option>
                                            {aniosDisponibles.map(y => (
                                                <option key={y} value={String(y)}>
                                                    {y}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                    {errors.fechaNacimiento && (
                                        <p className="text-red-600 font-bold text-xs mt-1">
                                            {errors.fechaNacimiento.message}
                                        </p>
                                    )}
                                </div>

                                <div>
                                    <label htmlFor="celular" className="flex items-center gap-1.5 text-[#231C19] text-xs uppercase tracking-wider mb-1.5 font-bold">
                                        <Phone className="w-3.5 h-3.5 text-rose-500" /> WhatsApp (sin 0 ni 15)
                                    </label>
                                    <input
                                        id="celular"
                                        type="tel"
                                        autoComplete="tel"
                                        inputMode="numeric"
                                        {...register('celular', {
                                            onChange: e =>
                                                setValue(
                                                    'celular',
                                                    e.target.value.replace(/\D/g, '')
                                                )
                                        })}
                                        placeholder="Ej: 3814556677"
                                        minLength={8}
                                        className="w-full p-3.5 text-base bg-white/95 text-stone-800 border border-rose-200/80 rounded-xl placeholder-stone-400 focus:bg-white focus:outline-none focus:border-rose-500 focus:ring-4 focus:ring-rose-200/40 transition-all shadow-sm"
                                    />
                                    {errors.celular && (
                                        <p className="text-red-600 font-bold text-xs mt-1">
                                            {errors.celular.message}
                                        </p>
                                    )}
                                </div>

                                <div>
                                    <label htmlFor="servicio" className="flex items-center gap-1.5 text-[#231C19] text-xs uppercase tracking-wider mb-1.5 font-bold">
                                        <Sparkles className="w-3.5 h-3.5 text-rose-500" /> Servicio Principal a realizar
                                    </label>
                                    <select
                                        id="servicio"
                                        {...register('servicio')}
                                        className="w-full p-3.5 text-base bg-white/95 text-stone-800 border border-pink-200 rounded-xl focus:bg-white focus:outline-none focus:border-pink-500 focus:ring-4 focus:ring-pink-200/50 transition-all shadow-sm min-h-[48px]"
                                    >
                                        <option value="">Elegí un servicio...</option>
                                        {Object.keys(grupos).map(cat => (
                                            <optgroup
                                                key={cat}
                                                label={cat.toUpperCase()}
                                                className="bg-white text-pink-500 font-bold"
                                            >
                                                {grupos[cat].map(s => {
                                                    const val = formatearOpcionServicio(
                                                        s.nombre,
                                                        s.precio
                                                    )
                                                    return (
                                                        <option
                                                            key={s.id}
                                                            value={val}
                                                            className="text-stone-800 font-medium bg-white"
                                                        >
                                                            {val}
                                                        </option>
                                                    )
                                                })}
                                            </optgroup>
                                        ))}
                                    </select>
                                    {errors.servicio && (
                                        <p className="text-red-600 font-bold text-xs mt-1">
                                            {errors.servicio.message}
                                        </p>
                                    )}
                                </div>

                                {/* Selector opcional de Adicionales / Nail Art / Retirado para la clienta */}
                                <div className="bg-white/80 border border-rose-200/70 rounded-2xl p-4 shadow-sm">
                                    <div className="flex items-center justify-between gap-2 mb-1.5">
                                        <label htmlFor="adicionales-select" className="text-[#231C19] text-xs uppercase tracking-wider font-bold flex items-center gap-1.5">
                                            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                                            ¿Deseás agregar algún Adicional o Retirado?
                                        </label>
                                        <span className="text-[11px] font-semibold text-stone-400">
                                            Opcional
                                        </span>
                                    </div>
                                    <select
                                        id="adicionales-select"
                                        value=""
                                        onChange={e => {
                                            const val = e.target.value
                                            if (!val) return
                                            if (val === '__clear__') {
                                                setAdicionalesCliente([])
                                                return
                                            }
                                            setAdicionalesCliente(prev =>
                                                prev.includes(val)
                                                    ? prev.filter(x => x !== val)
                                                    : [...prev, val]
                                            )
                                        }}
                                        className="w-full p-3.5 text-base bg-white/95 text-stone-800 border border-rose-200/80 rounded-xl focus:bg-white focus:outline-none focus:border-rose-500 focus:ring-4 focus:ring-rose-200/40 transition-all shadow-sm min-h-[48px]"
                                    >
                                        <option value="">
                                            {adicionalesCliente.length === 0
                                                ? 'Sin adicionales (Tocá para elegir...)'
                                                : `✓ ${
                                                      adicionalesCliente.length === 1
                                                          ? labelsAdicionalesElegidos[0]
                                                          : `${adicionalesCliente.length} adicionales agregados`
                                                  } (Tocá para sumar o quitar)`}
                                        </option>
                                        {adicionalesCliente.length > 0 && (
                                            <option value="__clear__" className="text-rose-600 font-bold">
                                                ✕ Sin adicionales (Quitar selección)
                                            </option>
                                        )}
                                        {ADICIONALES_CATALOGO.filter(
                                            ad => ad.id !== 'retirado_otro'
                                        ).map(ad => {
                                            const activo = adicionalesCliente.includes(ad.id)
                                            return (
                                                <option key={ad.id} value={ad.id}>
                                                    {activo ? '✓ ' : '+ '}
                                                    {ad.label} (+${ad.precio.toLocaleString('es-AR')})
                                                    {activo ? ' — (Agregado)' : ''}
                                                </option>
                                            )
                                        })}
                                    </select>

                                    {adicionalesCliente.length > 0 && (
                                        <div className="flex flex-wrap gap-1.5 mt-2.5">
                                            {ADICIONALES_CATALOGO.filter(ad =>
                                                adicionalesCliente.includes(ad.id)
                                            ).map(ad => (
                                                <span
                                                    key={ad.id}
                                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold bg-gradient-to-r from-rose-500 to-orange-500 text-white shadow-2xs"
                                                >
                                                    <span>
                                                        {ad.label} (+${ad.precio.toLocaleString('es-AR')})
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            setAdicionalesCliente(prev =>
                                                                prev.filter(x => x !== ad.id)
                                                            )
                                                        }
                                                        title="Quitar adicional"
                                                        className="hover:bg-black/15 rounded-full p-0.5 transition cursor-pointer"
                                                    >
                                                        <X className="w-3 h-3" />
                                                    </button>
                                                </span>
                                            ))}
                                        </div>
                                    )}

                                    {/* Resumen en vivo del importe total estimado */}
                                    {(precioBaseElegido > 0 ||
                                        montoAdicionalesElegidos > 0) && (
                                        <div className="mt-3.5 pt-3 border-t border-rose-100 flex flex-col gap-1">
                                            <div className="flex items-center justify-between text-xs text-stone-600">
                                                <span>Servicio principal:</span>
                                                <span className="font-bold text-stone-800">
                                                    $
                                                    {precioBaseElegido.toLocaleString(
                                                        'es-AR'
                                                    )}
                                                </span>
                                            </div>
                                            {montoAdicionalesElegidos > 0 && (
                                                <div className="flex items-center justify-between text-xs text-rose-700">
                                                    <span>
                                                        Adicionales (
                                                        {labelsAdicionalesElegidos.join(
                                                            ', '
                                                        )}
                                                        ):
                                                    </span>
                                                    <span className="font-bold">
                                                        +$
                                                        {montoAdicionalesElegidos.toLocaleString(
                                                            'es-AR'
                                                        )}
                                                    </span>
                                                </div>
                                            )}
                                            <div className="flex items-center justify-between text-sm font-black text-[#231C19] pt-1.5 mt-0.5 border-t border-rose-200/60">
                                                <span>Total estimado del turno:</span>
                                                <span className="text-lg text-rose-600">
                                                    $
                                                    {totalEstimadoCliente.toLocaleString(
                                                        'es-AR'
                                                    )}
                                                </span>
                                            </div>
                                        </div>
                                    )}
                                </div>

                                {/* Opción de Voucher / Gift Card de Regalo */}
                                <div className="bg-gradient-to-r from-amber-50/90 via-rose-50/90 to-orange-50/90 border border-amber-200/80 rounded-2xl p-4 shadow-sm">
                                    <label htmlFor="tieneVoucher" className="flex items-start gap-3 cursor-pointer">
                                        <input
                                            id="tieneVoucher"
                                            name="tieneVoucher"
                                            type="checkbox"
                                            checked={tieneVoucher}
                                            onChange={e => {
                                                const checked = e.target.checked
                                                setTieneVoucher(checked)
                                                if (!checked) {
                                                    setGcValidada(null)
                                                    setGcError(null)
                                                    setGcTurnoExistente(null)
                                                    setCodigoGiftCard('')
                                                }
                                            }}
                                            className="mt-1 w-4 h-4 text-rose-500 rounded border-rose-300 focus:ring-rose-400 cursor-pointer"
                                        />
                                        <div className="text-xs">
                                            <span className="font-bold text-stone-900 flex items-center gap-1.5">
                                                🎁 Tengo una Gift Card / Voucher de Regalo
                                            </span>
                                            <span className="text-stone-500 block mt-0.5">
                                                Ingresá tu código (ej: GC-XXXXXX) para validar tu regalo y elegir fecha y horario disponible.
                                            </span>
                                        </div>
                                    </label>
                                    {tieneVoucher && (
                                        <div className="mt-3 pl-7 space-y-2.5">
                                            <div>
                                                <label htmlFor="codigoGiftCard" className="block text-[11px] font-bold text-stone-700 mb-1">
                                                    Código de tu Gift Card:
                                                </label>
                                                <div className="flex gap-2">
                                                    <input
                                                        id="codigoGiftCard"
                                                        name="codigoGiftCard"
                                                        type="text"
                                                        placeholder="Ej: GC-A1B2C3"
                                                        value={codigoGiftCard}
                                                        onChange={e => {
                                                            setCodigoGiftCard(e.target.value.toUpperCase())
                                                            if (gcValidada) setGcValidada(null)
                                                            if (gcError) setGcError(null)
                                                        }}
                                                        className="flex-1 bg-white border border-rose-200 rounded-xl px-3 py-2 text-xs text-stone-900 font-mono font-bold uppercase placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-rose-400"
                                                    />
                                                    <button
                                                        type="button"
                                                        disabled={validandoGc || !codigoGiftCard.trim()}
                                                        onClick={() => validarCodigoGiftCard(codigoGiftCard)}
                                                        className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-sm transition disabled:opacity-50 cursor-pointer shrink-0"
                                                    >
                                                        {validandoGc ? 'Validando...' : 'Validar'}
                                                    </button>
                                                </div>
                                            </div>

                                            {gcValidada && (
                                                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-950 space-y-1">
                                                    <p className="font-black text-emerald-800">
                                                        ✅ Gift Card {gcValidada.codigo} válida para {gcValidada.para_nombre}
                                                    </p>
                                                    <p className="text-[11px]">
                                                        <strong>Vale por:</strong> {gcValidada.servicio}
                                                        {gcValidada.es_a_eleccion && ' (elegí el servicio que prefieras arriba)'}
                                                    </p>
                                                    <p className="text-[11px]">
                                                        <strong>Vigencia:</strong> hasta el {gcValidada.valido_hasta.split('-').reverse().join('/')}
                                                    </p>
                                                    <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 mt-1.5">
                                                        💡 Si querés sumar algún servicio o adicional extra fuera de tu Gift Card, el pago adicional se acuerda directamente con la profesional en el salón al momento de asistir.
                                                    </p>
                                                </div>
                                            )}

                                            {gcError && (
                                                <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 space-y-1.5">
                                                    <p className="font-bold">⚠️ {gcError}</p>
                                                    {gcTurnoExistente?.reserva_codigo && (
                                                        <Link
                                                            href={`/mi-turno/${gcTurnoExistente.reserva_codigo}`}
                                                            className="inline-flex items-center gap-1 font-bold text-rose-700 underline"
                                                        >
                                                            Ver o gestionar mi turno agendado →
                                                        </Link>
                                                    )}
                                                </div>
                                            )}

                                            <div>
                                                <label htmlFor="detalleVoucher" className="block text-[11px] font-bold text-stone-600 mb-1">
                                                    Comentario adicional del voucher (opcional):
                                                </label>
                                                <input
                                                    id="detalleVoucher"
                                                    name="detalleVoucher"
                                                    type="text"
                                                    placeholder="Ej: Nombre de quien te lo regaló..."
                                                    value={detalleVoucher}
                                                    onChange={e => setDetalleVoucher(e.target.value)}
                                                    className="w-full bg-white border border-rose-200 rounded-xl px-3 py-2 text-xs text-stone-800 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-rose-400 font-medium"
                                                />
                                            </div>
                                        </div>
                                    )}
                                </div>

                                {/* Aviso de Medios de Pago recibidos */}
                                <div className="flex items-center gap-2.5 text-xs text-emerald-800 bg-emerald-50/90 border border-emerald-200/90 rounded-2xl px-4 py-3">
                                    <span className="text-base">💵</span>
                                    <span>
                                        <strong>Medios de pago en el salón:</strong> Recibimos Efectivo y Transferencia bancaria.
                                    </span>
                                </div>

                                {/* Bloque de seña 50% oculto mientras pagos_habilitados === false */}
                                {config.pagos_habilitados && (
                                    <div className="mt-1">
                                        <p className="block text-[#2C2421]/80 text-sm mb-2 font-medium">
                                            Método de Pago{' '}
                                            <span className="text-pink-500 font-bold">
                                                — Seña 50%
                                            </span>
                                        </p>
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                            <button
                                                type="button"
                                                onClick={() => setValue('metodoPago', 'mp')}
                                                className={`p-3.5 rounded-xl flex items-center justify-center gap-2 transition-all min-h-[48px] ${
                                                    watchMetodoPago === 'mp'
                                                        ? 'bg-gradient-to-r from-sky-500 to-indigo-500 text-white font-semibold shadow-md'
                                                        : 'bg-white/80 text-stone-600 border border-stone-200'
                                                }`}
                                            >
                                                💳 Mercado Pago
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setValue('metodoPago', 'transferencia')
                                                }
                                                className={`p-3.5 rounded-xl flex items-center justify-center gap-2 transition-all min-h-[48px] ${
                                                    watchMetodoPago === 'transferencia'
                                                        ? 'bg-gradient-to-r from-rose-300 to-orange-300 text-[#2C2421] font-semibold shadow-md'
                                                        : 'bg-white/80 text-stone-600 border border-stone-200'
                                                }`}
                                            >
                                                🏦 Transferencia
                                            </button>
                                        </div>
                                    </div>
                                )}

                                <p className="text-xs text-stone-600 bg-white/60 rounded-xl p-3 border border-pink-100">
                                    ✨ <strong>Compromiso de asistencia:</strong>{' '}
                                    {cms.reserva.texto_compromiso}
                                </p>

                                {cms.reserva.politica_reserva?.visible !== false &&
                                    cms.reserva.politica_reserva?.requerir_aceptacion !== false && (
                                        <label
                                            htmlFor="aceptoPolitica"
                                            className={`flex items-start gap-3 p-3.5 rounded-2xl border-2 cursor-pointer transition ${
                                                aceptoPolitica
                                                    ? 'bg-emerald-50/80 border-emerald-400 text-emerald-950'
                                                    : 'bg-rose-50/70 border-rose-300 text-stone-800 hover:border-rose-400'
                                            }`}
                                        >
                                            <input
                                                id="aceptoPolitica"
                                                name="aceptoPolitica"
                                                type="checkbox"
                                                checked={aceptoPolitica}
                                                onChange={e =>
                                                    setAceptoPolitica(e.target.checked)
                                                }
                                                className="mt-0.5 w-4 h-4 accent-rose-600 rounded cursor-pointer shrink-0"
                                            />
                                            <span className="text-xs font-bold leading-snug">
                                                {cms.reserva.politica_reserva.texto_checkbox ||
                                                    'Leí y acepto la Política de Reserva de Turnos y Seña del 50%.'}{' '}
                                                <span className="text-rose-600 font-black">*</span>
                                            </span>
                                        </label>
                                    )}

                                <button
                                    type="submit"
                                    disabled={loading}
                                    className="mt-2 w-full bg-gradient-to-r from-rose-500 via-pink-500 to-amber-500 hover:from-rose-600 hover:to-amber-600 text-white font-bold tracking-[0.18em] uppercase py-4 rounded-xl shadow-lg shadow-rose-500/20 transition-all duration-300 transform hover:-translate-y-0.5 disabled:opacity-50 min-h-[52px] flex items-center justify-center gap-2"
                                >
                                    <CheckCircle2 className="w-4 h-4" />
                                    {loading
                                        ? 'Procesando...'
                                        : cms.reserva.texto_boton_confirmar || 'Confirmar Reserva'}
                                </button>
                                <button
                                    type="button"
                                    onClick={handleLimpiarFormulario}
                                    className="w-full bg-white/80 hover:bg-white text-[#2C2421]/80 font-semibold tracking-widest uppercase py-3.5 rounded-xl border border-stone-200 transition-all text-sm min-h-[46px]"
                                >
                                    Limpiar Formulario
                                </button>
                            </form>
                        )}
                    </motion.div>
                </div>
            </div>
        </section>
    )
}
