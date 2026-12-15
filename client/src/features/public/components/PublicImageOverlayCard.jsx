import PublicMediaPlaceholder from './PublicMediaPlaceholder'

export default function PublicImageOverlayCard({ src, alt, title, description, category, fallbackIcon, href, onImageError, children }) {
  const content = <div tabIndex={href ? 0 : undefined} className="public-image-card group relative isolate aspect-[4/3] overflow-hidden rounded-card bg-deep-plum shadow-card focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2">
    {src ? <img src={src} alt={alt} onError={onImageError} loading="lazy" className="absolute inset-0 h-full w-full object-cover motion-safe:transition-transform motion-safe:duration-700 motion-safe:ease-out motion-safe:group-hover:scale-105" /> : <div className="absolute inset-0"><PublicMediaPlaceholder icon={fallbackIcon} label={alt} message={alt} /></div>}
    <div className="absolute inset-0 bg-gradient-to-t from-deep-plum/90 via-deep-plum/25 to-transparent motion-safe:transition-colors motion-safe:duration-300 motion-safe:group-hover:bg-deep-plum/65 motion-safe:group-focus-within:bg-deep-plum/65" aria-hidden="true" />
    <div className="absolute inset-x-0 bottom-0 z-10 p-5 text-white">
      {category && <p className="text-xs font-semibold uppercase tracking-[0.16em] text-champagne">{category}</p>}
      <h2 className="font-editorial mt-1 text-xl font-bold drop-shadow-sm">{title}</h2>
      {description && <p className="mt-2 max-w-prose text-sm leading-6 text-white/90 opacity-100 motion-safe:transition-all motion-safe:duration-300 motion-safe:translate-y-0 md:translate-y-3 md:opacity-0 motion-safe:group-hover:translate-y-0 motion-safe:group-hover:opacity-100 motion-safe:group-focus-within:translate-y-0 motion-safe:group-focus-within:opacity-100">{description}</p>}
      {children}
    </div>
  </div>
  return href ? <a href={href} className="block">{content}</a> : content
}
