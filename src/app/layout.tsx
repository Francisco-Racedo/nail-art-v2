import type { Metadata, Viewport } from "next"
import { Geist, Cormorant_Garamond } from "next/font/google"
import "./globals.css"
import Providers from "./providers"
import { getConfigCompleta } from "@/lib/reservas-server"

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
})

const cormorant = Cormorant_Garamond({
  variable: "--font-editorial",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  style: ["normal", "italic"],
})

export const viewport: Viewport = {
  themeColor: "#f43f5e",
  width: "device-width",
  initialScale: 1,
}

export async function generateMetadata(): Promise<Metadata> {
  const cfg = await getConfigCompleta()
  const nombre = (cfg.nombre_negocio || "Pintaditas Nails Art").toUpperCase()
  const tituloCompleto = `${nombre} | MANICURA PROFESIONAL EN LULES, TUCUMÁN`
  const descripcion =
    "Especialistas en Esmaltado Semipermanente, Capping Gel, Polygel, Soft Gel y Nail Art en Lules. Reservá tu turno online."
  const baseUrlRaw =
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    "https://pintaditas-nails.vercel.app"
  const metadataBase = new URL(
    baseUrlRaw.startsWith("http") ? baseUrlRaw : `https://${baseUrlRaw}`
  )

  return {
    metadataBase,
    title: tituloCompleto,
    description: descripcion,
    manifest: "/manifest.json",
    icons: {
      icon: [
        { url: "/favicon.ico", sizes: "any" },
        { url: "/icon-192.png", type: "image/png", sizes: "192x192" },
      ],
      shortcut: "/favicon.ico",
      apple: [
        { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
      ],
    },
    openGraph: {
      title: tituloCompleto,
      description: descripcion,
      url: metadataBase.toString(),
      siteName: cfg.nombre_negocio || "Pintaditas Nails Art",
      locale: "es_AR",
      type: "website",
      images: [
        {
          url: "/og-logo.jpg",
          width: 800,
          height: 800,
          alt: `${cfg.nombre_negocio || "Pintaditas Nails Art"} — Logo Oficial`,
          type: "image/jpeg",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: tituloCompleto,
      description: descripcion,
      images: ["/og-logo.jpg"],
    },
    appleWebApp: {
      capable: true,
      statusBarStyle: "default",
      title: cfg.nombre_negocio || "Pintaditas Nails Art",
    },
  }
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="es" data-scroll-behavior="smooth" className={`${geistSans.variable} ${cormorant.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <Providers>
          {children}
        </Providers>
      </body>
    </html>
  )
}
