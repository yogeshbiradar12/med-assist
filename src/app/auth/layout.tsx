import { Heart } from 'lucide-react'
import Link from 'next/link'

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <header className="border-b border-border bg-white px-6 py-4">
        <Link href="/" className="inline-flex items-center gap-2">
          <Heart className="h-5 w-5 text-[#0F766E]" strokeWidth={2.5} />
          <span className="font-bold tracking-tight text-[#0F172A]">
            MED<span className="text-[#0F766E]">ASSIST</span>
          </span>
        </Link>
      </header>
      <div className="flex-1 flex items-center justify-center p-6">
        {children}
      </div>
    </div>
  )
}
