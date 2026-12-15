import { BedDouble } from 'lucide-react'

export default function PublicMediaPlaceholder({ label, message, icon: Icon = BedDouble }) {
  return <div className="flex aspect-[4/3] items-center justify-center bg-brand-soft px-6 text-center text-brand" role="img" aria-label={label}><div><Icon className="mx-auto" size={34} aria-hidden="true" /><p className="mt-3 text-xs font-semibold text-brand">{message}</p></div></div>
}
