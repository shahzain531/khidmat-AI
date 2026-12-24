import { useState, type ReactNode } from 'react';
import { ShieldCheck } from 'lucide-react';

interface SafeImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackIcon?: ReactNode;
  fallbackLabel?: string;
  loading?: 'lazy' | 'eager';
}

export function SafeImage({
  src,
  alt,
  className = '',
  fallbackIcon,
  fallbackLabel,
  loading = 'lazy',
}: SafeImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#081426] via-[#10243D] to-[#0E6F67] text-[#F8FAFC] p-6 text-center ${className}`}
      >
        <div className="mb-2 opacity-80">{fallbackIcon ?? <ShieldCheck className="w-7 h-7" />}</div>
        {fallbackLabel && <span className="text-xs font-medium tracking-wide opacity-90">{fallbackLabel}</span>}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={loading}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
