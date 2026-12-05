'use client'

import React from 'react'
import {
    CheckCircle2,
    Copy,
    ExternalLink,
    RefreshCw,
    X,
    AlertTriangle,
    MessageCircle
} from 'lucide-react'
import { toast } from 'sonner'
import { normalizarUrlWhatsApp } from '@/lib/whatsapp-templates'

export function abrirWhatsAppSeguro(url: string): { bloqueado: boolean } {
    if (typeof window === 'undefined' || !url || url === '#') {
        return { bloqueado: true }
    }
    const urlSegura = normalizarUrlWhatsApp(url)
    try {
        const win = window.open(urlSegura, '_blank', 'noopener,noreferrer')
        if (!win || win.closed || typeof win.closed === 'undefined') {
            return { bloqueado: true }
        }
        return { bloqueado: false }
    } catch {
        return { bloqueado: true }
    }
}

interface WhatsAppActionPromptProps {
    isOpen: boolean
    titulo: string
    destinatario?: string
    wppUrl: string
    mensajeTexto: string
    popupBloqueado?: boolean
    procesando?: boolean
    confirmLabel?: string
    cancelLabel?: string
    onConfirm: () => void
    onCancel: () => void
}

export default function WhatsAppActionPrompt({
    isOpen,
    titulo,
    destinatario,
    wppUrl,
    mensajeTexto,
    popupBloqueado = false,
    procesando = false,
    confirmLabel = '✓ Sí, mensaje enviado',
    cancelLabel = '✕ No se envió',
    onConfirm,
    onCancel
}: WhatsAppActionPromptProps) {
    if (!isOpen) return null

    const copiarMensaje = async () => {
        try {
            await navigator.clipboard.writeText(mensajeTexto)
            toast.success('Mensaje copiado al portapapeles')
        } catch {
            toast.error('No se pudo copiar automáticamente')
        }
    }

    return (
        <div className="mt-3 rounded-2xl border-2 border-emerald-300 bg-gradient-to-br from-emerald-50 via-white to-amber-50/40 p-4 shadow-md animate-in fade-in duration-200 text-left">
            <div className="flex items-start justify-between gap-2 mb-2.5">
                <div className="flex items-start gap-2.5">
                    <div
                        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                            popupBloqueado
                                ? 'bg-amber-100 text-amber-700 border border-amber-300'
                                : 'bg-emerald-100 text-emerald-700 border border-emerald-200'
                        }`}
                    >
                        {popupBloqueado ? (
                            <AlertTriangle className="w-4 h-4" />
                        ) : (
                            <MessageCircle className="w-4 h-4" />
                        )}
                    </div>
                    <div>
                        <p className="text-xs sm:text-sm font-black text-stone-900">
                            {popupBloqueado
                                ? `El navegador bloqueó la apertura automática (${titulo})`
                                : `Verificación de envío: ${titulo}`}
                        </p>
                        <p className="text-xs text-stone-600 mt-0.5">
                            {popupBloqueado ? (
                                <>
                                    No se pudo abrir WhatsApp automáticamente. Usá{' '}
                                    <strong>Abrir WhatsApp</strong> o{' '}
                                    <strong>Copiar mensaje</strong> y confirmá recién cuando lo hayas enviado
                                    {destinatario ? ` a ${destinatario}` : ''}.
                                </>
                            ) : (
                                <>
                                    ¿Se abrió WhatsApp y pudiste enviar el mensaje
                                    {destinatario ? (
                                        <>
                                            {' '}
                                            a <strong>{destinatario}</strong>
                                        </>
                                    ) : null}
                                    ? Si no se abrió, el estado no cambiará.
                                </>
                            )}
                        </p>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={onCancel}
                    disabled={procesando}
                    title="Cerrar sin marcar como enviado"
                    className="p-1 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 transition cursor-pointer"
                >
                    <X className="w-4 h-4" />
                </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                    type="button"
                    disabled={procesando}
                    onClick={onConfirm}
                    className="flex-1 min-w-[165px] inline-flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs px-3.5 py-2.5 rounded-xl shadow-xs transition disabled:opacity-50 cursor-pointer"
                >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{procesando ? 'Actualizando...' : confirmLabel}</span>
                </button>

                <a
                    href={normalizarUrlWhatsApp(wppUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 bg-white hover:bg-emerald-50 text-emerald-800 border border-emerald-300 font-bold text-xs px-3 py-2.5 rounded-xl transition"
                >
                    {popupBloqueado ? (
                        <ExternalLink className="w-3.5 h-3.5" />
                    ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    <span>{popupBloqueado ? 'Abrir WhatsApp' : 'Reintentar'}</span>
                </a>

                <button
                    type="button"
                    onClick={copiarMensaje}
                    className="inline-flex items-center justify-center gap-1.5 bg-white hover:bg-stone-100 text-stone-700 border border-stone-200 font-bold text-xs px-3 py-2.5 rounded-xl transition cursor-pointer"
                >
                    <Copy className="w-3.5 h-3.5 text-stone-500" />
                    <span>Copiar mensaje</span>
                </button>

                <button
                    type="button"
                    disabled={procesando}
                    onClick={onCancel}
                    className="inline-flex items-center justify-center gap-1 bg-stone-100 hover:bg-rose-50 hover:text-rose-700 text-stone-700 border border-stone-200 hover:border-rose-200 font-bold text-xs px-3 py-2.5 rounded-xl transition cursor-pointer"
                >
                    <span>{cancelLabel}</span>
                </button>
            </div>
        </div>
    )
}
