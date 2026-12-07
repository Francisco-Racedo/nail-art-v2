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

export const DIRECCION_SALON_DEFAULT =
    'Bartolomé Mitre 155, B° 25 de Mayo • Lules, Tucumán'

export function obtenerFirmaSalon(nombreNegocio?: string | null): string {
    const base = (nombreNegocio || 'Pintaditas Nails Art').trim()
    return base.toLowerCase().includes('mili') ? base : `${base} by Mili Tripolone`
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
            {
                key: 'adicionales',
                label: 'Adicionales / Desc.',
                ejemplo: '\n✨ *Adicionales:* Strass / Piedrería (+$1.500)'
            },
            { key: 'total', label: 'Total estimado', ejemplo: '$27.000' },
            {
                key: 'pago_info',
                label: 'Seña / Estado pago',
                ejemplo: '\n💳 *Pago:* Seña $13.500 abonada · Resta $13.500'
            },
            { key: 'direccion', label: 'Dirección salón', ejemplo: DIRECCION_SALON_DEFAULT },
            {
                key: 'link',
                label: 'Link de seguimiento',
                ejemplo: 'https://pintaditas-nails.vercel.app/mi-turno/ABC123'
            },
            { key: 'firma', label: 'Firma oficial', ejemplo: 'Pintaditas Nails Art by Mili Tripolone' }
        ],
        textoDefault: `¡Hola *{nombre}*! ✨💅
Te confirmamos con mucho gusto tu turno en *{negocio}*:

*Detalle de tu cita:*
📅 *Fecha:* {fecha}
⏰ *Horario:* {horario} hs
💎 *Servicio:* {servicio}{adicionales}
💰 *Total estimado:* {total}{pago_info}
📍 *Salón:* {direccion}

📲 *Consultá o gestioná tu turno aquí:*
{link}

¡Te esperamos para mimarte! 🌸

Atentamente,
*{firma}*`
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
            {
                key: 'cambio_anterior',
                label: 'Turno anterior (si aplica)',
                ejemplo: ' (anteriormente 11/12/2026 · 16:00 hs)'
            },
            { key: 'fecha', label: 'Nueva fecha', ejemplo: '14/12/2026' },
            { key: 'horario', label: 'Nuevo horario', ejemplo: '16:00' },
            { key: 'servicio', label: 'Servicio', ejemplo: 'Capping en Polygel' },
            { key: 'direccion', label: 'Dirección salón', ejemplo: DIRECCION_SALON_DEFAULT },
            {
                key: 'link',
                label: 'Link de seguimiento',
                ejemplo: 'https://pintaditas-nails.vercel.app/mi-turno/XYZ789'
            },
            { key: 'firma', label: 'Firma oficial', ejemplo: 'Pintaditas Nails Art by Mili Tripolone' }
        ],
        textoDefault: `¡Hola *{nombre}*! 👋✨
Te escribimos de *{negocio}* para informarte que tu turno fue reprogramado correctamente{cambio_anterior}:

*Nuevo detalle de tu cita:*
📅 *Nueva fecha:* {fecha}
⏰ *Nuevo horario:* {horario} hs
💅 *Servicio:* {servicio}
📍 *Salón:* {direccion}

📲 *Consultá tu comprobante actualizado o elegí otro horario aquí:*
{link}

¡Muchas gracias por tu comprensión, te esperamos! 🌸

Atentamente,
*{firma}*`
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
            { key: 'fecha', label: 'Fecha del turno', ejemplo: 'Sábado 12/12/2026' },
            { key: 'horario', label: 'Horario', ejemplo: '10:00' },
            { key: 'servicio', label: 'Servicio y adicionales', ejemplo: 'Esmaltado Semipermanente Liso' },
            { key: 'total', label: 'Total estimado', ejemplo: '$19.000' },
            {
                key: 'pago_info',
                label: 'Seña / Saldo',
                ejemplo: '\n💳 *Estado:* Seña $9.500 · Resta $9.500'
            },
            { key: 'direccion', label: 'Dirección salón', ejemplo: DIRECCION_SALON_DEFAULT },
            {
                key: 'link',
                label: 'Link de seguimiento',
                ejemplo: 'https://pintaditas-nails.vercel.app/mi-turno/QWE456'
            },
            { key: 'firma', label: 'Firma oficial', ejemplo: 'Pintaditas Nails Art by Mili Tripolone' }
        ],
        textoDefault: `¡Hola *{nombre}*! 🌸✨
Te recordamos con mucho cariño tu próximo turno en *{negocio}*:

*Detalle de tu cita:*
📅 *Fecha:* {fecha}
⏰ *Horario:* {horario} hs
💅 *Servicio:* {servicio}
💰 *Total estimado:* {total}{pago_info}
📍 *Salón:* {direccion}

Por favor, ¿nos confirmás respondiendo a este mensaje si asistís con normalidad?
📲 *Detalle o gestión de tu cita:*
{link}

¡Te esperamos para mimarte! 💖

Atentamente,
*{firma}*`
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
            {
                key: 'link',
                label: 'Link para reprogramar',
                ejemplo: 'https://pintaditas-nails.vercel.app/mi-turno/RTY321'
            },
            { key: 'firma', label: 'Firma oficial', ejemplo: 'Pintaditas Nails Art by Mili Tripolone' }
        ],
        textoDefault: `¡Hola *{nombre}*! 👋
Te escribimos de *{negocio}* para pedirte mil disculpas: surgió un imprevisto en el salón que afecta tu turno de *{servicio}* programado para el *{fecha_anterior}* a las *{horario_anterior} hs*.

Para tu mayor comodidad, habilitamos tu enlace personal para que elijas sin costo el nuevo día y horario que mejor se adapte a vos desde nuestra agenda en vivo:
👉 {link}

Agradecemos muchísimo tu comprensión y paciencia. 🌸

Atentamente,
*{firma}*`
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
            {
                key: 'adicionales',
                label: 'Adicionales',
                ejemplo: '\n• *Adicionales:* Efecto Cat Eye (+$2.000)'
            },
            { key: 'total', label: 'Total y Voucher', ejemplo: '\n• *Total estimado:* $27.000' },
            { key: 'fecha', label: 'Fecha', ejemplo: '15/12/2026' },
            { key: 'horario', label: 'Horario', ejemplo: '17:30' },
            {
                key: 'link',
                label: 'Link seguimiento',
                ejemplo: '\n📲 *Seguimiento:* https://pintaditas-nails.vercel.app/mi-turno/AAA111'
            }
        ],
        textoDefault: `✨ *SOLICITUD DE TURNO — {negocio}* ✨

¡Hola! Solicité un turno desde la página web:
• *Clienta:* {nombre}
• *Servicio:* {servicio}{adicionales}{total}
• *Día y horario:* {fecha} a las {horario} hs.{link}

¡Muchas gracias, quedo a disposición! 🌸`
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
            { key: 'dias', label: 'Días transcurridos', ejemplo: '20' },
            {
                key: 'ultimo_servicio',
                label: 'Último servicio (si hay)',
                ejemplo: ' (*Soft Gel con 2 Decos Simples*)'
            },
            {
                key: 'url_reserva',
                label: 'Web de reservas',
                ejemplo: 'https://pintaditas-nails.vercel.app/#reserva'
            },
            { key: 'firma', label: 'Firma oficial', ejemplo: 'Pintaditas Nails Art by Mili Tripolone' }
        ],
        textoDefault: `¡Hola *{nombre}*! 🌸✨
Te escribimos de *{negocio}*. Ya pasaron *{dias} días* desde tu última visita{ultimo_servicio} y es el momento ideal para realizar tu *service / mantenimiento* y mantener tus uñas sanas, firmes e impecables. 💅💎

Podés reservar tu próximo horario directamente desde nuestra web:
📲 {url_reserva}
o respondernos a este WhatsApp para coordinar el día que te quede más cómodo.

¡Será un placer volver a recibirte! 💖

Atentamente,
*{firma}*`
    },
    {
        id: 'saludo_cumpleanos',
        categoria: 'clientes',
        titulo: 'Saludo y Beneficio de Cumpleaños',
        descripcion: 'Se envía a las clientas que cumplen años para saludarlas y ofrecer beneficio.',
        dondeSeUsa: 'Clientes → Saludar Hoy · Modal de Turno',
        variables: [
            { key: 'nombre', label: 'Nombre clienta', ejemplo: 'Sofía Gómez' },
            { key: 'negocio', label: 'Nombre salón', ejemplo: 'Pintaditas Nails Art' },
            {
                key: 'url_reserva',
                label: 'Web de reservas',
                ejemplo: 'https://pintaditas-nails.vercel.app/#reserva'
            },
            { key: 'firma', label: 'Firma oficial', ejemplo: 'Pintaditas Nails Art by Mili Tripolone' }
        ],
        textoDefault: `¡Muy feliz cumpleaños, *{nombre}*! 🎂✨🌸

Desde *{negocio}* queremos desearte un día maravilloso y celebrar con vos regalándote un *beneficio especial de cumpleaños* en tu próximo turno con nosotras. 🎁💅

Cuando quieras mimarte y lucir unas uñas preciosas, podés elegir tu horario aquí:
📲 {url_reserva}
o escribirnos directo a este WhatsApp.

¡Que disfrutes muchísimo tu día! 🥂💖

Con cariño,
*{firma}*`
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
            {
                key: 'proximo_turno',
                label: 'Próximo turno (si tiene)',
                ejemplo: ' del *05/12/2026 a las 10:00 hs*'
            },
            {
                key: 'link',
                label: 'Enlace a Planilla',
                ejemplo: 'https://pintaditas-nails.vercel.app/ficha-salud?tel=381...'
            },
            { key: 'firma', label: 'Firma oficial', ejemplo: 'Pintaditas Nails Art by Mili Tripolone' }
        ],
        textoDefault: `¡Hola *{nombre}*! 💅🩺
Antes de tu cita{proximo_turno} en *{negocio}*, te compartimos el enlace de tu *Planilla Pre-Turno de Salud* obligatoria.

Solo te toma *2 minutos* y se completa una única vez: nos ayuda a cuidar la salud de tus manos y uñas y adaptar los productos de forma segura para vos. ✨

👉 *Completala aquí:*
{link}

¡Muchas gracias, te esperamos! 🌸

Atentamente,
*{firma}*`
    },
    {
        id: 'contacto_directo',
        categoria: 'clientes',
        titulo: 'Contacto Directo a Clienta',
        descripcion: 'Saludo inicial elegante cuando escribís a una clienta desde Clientes o Rendimiento.',
        dondeSeUsa: 'Clientes → WhatsApp · Rendimiento → WhatsApp',
        variables: [
            { key: 'nombre', label: 'Nombre clienta', ejemplo: 'Atzori Nicole' },
            { key: 'negocio', label: 'Nombre salón', ejemplo: 'Pintaditas Nails Art' },
            {
                key: 'contexto',
                label: 'Contexto / Turno (si hay)',
                ejemplo: ' por tu turno del *05/12/2026 a las 18:00 hs*'
            },
            { key: 'firma', label: 'Firma oficial', ejemplo: 'Pintaditas Nails Art by Mili Tripolone' }
        ],
        textoDefault: `¡Hola *{nombre}*! 🌸✨
Te escribimos de *{negocio}*{contexto}. ¿Cómo estás?

Quedamos a tu entera disposición para lo que necesites. 💅💖

Atentamente,
*{firma}*`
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
            {
                key: 'de_parte_de',
                label: 'De parte de (si hay)',
                ejemplo: '• *Obsequio de:* Francisco Racedo\n'
            },
            { key: 'negocio', label: 'Nombre salón', ejemplo: 'Pintaditas Nails Art' },
            { key: 'codigo', label: 'Código GC', ejemplo: 'GC-R8M3G9' },
            { key: 'servicio', label: 'Servicio', ejemplo: 'Soft Gel con 2 Decos Simples' },
            {
                key: 'nota_eleccion',
                label: 'Nota si es a elección',
                ejemplo: ''
            },
            {
                key: 'adicionales',
                label: 'Adicionales (si hay)',
                ejemplo: '• *Adicionales incluidos:* Strass / Piedrería\n'
            },
            { key: 'valido_hasta', label: 'Válido hasta', ejemplo: '19/01/2027' },
            { key: 'direccion', label: 'Dirección salón', ejemplo: DIRECCION_SALON_DEFAULT },
            {
                key: 'url_reserva',
                label: 'Link directo de canje',
                ejemplo: 'https://pintaditas-nails.vercel.app/canjear/GC-R8M3G9'
            },
            { key: 'firma', label: 'Firma oficial', ejemplo: 'Pintaditas Nails Art by Mili Tripolone' }
        ],
        textoDefault: `✨ *GIFT CARD DE REGALO* ✨

Estimada *{para_nombre}*,
Tenés una experiencia especial esperándote en *{negocio}* 💅🎁

_“Nada mejora tu actitud como unas uñas preciosas.”_

*Detalle de tu Voucher:*
• 🎟️ *Código:* {codigo}
• 💎 *Vale por:* {servicio}{nota_eleccion}
{adicionales}• 📅 *Válido hasta:* {valido_hasta}
{de_parte_de}
📍 *Salón:* {direccion}
📲 *Elegí tu día y horario disponible aquí:*
{url_reserva}

También podés responder a este WhatsApp indicando tu código para coordinar tu cita. ✨

¡Será un placer recibirte y mimarte! 🌸💖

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
            {
                key: 'intro_contexto',
                label: 'Aviso elección/modalidad',
                ejemplo: '\n\n¡Te contamos que *Estela Nasir* ya eligió su servicio para disfrutar de tu regalo! 💖'
            },
            { key: 'servicio', label: 'Servicio elegido', ejemplo: 'Soft Gel con 2 Decos Simples' },
            {
                key: 'adicionales',
                label: 'Adicionales (si hay)',
                ejemplo: '\n✨ *Adicionales incluidos:* Strass / Piedrería'
            },
            { key: 'fecha_hora', label: 'Fecha y hora arg.', ejemplo: '05/12/2026, 15:00' },
            {
                key: 'bloque_pago',
                label: 'Detalle importe/pago',
                ejemplo: '💰 *Importe confirmado:* $25.500 (Transferencia)'
            },
            { key: 'firma', label: 'Firma oficial', ejemplo: 'Pintaditas Nails Art by Mili Tripolone' }
        ],
        textoDefault: `¡Hola *{de_parte_de}*! 👋✨
Te escribimos de *{negocio}* por la Gift Card *{codigo}* que solicitaste como regalo para *{para_nombre}*.{intro_contexto}

💅 *Servicio:* {servicio}{adicionales}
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
            {
                key: 'adicionales',
                label: 'Adicionales (si hay)',
                ejemplo: '\n• *Adicionales:* Efecto Cat Eye'
            },
            {
                key: 'monto',
                label: 'Valor / Modalidad',
                ejemplo: '\n• *Valor estimado:* $26.000'
            },
            { key: 'valido_hasta', label: 'Válido hasta', ejemplo: '19/01/2027' }
        ],
        textoDefault: `✨ *SOLICITUD DE GIFT CARD — {negocio}* ✨

¡Hola! Quiero encargar una *Gift Card de Regalo* 🎁:
• *Código de solicitud:* {codigo}
• *Para:* {para_nombre}
• *De parte de:* {de_parte_de}
• *Vale por:* {servicio}{adicionales}{monto}
• *Válido hasta:* {valido_hasta}

¿Me podrías confirmar cómo coordinamos la activación y el pago del obsequio? ¡Muchas gracias! 🌸`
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
export function construirUrlWhatsApp(
    telefono: string | null | undefined,
    texto?: string
): string {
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
