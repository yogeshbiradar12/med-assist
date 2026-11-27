import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: {
    default: 'MED ASSIST — Hospital Process Automation',
    template: '%s | MED ASSIST',
  },
  description:
    'Hospital Process Automation & Emergency Medicine Finder — streamlining patient care, appointments, pharmacy, laboratory and billing workflows.',
  keywords: ['hospital', 'healthcare', 'EMR', 'appointments', 'pharmacy', 'emergency medicine'],
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-background text-foreground">
        {children}
      </body>
    </html>
  )
}
