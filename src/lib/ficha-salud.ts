import { normalizarCelular } from './utils'

export type PreguntaSaludId =
    | 'alergia_conocida'
    | 'reaccion_adversa'
    | 'condicion_cicatrizacion'
    | 'afeccion_dermatologica'
    | 'tratamiento_medico'
    | 'fotosensibilidad_uv'
    | 'heridas_irritaciones'
    | 'alteraciones_unas'
    | 'dolor_sensibilidad'
    | 'onicofagia'
    | 'producto_actual'
    | 'desprendimientos_frecuentes'
    | 'consiente_corte_cuticula'

export interface DefinicionPreguntaSalud {
    id: PreguntaSaludId
    numero: number
    seccion: 1 | 2
    pregunta: string
    etiquetaCorta: string
    requiereDetalleSiSi: boolean
    placeholderDetalle?: string
    /** Si es true, responder "No" se destaca como advertencia operativa (ej. no cortar cutícula). */
    alertaSiNo?: boolean
}

export const SECCIONES_PLANILLA_SALUD = {
    1: '1. Antecedentes y condiciones de salud',
    2: '2. Estado actual de las manos y uñas'
} as const

export const PREGUNTAS_PLANILLA_SALUD: DefinicionPreguntaSalud[] = [
    {
        id: 'alergia_conocida',
        numero: 1,
        seccion: 1,
        pregunta: '¿Tenés alguna alergia conocida?',
        etiquetaCorta: 'Alergia conocida',
        requiereDetalleSiSi: true,
        placeholderDetalle: '¿Cuál?'
    },
    {
        id: 'reaccion_adversa',
        numero: 2,
        seccion: 1,
        pregunta: '¿Alguna vez tuviste una reacción adversa a productos de manicuría?',
        etiquetaCorta: 'Reacción adversa previa',
        requiereDetalleSiSi: true,
        placeholderDetalle: 'Especificar'
    },
    {
        id: 'condicion_cicatrizacion',
        numero: 3,
        seccion: 1,
        pregunta:
            '¿Presentás alguna condición de salud que afecte la cicatrización, la circulación o la sensibilidad de tus manos?',
        etiquetaCorta: 'Cicatrización / circulación',
        requiereDetalleSiSi: true,
        placeholderDetalle: '¿Cuál?'
    },
    {
        id: 'afeccion_dermatologica',
        numero: 4,
        seccion: 1,
        pregunta:
            '¿Tenés alguna afección dermatológica que comprometa la piel de tus manos o tus uñas?',
        etiquetaCorta: 'Afección dermatológica',
        requiereDetalleSiSi: true,
        placeholderDetalle: '¿Cuál?'
    },
    {
        id: 'tratamiento_medico',
        numero: 5,
        seccion: 1,
        pregunta:
            '¿Estás realizando algún tratamiento médico o farmacológico que pueda afectar la piel, las uñas, la cicatrización o generar fotosensibilidad?',
        etiquetaCorta: 'Tratamiento médico / fármacos',
        requiereDetalleSiSi: true,
        placeholderDetalle: 'Especificar'
    },
    {
        id: 'fotosensibilidad_uv',
        numero: 6,
        seccion: 1,
        pregunta:
            '¿Tenés antecedentes de fotosensibilidad o alguna indicación médica de evitar la exposición a la radiación UV?',
        etiquetaCorta: 'Evitar UV / fotosensibilidad',
        requiereDetalleSiSi: true,
        placeholderDetalle: 'Especificar'
    },
    {
        id: 'heridas_irritaciones',
        numero: 7,
        seccion: 2,
        pregunta: '¿Presentás heridas, lastimaduras o irritaciones?',
        etiquetaCorta: 'Heridas / irritaciones',
        requiereDetalleSiSi: true,
        placeholderDetalle: 'Especificar'
    },
    {
        id: 'alteraciones_unas',
        numero: 8,
        seccion: 2,
        pregunta: '¿Presentás alteraciones en el color, la forma o la textura de tus uñas?',
        etiquetaCorta: 'Alteraciones color/forma/textura',
        requiereDetalleSiSi: true,
        placeholderDetalle: 'Especificar'
    },
    {
        id: 'dolor_sensibilidad',
        numero: 9,
        seccion: 2,
        pregunta: '¿Tenés dolor o sensibilidad en alguna uña?',
        etiquetaCorta: 'Dolor / sensibilidad',
        requiereDetalleSiSi: true,
        placeholderDetalle: 'Especificar'
    },
    {
        id: 'onicofagia',
        numero: 10,
        seccion: 2,
        pregunta: '¿Te mordés las uñas o la piel que las rodea?',
        etiquetaCorta: 'Onicofagia / mordedura',
        requiereDetalleSiSi: true,
        placeholderDetalle: 'Especificar'
    },
    {
        id: 'producto_actual',
        numero: 11,
        seccion: 2,
        pregunta: '¿Tenés actualmente algún producto aplicado sobre tus uñas?',
        etiquetaCorta: 'Producto aplicado actual',
        requiereDetalleSiSi: true,
        placeholderDetalle: '¿Cuál?'
    },
    {
        id: 'desprendimientos_frecuentes',
        numero: 12,
        seccion: 2,
        pregunta: '¿Tuviste desprendimientos frecuentes en servicios anteriores?',
        etiquetaCorta: 'Desprendimientos frecuentes',
        requiereDetalleSiSi: true,
        placeholderDetalle: 'Especificar'
    },
    {
        id: 'consiente_corte_cuticula',
        numero: 13,
        seccion: 2,
        pregunta: 'Indicar si consiente el corte de tejido cuticular como parte del servicio:',
        etiquetaCorta: 'Corte de cutícula',
        requiereDetalleSiSi: false,
        alertaSiNo: true
    }
]

export interface RespuestaPreguntaSalud {
    valor: 'si' | 'no'
    detalle?: string
}

export type RespuestasPlanillaSalud = Record<PreguntaSaludId, RespuestaPreguntaSalud>

export interface NovedadSaludCliente {
    id: string
    fecha: string
    descripcion: string
    codigoTurno?: string
    leidaPorAdmin: boolean
}

export interface PlanillaSaludCliente {
    key: string
    nombre?: string
    celular?: string
    completada: boolean
    completadaEn: string
    ultimaActualizacionEn: string
    origen: 'reserva' | 'mi_turno' | 'enlace_directo' | 'admin'
    declaracionVeracidad: boolean
    respuestas: RespuestasPlanillaSalud
    novedades?: NovedadSaludCliente[]
}

export interface AlertaSaludItem {
    id: PreguntaSaludId
    etiqueta: string
    detalle?: string
    tipo: 'si' | 'no_cuticula'
}

export interface ResumenSaludCliente {
    completada: boolean
    completadaEn?: string
    ultimaActualizacionEn?: string
    alertas: AlertaSaludItem[]
    consienteCorteCuticula: boolean
    novedades: NovedadSaludCliente[]
    novedadesNoLeidas: number
    ultimaNovedad?: NovedadSaludCliente
}

export function resolverClaveCliente(celular?: string | null, nombre?: string | null): string {
    const norm = normalizarCelular(celular)
    const nombreLimpio = (nombre || 'Cliente').trim()
    if (norm && norm !== '3813013850') {
        return norm
    }
    if (norm === '3813013850') {
        return `${norm}_${nombreLimpio.toLowerCase()}`
    }
    return `nombre:${nombreLimpio.toLowerCase()}`
}

export function calcularResumenSalud(
    planilla?: PlanillaSaludCliente | null
): ResumenSaludCliente | undefined {
    if (!planilla || !planilla.completada || !planilla.respuestas) return undefined

    const alertas: AlertaSaludItem[] = []
    for (const def of PREGUNTAS_PLANILLA_SALUD) {
        const resp = planilla.respuestas[def.id]
        if (!resp) continue
        if (def.alertaSiNo) {
            if (resp.valor === 'no') {
                alertas.push({
                    id: def.id,
                    etiqueta: 'NO consiente corte de cutícula',
                    tipo: 'no_cuticula'
                })
            }
        } else if (resp.valor === 'si') {
            alertas.push({
                id: def.id,
                etiqueta: def.etiquetaCorta,
                detalle: resp.detalle?.trim() || undefined,
                tipo: 'si'
            })
        }
    }

    const novedades = Array.isArray(planilla.novedades) ? planilla.novedades : []
    const novedadesOrdenadas = [...novedades].sort((a, b) => b.fecha.localeCompare(a.fecha))
    const novedadesNoLeidas = novedadesOrdenadas.filter(n => !n.leidaPorAdmin).length

    return {
        completada: true,
        completadaEn: planilla.completadaEn,
        ultimaActualizacionEn: planilla.ultimaActualizacionEn,
        alertas,
        consienteCorteCuticula: planilla.respuestas.consiente_corte_cuticula?.valor !== 'no',
        novedades: novedadesOrdenadas,
        novedadesNoLeidas,
        ultimaNovedad: novedadesOrdenadas[0]
    }
}
