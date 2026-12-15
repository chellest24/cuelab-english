import { CheckCircle2, AlertCircle, Info } from 'lucide-react'

export interface ToastItem {
  id: number
  kind: 'success' | 'error' | 'info'
  text: string
}

export function ToastBanner({ toast }: { toast: ToastItem | null }) {
  if (!toast) return null
  const styles =
    toast.kind === 'success'
      ? 'border-emerald-500/40 bg-[#151924]/95 text-emerald-200'
      : toast.kind === 'error'
        ? 'border-rose-500/40 bg-[#151924]/95 text-rose-200'
        : 'border-amber-500/40 bg-[#151924]/95 text-amber-200'

  const Icon =
    toast.kind === 'success' ? CheckCircle2 : toast.kind === 'error' ? AlertCircle : Info

  return (
    <div className="pointer-events-none fixed top-14 right-0 left-0 z-50 flex justify-center px-4">
      <div
        className={`flex max-w-md items-center gap-2 rounded-2xl border px-3.5 py-2.5 text-xs font-semibold shadow-2xl backdrop-blur ${styles}`}
      >
        <Icon className="h-4 w-4 shrink-0" />
        <span>{toast.text}</span>
      </div>
    </div>
  )
}
