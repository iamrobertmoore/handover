// Handover's mark: a green verdict sticker with its corner peeling back, the moment a mark is checked.
export function Logo({ size = 30 }: { size?: number }) {
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="hv-flap" x1="0.2" y1="0.9" x2="0.9" y2="0.1">
          <stop offset="0" stopColor="var(--flap-light)" />
          <stop offset="1" stopColor="var(--flap-dark)" />
        </linearGradient>
      </defs>
      <path d="M58.85 34.81 A27 27 0 1 1 29.19 5.15 Z" fill="var(--green)" />
      <path d="M17 36 L26 45 L39 32" fill="none" stroke="var(--on-sticker)" strokeWidth="6.2" strokeLinecap="round" strokeLinejoin="round" />
      <path className="logo-flap" d="M29.19 5.15 A27 27 0 0 0 58.85 34.81 Z" fill="url(#hv-flap)" />
    </svg>
  );
}
