export function BrandMark({
  className = 'h-9 w-9',
  variant = 'navy',
}: {
  className?: string
  variant?: 'navy' | 'amber'
}) {
  const isAmber = variant === 'amber'
  return (
    <div
      className={`flex shrink-0 items-center justify-center rounded-xl shadow-sm ${
        isAmber
          ? 'bg-gradient-to-br from-amberbrand to-amberbrand-dark text-navy-dark shadow-amberbrand/25'
          : 'bg-gradient-to-br from-navy to-navy-light text-amberbrand shadow-navy/25'
      } ${className}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 28 28" fill="none" className="h-[62%] w-[62%]">
        {/* Outer focusing lens ring */}
        <circle cx="12.5" cy="12.5" r="7.5" stroke="currentColor" strokeWidth="2.4" />
        {/* Lens aperture arc */}
        <path
          d="M9 12.5a3.5 3.5 0 0 1 3.5-3.5"
          stroke={isAmber ? '#161E42' : '#FFFFFF'}
          strokeWidth="2"
          strokeLinecap="round"
        />
        {/* Lens handle */}
        <path d="M18.2 18.2L23 23" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
        {/* Insight spark dot */}
        <circle cx="12.5" cy="12.5" r="1.9" fill={isAmber ? '#161E42' : '#FFFFFF'} />
      </svg>
    </div>
  )
}
