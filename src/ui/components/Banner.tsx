import type { Banner as BannerT } from '../../domain/types'

const TONE: Record<BannerT['tone'], string> = {
  info: 'border-sky-200 bg-sky-50 text-sky-900',
  good: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  warn: 'border-amber-300 bg-amber-50 text-amber-900',
}

export function BannerList({ banners }: { banners: BannerT[] }) {
  if (banners.length === 0) return null
  return (
    <ul className="space-y-2" aria-label="Notices">
      {banners.map((b) => (
        <li key={b.kind} className={`rounded-lg border px-3 py-2 text-sm ${TONE[b.tone]}`}>
          {b.text}
        </li>
      ))}
    </ul>
  )
}
