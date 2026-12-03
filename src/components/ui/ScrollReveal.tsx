'use client'

import React from 'react'
import { motion, useReducedMotion } from 'framer-motion'

export type ScrollRevealVariant = 'texto' | 'media' | 'tarjeta' | 'bloque'

interface ScrollRevealProps {
    children: React.ReactNode
    variant?: ScrollRevealVariant
    index?: number
    delay?: number
    className?: string
    as?: 'div' | 'section' | 'header' | 'footer'
}

const EDITORIAL_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1]

export default function ScrollReveal({
    children,
    variant = 'bloque',
    index = 0,
    delay,
    className = '',
    as = 'div'
}: ScrollRevealProps) {
    const prefersReducedMotion = useReducedMotion()

    if (prefersReducedMotion) {
        const Tag = as
        return <Tag className={className}>{children}</Tag>
    }

    const computedDelay =
        delay !== undefined
            ? delay
            : variant === 'tarjeta'
              ? Math.min(index * 0.06, 0.24)
              : variant === 'media'
                ? 0.08
                : 0

    const configByVariant = {
        texto: {
            initial: { opacity: 0, y: 18 },
            whileInView: { opacity: 1, y: 0 },
            transition: { duration: 0.48, delay: computedDelay, ease: EDITORIAL_EASE },
            viewport: { once: false, amount: 0.15 as const, margin: '-20px 0px -20px 0px' }
        },
        media: {
            initial: { opacity: 0, scale: 0.94, y: 10 },
            whileInView: { opacity: 1, scale: 1, y: 0 },
            transition: { duration: 0.65, delay: computedDelay, ease: EDITORIAL_EASE },
            viewport: { once: false, amount: 0.12 as const, margin: '-20px 0px -20px 0px' }
        },
        tarjeta: {
            initial: { opacity: 0, y: 24, scale: 0.98 },
            whileInView: { opacity: 1, y: 0, scale: 1 },
            transition: { duration: 0.52, delay: computedDelay, ease: EDITORIAL_EASE },
            viewport: { once: false, amount: 0.12 as const, margin: '-16px 0px -16px 0px' }
        },
        bloque: {
            initial: { opacity: 0, y: 16 },
            whileInView: { opacity: 1, y: 0 },
            transition: { duration: 0.55, delay: computedDelay, ease: EDITORIAL_EASE },
            viewport: { once: false, amount: 'some' as const }
        }
    }[variant]

    const MotionTag = motion[as]

    return (
        <MotionTag
            initial={configByVariant.initial}
            whileInView={configByVariant.whileInView}
            viewport={configByVariant.viewport}
            transition={configByVariant.transition}
            className={className}
        >
            {children}
        </MotionTag>
    )
}
