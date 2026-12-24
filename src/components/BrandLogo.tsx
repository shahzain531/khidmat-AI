interface BrandIconProps {
  variant?: 'dark' | 'light';
  className?: string;
}

export function BrandIcon({ variant = 'dark', className = 'w-8 h-8' }: BrandIconProps) {
  const isLight = variant === 'light';
  const primaryFill = isLight ? '#FFFFFF' : '#0B1E3D';
  const tealFill = isLight ? '#2DD4BF' : '#0D9488';
  const heartFill = isLight ? '#14B8A6' : '#0D9488';
  const linkStroke = isLight ? '#5EEAD4' : '#0D9488';

  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      {/* Subtle community network constellation */}
      <line
        x1="13.5"
        y1="12.5"
        x2="24"
        y2="6.5"
        stroke={linkStroke}
        strokeWidth="1.9"
        strokeLinecap="round"
        opacity="0.8"
      />
      <line
        x1="34.5"
        y1="12.5"
        x2="24"
        y2="6.5"
        stroke={linkStroke}
        strokeWidth="1.9"
        strokeLinecap="round"
        opacity="0.8"
      />
      <circle cx="24" cy="6.5" r="2.7" fill={primaryFill} />
      <circle cx="13.5" cy="12.5" r="2.3" fill={tealFill} />
      <circle cx="34.5" cy="12.5" r="2.3" fill={tealFill} />

      {/* Minimal geometric heart cradled by the hands */}
      <path
        d="M24 34.4L16.3 26.7C14.1 24.5 14.1 20.9 16.3 18.7C18.4 16.6 21.8 16.6 24 18.9C26.2 16.6 29.6 16.6 31.7 18.7C33.9 20.9 33.9 24.5 31.7 26.7L24 34.4Z"
        fill={heartFill}
      />
      {/* White core accent node inside heart */}
      <circle cx="24" cy="24.9" r="2.1" fill="#FFFFFF" />

      {/* Left helping hand geometric arc */}
      <path
        d="M5.5 22.8C5.5 32.1 11.4 39.8 20.5 43.4C21.5 43.8 22.4 43 22.4 41.9V39.6C22.4 38.8 21.9 38.1 21.2 37.8C14.7 35 10.6 29.6 10.6 22.8C10.6 21.7 9.7 20.8 8.6 20.8H7.5C6.4 20.8 5.5 21.7 5.5 22.8Z"
        fill={primaryFill}
      />

      {/* Right helping hand geometric arc */}
      <path
        d="M42.5 22.8C42.5 32.1 36.6 39.8 27.5 43.4C26.5 43.8 25.6 43 25.6 41.9V39.6C25.6 38.8 26.1 38.1 26.8 37.8C33.3 35 37.4 29.6 37.4 22.8C37.4 21.7 38.3 20.8 39.4 20.8H40.5C41.6 20.8 42.5 21.7 42.5 22.8Z"
        fill={tealFill}
      />
    </svg>
  );
}

interface BrandLogoProps {
  variant?: 'dark' | 'light';
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: { icon: 'w-7 h-7', wordmark: 'text-[15px]', gap: 'gap-2', tagline: 'text-[10px]' },
  md: { icon: 'w-8 h-8', wordmark: 'text-[17px]', gap: 'gap-2.5', tagline: 'text-[11px]' },
  lg: { icon: 'w-11 h-11', wordmark: 'text-2xl', gap: 'gap-3', tagline: 'text-xs' },
};

export function BrandLogo({
  variant = 'dark',
  size = 'md',
  showTagline = false,
  className = '',
}: BrandLogoProps) {
  const isLight = variant === 'light';
  const s = SIZE_MAP[size];

  return (
    <span className={`inline-flex items-center ${s.gap} shrink-0 ${className}`}>
      <BrandIcon variant={variant} className={s.icon} />
      <span className="flex flex-col leading-none">
        <span
          className={`font-display font-extrabold tracking-tight whitespace-nowrap ${s.wordmark} ${
            isLight ? 'text-white' : 'text-navy-900'
          }`}
        >
          KHIDMAT{' '}
          <span className={isLight ? 'text-[#2DD4BF] font-bold' : 'text-teal-700 font-bold'}>
            AI
          </span>
        </span>
        {showTagline && (
          <span
            className={`mt-1 font-medium whitespace-nowrap ${s.tagline} ${
              isLight ? 'text-slate-300' : 'text-slate-500'
            }`}
          >
            Intelligent Community Welfare Network
          </span>
        )}
      </span>
    </span>
  );
}
