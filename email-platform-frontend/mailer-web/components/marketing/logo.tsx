export function LogoMark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <defs>
        <linearGradient id="mailer-mark-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4F46E5" />
          <stop offset="1" stopColor="#7C3AED" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8" fill="url(#mailer-mark-g)" />
      <rect x="7" y="9" width="18" height="14" rx="3" fill="none" stroke="#fff" strokeWidth="2.2" />
      <path d="M8 11.5 16 17l8-5.5" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ inverted }: { inverted?: boolean }) {
  return (
    <span className="flex items-center gap-2">
      <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden>
        <defs>
          <linearGradient id="mailer-logo-g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#4F46E5" />
            <stop offset="1" stopColor="#7C3AED" />
          </linearGradient>
        </defs>
        <rect width="32" height="32" rx="8" fill="url(#mailer-logo-g)" />
        <rect x="7" y="9" width="18" height="14" rx="3" fill="none" stroke="#fff" strokeWidth="2.2" />
        <path d="M8 11.5 16 17l8-5.5" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className={inverted ? "text-[17px] font-semibold tracking-[-0.02em] text-white" : "text-[17px] font-semibold tracking-[-0.02em] text-fg"}>Mailer</span>
    </span>
  );
}
