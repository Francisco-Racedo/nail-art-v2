export type PlantillaWhatsAppId =
    | 'confirmacion_turno'
    | 'reprogramacion_turno'
    | 'recordatorio_24h'
    | 'imprevisto_masivo'
    | 'solicitud_web_turno'
    | 'recordatorio_service'
    | 'saludo_cumpleanos'
    | 'planilla_pre_turno'
    | 'contacto_directo'
    | 'gift_card_regalo'
    | 'gift_card_comprador'
    | 'gift_card_solicitud_web'

export type CategoriaPlantillaWpp = 'agenda' | 'clientes' | 'gift_cards'

export interface PlantillaWhatsAppGuardada {
    texto: string
    activa: boolean
    updatedAt?: string
}

export type PlantillasWhatsAppMap = Partial<
    Record<PlantillaWhatsAppId, PlantillaWhatsAppGuardada>
>

export interface VariablePlantillaMeta {
    key: string
    label: string
    ejemplo: string
}

export interface DefinicionPlantillaWpp {
    id: PlantillaWhatsAppId
    categoria: CategoriaPlantillaWpp
    titulo: string
    descripcion: string
    dondeSeUsa: string
    variables: VariablePlantillaMeta[]
    textoDefault: string
}

export const EMOJIS_ELEGANTES_WPP: { grupo: string; emojis: string[] }[] = [
    {
        grupo: 'Uñas & Belleza',
        emojis: ['💅', '✨', '🌸', '🌷', '🌺', '💎', '🦋', '🎀', '👑', '🤍', '🩷', '💖']
    },
    {
        grupo: 'Agenda & Turnos',
        emojis: ['📅', '🗓️', '⏰', '🕒', '📍', '✅', '✔️', '🔔', '📲', '👉', '🔄', '📋']
    },
    {
        grupo: 'Regalos & Festejos',
        emojis: ['🎁', '🎂', '🎉', '🥂', '🎈', '🌟', '💫', '🎊', '💐', '💌']
    },
    {
        grupo: 'Pagos & Saludo',
        emojis: ['👋', '💳', '💰', '💵', '🏦', '🙏', '😊', '💕', '🩺', '⚠️']
    }
]

export const CATALOGO_PLANTILLAS_WPP: DefinicionPlantillaWpp[] = [
    // ==================== A. AGENDA Y TURNOS ====================
    {
        id: 'confirmacion_turno',
        categoria: 'agenda',
        titulo: 'Confirmación de Turno',
        descripcion:
            'Se envía a la clienta al confirmar un turno desde Agenda o al asignarle uno desde Clientes.',
        dondeSeUsa: 'Agenda → Turno · Clientes → Dar Turno',
        variables: [
            { key: 'nombre', label: 'Nombre clienta', ejemplo: 'Leticia Pérez' },
            { key: 'negocio', label: 'Nombre salón', ejemplo: 'Pintaditas Nails Art' },
            { key: 'fecha', label: 'Fecha (DD/MM/YYYY)', ejemplo: '11/12/2026' },
            { key: 'horario', label: 'Horario', ejemplo: '17:30' },
            { key: 'servicio', label: 'Servicio', ejemplo: 'Soft Gel con 2 Decos Simples' },
            { key: 'adicionales', label: 'Adicionales (si hay)', ejemplo: '\n✨ Adicionales: Strass / Piedrería' },
            { key: 'total', label: 'Total estimado', ejemplo: '$27.000' },
            { key: 'link', label: 'Link de seguimiento', ejemplo: 'https://pintaditas-nails.vercel.app/mi-turno/ABC123' }
        ],
        textoDefault: `¡Hola *{nombre}*! 💅✨
Te confirmamos tu turno en *{negocio}*:

📅 *Fecha:* {fecha}
⏰ *Horario:* {horario} hs
💎 *Servicio:* {servicio}{adicionales}
💳 *Total estimado:* {total}

Podés ver el detalle o gestionar tu cita desde aquí:
{link}

¡Te esperamos para mimarte! 🌸`
    },
    {
        id: 'reprogramacion_turno',
        categoria: 'agenda',
        titulo: 'Aviso de Reprogramación Individual',
        descripcion: 'Se envía cuando cambiás el día u horario de un turno desde Agenda.',
        dondeSeUsa: 'Agenda → Ver/Editar Turno → Reprogramar',
        variables: [
            { key: 'nombre', label: 'Nombre clienta', ejemplo: 'Marianela Torres' },
            { key: 'negocio', label: 'Nombre salón', ejemplo: 'Pintaditas Nails Art' },
            { key: 'fecha', label: 'Nueva fecha', ejemplo: '14/12/2026' },
            { key: 'horario', label: 'Nuevo horario', ejemplo: '16:00' },
            { key: 'servicio', label: 'Servicio', ejemplo: 'Capping en Polygel' },
            { key: 'link', label: 'Link de seguimiento', ejemplo: 'https://pintaditas-nails.vercel.app/mi-turno/XYZ789' }
        ],
        textoDefault: `¡Hola *{nombre}*! 👋✨
Te escribimos de *{negocio}* para confirmarte que tu turno fue reprogramado correctamente:

📅 *Nueva fecha:* {fecha}
⏰ *Nuevo horario:* {horario} hs
💅 *Servicio:* {servicio}

Podés consultar tu comprobante actualizado en:
{link}

¡Muchas gracias, te esperamos! 💖`
    },
    {
        id: 'recordatorio_24h',
        categoria: 'agenda',
        titulo: 'Recordatorio de Turno (24 hs antes)',
        descripcion: 'Recordatorio elegante para confirmar asistencia el día previo a la cita.',
        dondeSeUsa: 'Agenda → Recordatorios de Mañana · Modal de Turno',
        variables: [
            { key: 'nombre', label: 'Nombre clienta', ejemplo: 'Rocío Méndez' },
            { key: 'negocio', label: 'Nombre salón', ejemplo: 'Pintaditas Nails Art' },
            { key: 'fecha', label: 'Fecha del turno', ejemplo: '12/12/2026' },
            { key: 'horario', label: 'Horario', ejemplo: '10:00' },
            { key: 'servicio', label: 'Servicio', ejemplo: 'Esmaltado Semipermanente Liso' },
            { key: 'link', label: 'Link de seguimiento', ejemplo: 'https://pintaditas-nails.vercel.app/mi-turno/QWE456' }
        ],
        textoDefault: `¡Hola *{nombre}*! 🌸✨
Te recordamos con mucho cariño tu turno en *{negocio}*:

📅 *Fecha:* {fecha}
⏰ *Horario:* {horario} hs
💅 *Servicio:* {servicio}

Por favor confirmame si asistís con normalidad. Si necesitás ver el detalle de tu cita:
{link}

¡Te esperamos! 💖`
    },
    {
        id: 'imprevisto_masivo',
        categoria: 'agenda',
        titulo: 'Aviso de Imprevisto / Reprogramación Masiva',
        descripcion: 'Se envía a las clientas afectadas cuando surge un imprevisto en la jornada.',
        dondeSeUsa: 'Agenda → Reprogramación Masiva por Imprevisto',
        variables: [
            { key: 'nombre', label: 'Nombre clienta', ejemplo: 'Cecilia López' },
            { key: 'negocio', label: 'Nombre salón', ejemplo: 'Pintaditas Nails Art' },
            { key: 'servicio', label: 'Servicio', ejemplo: 'Soft Gel Lisas' },
            { key: 'fecha_anterior', label: 'Fecha original', ejemplo: '11/12/2026' },
            { key: 'horario_anterior', label: 'Horario original', ejemplo: '16:00' },
            { key: 'link', label: 'Link para reprogramar', ejemplo: 'https://pintaditas-nails.vercel.app/mi-turno/RTY321' }
        ],
        textoDefault: `¡Hola *{nombre}*! 👋
Te escribimos de *{negocio}*. Surgió un imprevisto con tu turno de *{servicio}* del día *{fecha_anterior}* a las *{horario_anterior} hs*.

Por favor elegí el nuevo día y horario que te quede más cómodo desde nuestro calendario en vivo:
👉 {link}

¡Mil disculpas por las molestias y muchas gracias por tu comprensión! 💅✨`
    },
    {
        id: 'solicitud_web_turno',
        categoria: 'agenda',
        titulo: 'Solicitud de Turno desde la Web (Clienta → Salón)',
        descripcion:
            'Mensaje precargado que se abre en WhatsApp cuando una clienta reserva desde la web pública.',
        dondeSeUsa: 'Web Pública → Agendador de Turnos',
        variables: [
            { key: 'nombre', label: 'Nombre clienta', ejemplo: 'Atzori Nicole' },
            { key: 'negocio', label: 'Nombre salón', ejemplo: 'Pintaditas Nails Art' },
            { key: 'servicio', label: 'Servicio', ejemplo: 'Capping en Polygel ($25.000)' },
            { key: 'adicionales', label: 'Adicionales', ejemplo: '\n*Adicionales:* Efecto Cat Eye (+$2.000)' },
            { key: 'total', label: 'Total', ejemplo: '\n*Total estimado:* $27.000' },
            { key: 'fecha', label: 'Fecha', ejemplo: '15/12/2026' },
            { key: 'horario', label: 'Horario', ejemplo: '17:30' },
            { key: 'link', label: 'Link seguimiento', ejemplo: '\n*Seguimiento:* https://pintaditas-nails.vercel.app/mi-turno/AAA111' }
        ],
        textoDefault: `*SOLICITUD DE TURNO — {negocio}* 💅✨

¡Hola! Solicité un turno desde la web:
• *Clienta:* {nombre}
• *Servicio:* {servicio}{adicionales}{total}
• *Día y horario:* {fecha} a las {horario} hs.{link}

¡Muchas gracias! 🌸`
    },

    // ==================== B. CLIENTES, FIDELIZACIÓN Y SALUD ====================
    {
        id: 'recordatorio_service',
        categoria: 'clientes',
        titulo: 'Recordatorio de Service / Retoque',
        descripcion:
            'Se envía a clientas que ya superaron el plazo de mantenimiento (+18 días) sin turno futuro.',
        dondeSeUsa: 'Clientes → Recordar Service · Modal de Turno',
        variables: [
            { key: 'nombre', label: 'Nombre clienta', ejemplo: 'Leticia Pérez' },
            { key: 'negocio', label: 'Nombre salón', ejemplo: 'Pintaditas Nails Art' },
            { key: 'dias', label: 'Días transcurridos', ejemplo: '20' }
        ],
        textoDefault: `¡Hola *{nombre}*! 👋✨
Te escribimos de *{negocio}*. Ya pasaron unos {dias} días desde tu último servicio y queríamos consultarte si te gustaría agendar tu próximo turno de mantenimiento / service para mantener tus uñas impecables. 💅💖`
    },
    {
        id: 'saludo_cumpleanos',
        categoria: 'clientes',
        titulo: 'Saludo y Beneficio de Cumpleaños',
        descripcion: 'Se envía a las clientas que cumplen años para saludarlas y ofrecer beneficio.',
        dondeSeUsa: 'Clientes → Saludar Hoy',
        variables: [
            { key: 'nombre', label: 'Nombre clienta', ejemplo: 'Sofía Gómez' },
            { key: 'negocio', label: 'Nombre salón', ejemplo: 'Pintaditas Nails Art' }
        ],
        textoDefault: `¡Hola *{nombre}*! 🎂✨
Desde *{negocio}* queremos desearte un muy feliz cumpleaños y regalarte un beneficio especial en tu próximo turno con nosotras. ¡Escribinos cuando quieras coordinar tu día! 💅🎉`
    },
    {
        id: 'planilla_pre_turno',
        categoria: 'clientes',
        titulo: 'Envío de Planilla Pre-Turno de Salud',
        descripcion: 'Envía el enlace directo para que la clienta complete su ficha de salud.',
        dondeSeUsa: 'Clientes → Enviar link Planilla Pre-Turno',
        variables: [
            { key: 'nombre', label: 'Nombre clienta', ejemplo: 'Marianela Torres' },
            { key: 'negocio', label: 'Nombre salón', ejemplo: 'Pintaditas Nails Art' },
            { key: 'link', label: 'Enlace a Planilla', ejemplo: 'https://pintaditas-nails.vercel.app/ficha-salud?tel=381...' }
        ],
        textoDefault: `¡Hola *{nombre}*! 💅🩺
Te compartimos el enlace de tu *Planilla Pre-Turno obligatoria* de *{negocio}* para cuidar la salud de tus uñas y adaptar los productos de forma segura antes de tu cita:

👉 {link}

¡Muchas gracias! 🌸`
    },
    {
        id: 'contacto_directo',
        categoria: 'clientes',
        titulo: 'Contacto Directo a Clienta',
        descripcion: 'Saludo inicial elegante cuando escribís a una clienta desde Clientes o Rendimiento.',
        dondeSeUsa: 'Clientes → WhatsApp · Rendimiento → WhatsApp',
        variables: [
            { key: 'nombre', label: 'Nombre clienta', ejemplo: 'Atzori Nicole' },
            { key: 'negocio', label: 'Nombre salón', ejemplo: 'Pintaditas Nails Art' }
        ],
        textoDefault: `¡Hola *{nombre}*! 👋✨ Te escribimos de *{negocio}*. 💅`
    },

    // ==================== C. GIFT CARDS ====================
    {
        id: 'gift_card_regalo',
        categoria: 'gift_cards',
        titulo: 'Gift Card para la Agasajada (Sin Importe)',
        descripcion:
            'Mensaje formal de regalo enviado a quien recibe la Gift Card. Nunca incluye importe.',
        dondeSeUsa: 'Gift Cards → Guardar y Enviar / Enviar Regalo / Copiar Regalo',
        variables: [
            { key: 'para_nombre', label: 'Agasajada', ejemplo: 'Matilda Ramos' },
            { key: 'de_parte_de', label: 'De parte de (si hay)', ejemplo: '• *Obsequio de:* Francisco Racedo\n' },
            { key: 'negocio', label: 'Nombre salón', ejemplo: 'Pintaditas Nails Art' },
            { key: 'codigo', label: 'Código GC', ejemplo: 'GC-R8M3G9' },
            { key: 'servicio', label: 'Servicio', ejemplo: 'Soft Gel con 2 Decos Simples' },
            { key: 'adicionales', label: 'Adicionales (si hay)', ejemplo: '• *Adicionales incluidos:* Strass / Piedrería\n' },
            { key: 'valido_hasta', label: 'Válido hasta', ejemplo: '19/01/2027' },
            { key: 'direccion', label: 'Dirección salón', ejemplo: 'Bartolomé Mitre 155, Lules, Tucumán' },
            { key: 'url_reserva', label: 'Web de reservas', ejemplo: 'https://pintaditas-nails.vercel.app' },
            { key: 'firma', label: 'Firma oficial', ejemplo: 'Pintaditas Nails Art by Mili Tripolone' }
        ],
        textoDefault: `✨ *GIFT CARD DE REGALO* ✨

Estimada *{para_nombre}*,
Tenés una experiencia especial esperándote en *{negocio}* 💅

_“Nada mejora tu actitud como unas uñas preciosas.”_

*Detalle de tu Voucher:*
• *Código:* {codigo}
• *Vale por:* {servicio}
{adicionales}• *Válido hasta:* {valido_hasta}
{de_parte_de}
📍 *Salón:* {direccion}
📲 *Reservá tu turno online:* {url_reserva}
También podés responder a este WhatsApp indicando tu código para coordinar tu cita.

¡Será un placer recibirte y mimarte! 🌸

Atentamente,
*{firma}*`
    },
    {
        id: 'gift_card_comprador',
        categoria: 'gift_cards',
        titulo: 'Gift Card — Aviso de Cobro al Comprador',
        descripcion:
            'Se envía a quien regaló la Gift Card confirmando el servicio elegido e importe.',
        dondeSeUsa: 'Gift Cards → Gestionar → Avisar / Cobrar al Comprador',
        variables: [
            { key: 'de_parte_de', label: 'Comprador/a', ejemplo: 'Francisco Racedo' },
            { key: 'para_nombre', label: 'Agasajada', ejemplo: 'Estela Nasir' },
            { key: 'negocio', label: 'Nombre salón', ejemplo: 'Pintaditas Nails Art' },
            { key: 'codigo', label: 'Código GC', ejemplo: 'GC-NDM334' },
            { key: 'servicio', label: 'Servicio elegido', ejemplo: 'Soft Gel con 2 Decos Simples' },
            { key: 'adicionales', label: 'Adicionales (si hay)', ejemplo: '\n✨ *Adicionales incluidos:* Strass / Piedrería' },
            { key: 'fecha_hora', label: 'Fecha y hora arg.', ejemplo: '05/12/2026, 15:00' },
            { key: 'bloque_pago', label: 'Detalle importe/pago', ejemplo: '💰 *Importe confirmado:* $25.500 (Transferencia)' },
            { key: 'firma', label: 'Firma oficial', ejemplo: 'Pintaditas Nails Art by Mili Tripolone' }
        ],
        textoDefault: `¡Hola *{de_parte_de}*! 👋✨
Te escribimos de *{negocio}* por la Gift Card *{codigo}* que solicitaste como regalo para *{para_nombre}*.

💅 *Servicio seleccionado:* {servicio}{adicionales}
🕒 *Registrado:* {fecha_hora} hs
{bloque_pago}

Atentamente,
*{firma}*`
    },
    {
        id: 'gift_card_solicitud_web',
        categoria: 'gift_cards',
        titulo: 'Gift Card — Solicitud desde la Web (Cliente → Salón)',
        descripcion:
            'Mensaje que se abre en WhatsApp cuando un cliente pide una Gift Card desde la web.',
        dondeSeUsa: 'Web Pública → Botón Regalar Gift Card',
        variables: [
            { key: 'codigo', label: 'Código solicitud', ejemplo: 'GC-A1B2C3' },
            { key: 'para_nombre', label: 'Agasajada', ejemplo: 'Estela Nasir' },
            { key: 'de_parte_de', label: 'Comprador/a', ejemplo: 'Francisco Racedo' },
            { key: 'negocio', label: 'Nombre salón', ejemplo: 'Pintaditas Nails Art' },
            { key: 'servicio', label: 'Servicio', ejemplo: 'Soft Gel Lisas' },
            { key: 'adicionales', label: 'Adicionales (si hay)', ejemplo: '\n• *Adicionales:* Efecto Cat Eye' },
            { key: 'monto', label: 'Valor estimado (si hay)', ejemplo: '\n• *Valor estimado:* $26.000' },
            { key: 'valido_hasta', label: 'Válido hasta', ejemplo: '19/01/2027' }
        ],
        textoDefault: `¡Hola! 🌸 Quiero solicitar una *GIFT CARD DE REGALO* de *{negocio}* 🎁✨
• *Código de solicitud:* {codigo}
• *Para:* {para_nombre}
• *De parte de:* {de_parte_de}
• *Vale por:* {servicio}{adicionales}{monto}
• *Válido hasta:* {valido_hasta}
¿Me pasás los datos para abonarla y activar el regalo? ¡Muchas gracias! 💕`
    }
]

export function mergePlantillasWhatsApp(raw: unknown): PlantillasWhatsAppMap {
    if (!raw) return {}
    try {
        const obj = typeof raw === 'string' ? JSON.parse(raw) : raw
        if (!obj || typeof obj !== 'object') return {}
        const result: PlantillasWhatsAppMap = {}
        for (const def of CATALOGO_PLANTILLAS_WPP) {
            const entry = (obj as Record<string, unknown>)[def.id]
            if (entry && typeof entry === 'object') {
                const e = entry as Record<string, unknown>
                if (typeof e.texto === 'string') {
                    result[def.id] = {
                        texto: e.texto,
                        activa: e.activa !== false,
                        updatedAt: typeof e.updatedAt === 'string' ? e.updatedAt : undefined
                    }
                }
            }
        }
        return result
    } catch {
        return {}
    }
}

export function renderizarPlantillaWhatsApp(
    id: PlantillaWhatsAppId,
    variables: Record<string, string | number | undefined | null>,
    plantillasCustom?: PlantillasWhatsAppMap | null
): string {
    const def = CATALOGO_PLANTILLAS_WPP.find(p => p.id === id)
    if (!def) return ''

    const custom = plantillasCustom?.[id]
    const plantillaBase =
        custom && custom.activa !== false && custom.texto.trim().length > 0
            ? custom.texto
            : def.textoDefault

    let rendered = plantillaBase.replace(/\{([a-z0-9_]+)\}/gi, (_, key: string) => {
        const val = variables[key]
        return val !== undefined && val !== null ? String(val) : ''
    })

    // Limpiar más de 2 saltos de línea consecutivos producto de variables opcionales vacías
    rendered = rendered.replace(/\n{3,}/g, '\n\n').trim()
    return rendered
}

/**
 * Construye una URL de WhatsApp usando `api.whatsapp.com/send` en lugar de `wa.me`
 * para evitar el bug del redireccionador de Meta en Windows/Desktop que corrompe emojis UTF-8 (4 bytes) en ``.
 */
export function construirUrlWhatsApp(telefono: string, texto?: string): string {
    const cleanPhone = (telefono || '').replace(/\D/g, '')
    if (!cleanPhone) return '#'
    if (!texto) {
        return `https://api.whatsapp.com/send?phone=${cleanPhone}`
    }
    return `https://api.whatsapp.com/send?phone=${cleanPhone}&text=${encodeURIComponent(texto)}`
}

/**
 * Convierte cualquier URL legacy `https://wa.me/<tel>?text=...` al endpoint directo
 * `https://api.whatsapp.com/send?phone=<tel>&text=...` preservando el 100% de los emojis UTF-8.
 */
export function normalizarUrlWhatsApp(url: string): string {
    if (!url || url === '#') return url
    try {
        const parsed = new URL(url)
        if (parsed.hostname === 'wa.me' || parsed.hostname === 'www.wa.me') {
            const phone = parsed.pathname.replace(/\D/g, '')
            const text = parsed.searchParams.get('text')
            if (phone) {
                return text !== null
                    ? `https://api.whatsapp.com/send?phone=${phone}&text=${encodeURIComponent(text)}`
                    : `https://api.whatsapp.com/send?phone=${phone}`
            }
        }
    } catch {}
    return url
}
